"""Compute an inventory and advisory matches. No installs or project execution."""

import json
from contextlib import closing
from hashlib import sha256
from pathlib import PurePosixPath

from . import catalog, risk, triage, intelligence, insights
from datetime import datetime, timezone
from .ingest import InputError
from .manifests import PARSER_VERSION, inventory, parse


def analyse(bundle, db_path, store, check, progress):
    if not bundle.files:
        raise InputError(
            "No supported dependency files. Supply requirements.txt, pyproject.toml or a lockfile."
        )
    progress("inventory", 25, None)
    revision = catalog.metadata(db_path)

    def cached_parse(file, raw):
        key = sha256(
            PARSER_VERSION.encode()
            + b"|"
            + PurePosixPath(file).name.encode()
            + b"|"
            + raw
        ).hexdigest()
        hit = store.get_cache(key)
        if hit is not None:
            return hit, True
        result = parse(file, raw)
        store.set_cache(key, result)
        return result, False

    items, edges, warnings, hits = inventory(bundle.files, cached_parse, check)
    unresolved = sum(1 for x in items if not x["version"])
    missing_edges = sum(not e["in_inventory"] for e in edges)
    if missing_edges:
        warnings.append(
            "Some declared child packages are absent. No versions inferred for missing dependencies."
        )
    if not items:
        warnings.append("No supported dependency declarations were found.")
    if unresolved:
        warnings.append(
            "Version unknown for some dependencies. Supply a matching lock or pip-inspect.json."
        )
    if not edges:
        warnings.append(
            "No parent relationships supplied. Transitive coverage is unknown."
        )
    if any(e.get("marker") or e.get("group") for p in items for e in p["evidence"]):
        warnings.append(
            "Conditional dependencies and optional groups are included as potential inventory."
        )
    findings = []
    matches = {}
    total = len(items)
    cache = getattr(store, "evidence", None)
    reused = 0
    sent = 0
    progress("matching", 45, {"packages": total, "unresolved": unresolved})
    with closing(catalog.connect(db_path)) as db:
        if (
            json.loads(db.execute("select info from metadata").fetchone()[0])[
                "revision"
            ]
            != revision["revision"]
        ):
            raise InputError("Advisory snapshot changed. Please rescan.")
        for i, p in enumerate(items):
            check()
            if not p["version"]:
                p["status"] = "unresolved"
                continue
            key = p["name"], p["version"]
            if key not in matches:
                cache_key = ("advisory", revision["revision"], *key)
                previous = cache.get(cache_key) if cache is not None else None
                if previous is None:
                    matches[key] = catalog.lookup(db, *key)
                    if cache is not None:
                        cache.put(cache_key, matches[key])
                else:
                    reused += 1
                    matches[key] = previous
            found, unknown = matches[key]
            p["status"] = (
                "matched" if found else "unknown" if unknown else "no_match_in_snapshot"
            )
            if unknown:
                p["unevaluated_advisories"] = unknown
            for finding in found:
                findings.append(
                    dict(
                        finding,
                        package=p["name"],
                        version=p["version"],
                        scope=p["scope"],
                        relationship=p["relationship"],
                    )
                )
            if len(findings) > 20000:
                raise InputError(
                    "Too many matches. Scan one project directory at a time."
                )
            # A preview is version evidence only. No priority until analysis finishes.
            first_preview = bool(findings) and sent == 0
            if first_preview or i == 0 or i % max(1, total // 8) == 0 or i == total - 1:
                preview = [
                    {k: row[k] for k in ("package", "version", "scope", "advisory_id")}
                    for row in findings[sent:25]
                ]
                sent += len(preview)
                progress(
                    "matching",
                    45 + int(45 * (i + 1) / total),
                    {"packages": total, "processed": i + 1, "matches": len(findings),
                     "cached_lookups": reused, "version_preview": preview,
                     "catalog_built_utc": revision["built_utc"]},
                )
    check()
    today = datetime.now(timezone.utc).date()
    for row in findings:
        row["threat"] = intelligence.signals(row, revision, today)
    analysis, classifications = triage.assess(bundle, items, findings, check, progress, warnings, cache, revision)
    insights.enrich(bundle, items, edges, findings, analysis)
    summary = {
        "reachability": classifications,
        "priorities": risk.counts(findings),
        "packages": total,
        "unresolved": unresolved,
        "version_matches": len(findings),
        "packages_with_matches": sum(p["status"] == "matched" for p in items),
        "transitive": sum(p["relationship"] == "transitive" for p in items),
        "incomplete_advisory_data": sum("unevaluated_advisories" in p for p in items),
        "missing_dependency_edges": missing_edges,
        "warning_count": len(warnings),
    }
    progress("saving", 95, summary)
    return {
        "scope": "PyPI version matches and bounded static analysis. No runtime or exploitability verdict.",
        "summary": summary,
        "catalog": revision,
        "manifest_fingerprint": bundle.fingerprint(),
        "source_fingerprint": bundle.fingerprint(source=True) if bundle.sources else None,
        "analysis": analysis,
        "input": {
            "python_files": len(bundle.sources),
            "source_bytes": bundle.source_bytes,
            "omitted_sources": bundle.omitted,
            "files_seen": bundle.entries,
            "manifests": sorted(bundle.files),
            "bytes_read": bundle.bytes_used,
            "skipped_files": bundle.excluded,
            "cached_manifests": hits,
        },
        "packages": items,
        "edges": edges,
        "findings": findings,
        "warnings": warnings[:250],
    }
