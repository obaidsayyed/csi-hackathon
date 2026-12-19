"""Local, read-only PyPI advisory catalog. No network access in the server."""

from __future__ import annotations

import json
import sqlite3
from contextlib import closing
from pathlib import Path

from packaging.version import InvalidVersion, Version

DEFAULT_DB = Path(__file__).resolve().parents[1] / "data" / "advisories.sqlite3"


def connect(path):
    return sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True)


def metadata(path):
    with closing(connect(path)) as db:
        return json.loads(db.execute("select info from metadata").fetchone()[0])


def affected(version, entry):
    """OSV explicit versions OR intervals. None means insufficient version data."""
    v = Version(version)
    if str(v) in entry["versions"]:
        return True
    for item in entry["versions"]:
        try:
            if v == Version(item):
                return True
        except InvalidVersion:
            continue
    uncertain = False
    for events in entry["ranges"]:
        inside = False
        try:
            # Universal introduction must sort before every release (including prereleases).
            ordered = sorted(
                events,
                key=lambda pair: (
                    (0,)
                    if pair == ["introduced", "0"]
                    else (1, Version(pair[1]), pair[0] == "introduced")
                ),
            )
            for action, tag in ordered:
                if action == "introduced" and tag == "0":
                    inside = True
                    continue
                point = Version(tag)
                if point > v:
                    break
                if action == "introduced":
                    inside = True
                elif action == "last_affected":
                    inside = v == point and inside
                elif action in ("fixed", "limit"):
                    inside = False
                else:
                    uncertain = True
            if inside:
                return True
        except (InvalidVersion, TypeError):
            uncertain = True
    if uncertain or not (entry["ranges"] or entry["versions"]):
        return None
    return False


def group_matches(hits):
    """Merge aliases only within one package version, preserving every source."""
    groups = []
    for item in hits:
        ids = set(item["aliases"]) | {item["id"]}
        items = [item]
        keep = []
        for members, records in groups:
            if members & ids:
                ids.update(members)
                items.extend(records)
            else:
                keep.append((members, records))
        groups = keep + [(ids, items)]
    return groups


def lookup(db, name, version):
    hits, uncertain = [], set()
    for (row,) in db.execute(
        "select detail from advisories where name=? order by rowid", (name,)
    ):
        entry = json.loads(row)
        match = affected(version, entry)
        if match:
            hits.append(entry)
        elif match is None:
            uncertain.add(entry["id"])
    results = []
    for ids, records in group_matches(hits):
        uncertain -= ids
        identifiers = sorted(ids)
        cves = [x for x in identifiers if x.startswith("CVE-")]
        sources = sorted({r["id"] for r in records})
        extras = {}
        for cve in cves:
            row = db.execute(
                "select detail from enrichment where cve=?", (cve,)
            ).fetchone()
            if row:
                extras[cve] = json.loads(row[0])
        severity = sorted({r["severity"] for r in records if r["severity"]})
        results.append(
            dict(
                advisory_id=(cves or sources)[0],
                identifiers=identifiers,
                sources=["https://osv.dev/vulnerability/" + x for x in sources],
                severity_labels=severity,
                published_fixes=sorted({s for r in records for s in r["fixed"]}),
                context=extras,
                basis="version_match",
                reachability="not_assessed",
                exploitability="not_assessed",
            )
        )
    return results, sorted(uncertain)
