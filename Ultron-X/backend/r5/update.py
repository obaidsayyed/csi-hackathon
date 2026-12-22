"""Explicit admin CLI for building the offline snapshot. Stop the app first."""

import argparse
import csv
import gzip
import json
import os
import re
import sqlite3
import shutil
import zipfile
from collections import Counter
from datetime import datetime, timezone
from hashlib import file_digest, sha256
from pathlib import Path
from tempfile import TemporaryDirectory

from cvss import CVSS3, CVSS4
from packaging.utils import InvalidName, canonicalize_name
from packaging.version import InvalidVersion, Version

from .catalog import DEFAULT_DB

URL = "https://storage.googleapis.com/osv-vulnerabilities/PyPI/all.zip"


def digest(path):
    with open(path, "rb") as f:
        return file_digest(f, "sha256").hexdigest()


def label(record, item):
    for s in item.get("severity", []) + record.get("severity", []):
        try:
            calc = {"CVSS_V3": CVSS3, "CVSS_V4": CVSS4}.get(s["type"])
            if calc:
                return calc(s["score"]).severities()[0].upper()
        except Exception:
            continue
    return record.get("database_specific", {}).get("severity")


def normalise(record):
    key = record["id"]
    if not re.fullmatch("[A-Za-z0-9_.:-]+", key):
        raise ValueError("Invalid OSV ID")
    for item in record.get("affected", []):
        pkg = item.get("package") or {}
        if pkg.get("ecosystem") != "PyPI":
            continue
        try:
            name = canonicalize_name(pkg["name"], validate=True)
        except (KeyError, InvalidName):
            continue
        ranges, fixed = [], set()
        for r in item.get("ranges", []):
            if r.get("type") != "ECOSYSTEM":
                continue
            pairs = [[op, v] for ev in r.get("events", []) for op, v in ev.items()]
            if pairs:
                ranges.append(pairs)
                fixed.update(v for op, v in pairs if op == "fixed")
        versions = set()
        for value in item.get("versions", []):
            try:
                versions.add(str(Version(value)))
            except InvalidVersion:
                continue
        yield (
            name,
            dict(
                id=key,
                aliases=sorted(record.get("aliases", [])),
                ranges=ranges,
                versions=sorted(versions),
                fixed=sorted(fixed),
                severity=label(record, item),
            ),
        )


def enrich(db, kind, path):
    """Read trusted local feed exports. Never turn absent feed entries into zero scores."""
    op = gzip.open if str(path).lower().endswith(".gz") else open
    details = {"type": kind, "sha256": digest(path), "records": 0}
    with op(path, "rt", encoding="utf-8-sig", newline="") as f:
        if kind == "epss":
            def lines():
                for line in f:
                    if line.startswith("#"):
                        for field in line[1:].strip().split(","):
                            key, _, value = field.partition(":")
                            if key in ("score_date", "model_version"):
                                details[key] = value.strip()
                        continue
                    yield line
            rows = csv.DictReader(lines())
            if not {"cve", "epss"} <= set(rows.fieldnames or []):
                raise ValueError("Expected FIRST EPSS CSV")
            details["published"] = details.pop("score_date", None)
        else:
            feed = json.load(f)
            rows = feed["vulnerabilities"]
            if kind == "kev":
                details.update(published=feed.get("dateReleased"), version=feed.get("catalogVersion"))
                if feed.get("count", len(rows)) != len(rows):
                    raise ValueError("Incomplete CISA feed")
        if details.get("published"):
            datetime.fromisoformat(details["published"])
        for row in rows:
            details["records"] += 1
            if kind == "epss":
                cve, value = row["cve"], float(row["epss"])
                percentile = float(row["percentile"]) if row.get("percentile") else None
                if not 0 <= value <= 1 or (percentile is not None and not 0 <= percentile <= 1):
                    raise ValueError("Invalid EPSS probability or percentile")
            elif kind == "kev":
                cve = row["cveID"]
                value = {"listed": True, "date_added": row.get("dateAdded"),
                         "ransomware": row.get("knownRansomwareCampaignUse", "Unknown"),
                         "action": row.get("requiredAction"), "product": row.get("product")}
            else:
                data = row["cve"]
                cve = data["id"]
                value = {
                    "status": data.get("vulnStatus"),
                    "scores": [
                        x["cvssData"]["baseScore"]
                        for key, metrics in data.get("metrics", {}).items()
                        if key.startswith("cvssMetric")
                        for x in metrics
                        if "cvssData" in x
                    ],
                }
            if not re.fullmatch(r"CVE-[0-9]{4}-[0-9]+", cve):
                raise ValueError("Invalid CVE identifier")
            old = db.execute(
                "select detail from enrichment where cve=?", (cve,)
            ).fetchone()
            obj = json.loads(old[0]) if old else {}
            if kind == "epss":
                obj["percentile"] = percentile
            obj[kind] = value
            db.execute(
                "insert or replace into enrichment values(?,?)", (cve, json.dumps(obj))
            )

    if not details["records"]:
        raise ValueError("Empty feed")
    return details


def refresh(output, kev, epss):
    """Stage the two dated overlays together and keep the existing OSV build date."""
    output = Path(output)
    with TemporaryDirectory(dir=output.parent) as tmp:
        staged = Path(tmp) / "next.sqlite3"
        shutil.copyfile(output, staged)
        db = sqlite3.connect(staged)
        try:
            info = json.loads(db.execute("SELECT info FROM metadata").fetchone()[0])
            info["feeds"] = [f for f in info["feeds"] if f["type"] not in ("epss","kev")]
            db.execute("DELETE FROM enrichment WHERE json_type(detail,'$.nvd') IS NULL")
            db.execute("UPDATE enrichment SET detail=json_remove(detail,'$.kev','$.epss','$.percentile')")
            for kind, path in (("kev", kev), ("epss", epss)):
                meta = enrich(db, kind, path)
                if not meta.get("published"):
                    raise ValueError("Use the official dated " + kind + " feed")
                info["feeds"].append(meta)
            info.pop("revision", None)
            info["revision"] = sha256(json.dumps(info, sort_keys=True).encode()).hexdigest()
            db.execute("UPDATE metadata SET info=?", (json.dumps(info),))
            db.commit()
            if db.execute("pragma integrity_check").fetchone()[0] != "ok":
                raise ValueError("Database integrity failure")
        finally:
            db.close()
        os.replace(staged, output)
        return info


def build(source, output, extra=(), minimum=1):
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    if Path(source).resolve() == output.resolve():
        raise ValueError("Source and target must be different")
    with TemporaryDirectory(dir=output.parent) as folder:
        staged = Path(folder) / "snapshot.db"
        db = sqlite3.connect(staged)
        try:
            db.executescript("""
            create table metadata(info text not null);
            create table advisories(name text not null, detail text not null);
            create table enrichment(cve text primary key, detail text not null);
            """)
            stats = Counter()
            latest = ""
            with zipfile.ZipFile(source) as zf:
                if (
                    len(zf.filelist) > 200000
                    or sum(i.file_size for i in zf.filelist) > 1_500_000_000
                ):
                    raise ValueError("Catalog too large")
                for item in zf.infolist():
                    if not item.filename.endswith(".json"):
                        continue
                    if item.file_size > 10_000_000:
                        raise ValueError("Advisory too large")
                    record = json.loads(zf.read(item))
                    latest = max(latest, record.get("modified", ""))
                    if record.get("withdrawn"):
                        stats["withdrawn_skipped"] += 1
                        continue
                    count = 0
                    for name, entry in normalise(record):
                        db.execute(
                            "insert into advisories values(?,?)",
                            (name, json.dumps(entry, separators=(",", ":"))),
                        )
                        count += 1
                    stats["records" if count else "ignored_records"] += 1
                    stats["entries"] += count
            if stats["records"] < minimum:
                raise ValueError(
                    "Insufficient PyPI records. Refusing to replace catalog."
                )
            db.execute("create index advisories_name on advisories(name)")
            info = dict(
                source="OSV PyPI",
                schema=1,
                source_sha256=digest(source),
                latest_record_modified=latest,
                **stats,
                packages=db.execute(
                    "select count(distinct name) from advisories"
                ).fetchone()[0],
                feeds=[],
            )
            for kind, path in extra:
                info["feeds"].append(enrich(db, kind, path))
            info["revision"] = sha256(
                json.dumps(info, sort_keys=True).encode()
            ).hexdigest()
            info["built_utc"] = datetime.now(timezone.utc).isoformat()
            db.execute("insert into metadata values(?)", (json.dumps(info),))
            db.commit()
            if db.execute("pragma integrity_check").fetchone()[0] != "ok":
                raise ValueError("Invalid database")
        finally:
            db.close()
        os.replace(staged, output)
        return info


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--feeds-only",action="store_true",help="Update KEV and EPSS on an existing database")
    group.add_argument("--osv", type=Path, help="Local PyPI all.zip")
    group.add_argument(
        "--download", action="store_true", help="Fetch only the public PyPI snapshot"
    )
    parser.add_argument("--output", type=Path, default=DEFAULT_DB)
    for opt in ["nvd", "epss", "kev"]:
        parser.add_argument("--" + opt, type=Path, action="append", default=[])
    args = parser.parse_args()
    if len(args.kev)>1 or len(args.epss)>1:
        parser.error("Use one snapshot per KEV or EPSS feed")
    if args.feeds_only:
        if not args.kev or not args.epss or args.nvd:
            parser.error("--feeds-only needs one --kev and one --epss")
        print(json.dumps(refresh(args.output, args.kev[0], args.epss[0]), indent=2))
        return
    with TemporaryDirectory() as folder:
        if args.download:
            import urllib.request

            source = Path(folder) / "all.zip"
            with (
                urllib.request.urlopen(URL, timeout=90) as response,
                source.open("wb") as f,
            ):
                while block := response.read(1024 * 1024):
                    f.write(block)
                    if f.tell() > 512 * 1024 * 1024:
                        raise ValueError("Download limit exceeded")
        else:
            source = args.osv
        extra = [
            (kind, path)
            for kind in ("nvd", "epss", "kev")
            for path in getattr(args, kind)
        ]
        print(json.dumps(build(source, args.output, extra, minimum=1000), indent=2))


if __name__ == "__main__":
    main()
