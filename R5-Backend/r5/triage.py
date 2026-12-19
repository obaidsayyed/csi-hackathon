"""Join Phase 1 findings with scope-specific source evidence and context."""

from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import PurePosixPath

from . import analysis_runner, mappings, risk
from .reuse import source_reports

REASONS = {
    "no_mapping": "No reviewed function mapping covers this package, advisory and version.",
    "missing_source": "No Python application source was supplied for this dependency scope.",
    "ambiguous_version": "More than one possible package version is present in this scope.",
    "incomplete_source": "Source limits or a failed parse leave the application incomplete.",
    "worker_unavailable": "The bounded source analysis did not complete. Dependency results are preserved.",
    "no_entry": "No supported application entry point was identified.",
    "unsupported_calls": "Unresolved calls or unsupported constructs prevent a negative conclusion.",
    "ambiguous_target": "A local name, loader or indirect call makes the target ambiguous.",
    "transitive_gap": "Library internals are unavailable. A dependency edge cannot prove a function call.",
    "supported_path": "A static call path reaches a reviewed API. Runtime conditions remain unverified.",
    "no_supported_path": "No path from the supported entry points reached a mapped API within this analysis.",
}


def group_files(bundle):
    scopes = {str(PurePosixPath(name).parent) for name in bundle.files}
    grouped = defaultdict(list)
    for name in sorted(bundle.sources):
        path = PurePosixPath(name)
        parent = next((p for p in path.parents if str(p) in scopes), None)
        if parent is not None:
            grouped[str(parent)].append((name, str(path.relative_to(parent))))
    return grouped


def decide(f, mapping, report, ambiguous, omitted, has_files):
    if not mapping:
        return "no_mapping", {}
    if ambiguous:
        return "ambiguous_version", {}
    if not has_files:
        return ("incomplete_source" if omitted else "missing_source"), {}
    if report is None:
        return "worker_unavailable", {}
    root = mapping["symbols"][0].split(".")[0]
    matches = [report["hits"][x] for x in mapping["symbols"] if x in report["hits"]]
    if matches:
        selected = max(matches, key=lambda x: bool(x["input_origin"]))
        return "supported_path", selected
    if root in report["uncertain_modules"]:
        return "ambiguous_target", {}
    if omitted or any(i["code"] in {"unparsed_source", "analysis_budget", "ambiguous_module"}
                      for i in report["limitations"]):
        return "incomplete_source", {}
    if not report["parsed"]:
        return "missing_source", {}
    if not report["entries"]:
        return "no_entry", {}
    if report["limitations"]:
        return "unsupported_calls", {}
    if f["relationship"] == "transitive":
        return "transitive_gap", {}
    return "no_supported_path", {}


def assess(bundle, items, findings, check, progress, warnings, cache=None):
    files = group_files(bundle)
    versions = Counter((p["scope"], p["name"]) for p in items)
    targets = defaultdict(set)
    for f in findings:
        check()
        mapping = mappings.lookup(f)
        f["assessment"] = {"mapping": mapping}
        if mapping:
            targets[f["scope"]].update(mapping["symbols"])
    requests = [
        {"scope": scope, "targets": sorted(symbols), "files": files[scope]}
        for scope, symbols in sorted(targets.items()) if files.get(scope)
    ]
    progress("source_analysis", 91, {"matches": len(findings), "python_files": len(bundle.sources)})
    try:
        reports, state, hits = source_reports(requests, bundle.sources, check, cache)
    except OSError:
        reports, state, hits = {}, "unavailable", 0
    if hits:
        progress("source_reuse", 92, {"cached_scopes": hits, "requested_scopes": len(requests)})
    if state == "unavailable":
        warnings.append("Source analysis failed or reached its time limit. Review unknown results.")
    if bundle.omitted:
        warnings.append("Some Python files were omitted. Negative paths cannot be confirmed.")
    if any(r["limitations"] or r["uncertain_modules"] for r in reports.values()):
        warnings.append("Source coverage is partial. Inspect analysis.scopes for details.")
    extra = analysis_runner.semgrep(bundle.sources, check) if findings else {"status": "not_needed"}
    if extra["status"] in {"partial", "unavailable"}:
        warnings.append("Optional Semgrep check incomplete. See the separate AST evidence.")
    progress("contextual_risk", 94, {"matches": len(findings)})
    tally = Counter()
    for f in findings:
        check()
        key = (f["scope"], f["package"], f["version"], f["advisory_id"])
        f["finding_id"] = sha256("\0".join(key).encode()).hexdigest()[:24]
        a = f["assessment"]
        mapping = a["mapping"]
        code, evidence = decide(
            f, mapping, reports.get(f["scope"]), versions[key[:2]] > 1,
            bundle.omitted, bool(files.get(f["scope"])),
        )
        classification = {"supported_path": "reachable", "no_supported_path": "no_path_found"}.get(code, "unknown")
        tally[classification] += 1
        # Retain the Phase 1 field on standalone manifests. Assessment is canonical.
        if bundle.sources or bundle.omitted:
            f["reachability"] = classification
        a.update(
            classification=classification, reason_code=code, reason=REASONS[code],
            call_path=evidence.get("call_path", []), input_origin=evidence.get("input_origin"),
            observations=evidence.get("observations", 0),
            questions=risk.questions(mapping) if evidence else {}, answers={}, history=[],
        )
        risk.prioritise(f)
    counts = {v: tally[v] for v in ("reachable", "no_path_found", "unknown")}
    assert sum(counts.values()) == len(findings)
    return {
        "policy_version": risk.POLICY, "mapping_revision": mappings.REVISION,
        "catalogued_mappings": len(mappings.MAPPINGS),
        "mapped_findings": sum(bool(f["assessment"]["mapping"]) for f in findings),
        "worker": state, "semgrep": extra, "omissions": bundle.omissions,
        "unassigned_sources": len(bundle.sources) - sum(map(len, files.values())),
        "scopes": {k: {name: value for name, value in v.items() if name != "hits"}
                   for k, v in reports.items()},
        "coverage_note": "Static paths only. Tests, setup scripts, library internals and runtime dispatch are outside full coverage. Input origins indicate possible flow, not confirmed control.",
    }, counts
