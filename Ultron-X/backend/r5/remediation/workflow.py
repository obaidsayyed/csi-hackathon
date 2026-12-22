"""Coordinate immutable input, local package checks, real tests and catalog rechecks."""

from pathlib import PurePosixPath
from time import monotonic
import tomllib

from packaging.requirements import Requirement, InvalidRequirement
from packaging.specifiers import SpecifierSet, InvalidSpecifier

from ..ingest import InputError
from . import docker
from .decision import STRATEGIES, choose, compare, environment, outcomes
from .plan import Recheck, proposals, wheel_bytes
from .snapshot import collect, digest

ERRORS = {
    "invalid_runtime", "payload_too_large", "invalid_input", "invalid_pins",
    "dependency_conflict", "pip_resolution_failed", "test_tools_unavailable", "no_tests",
    "incomplete_test_run", "phase_timeout", "worker_error", "docker_unavailable",
    "installed_versions_mismatch", "environment_changed_during_tests", "unsupported_python_requirement",
    "container_start_failed", "container_limit", "container_failed", "invalid_output",
}


def make_plan(scan, config, check):
    return proposals(scan, config.wheelhouse, Recheck(config.catalog, scan), check)


def input_problem(scan, project, files):
    # An incomplete projection of a dependency spec must not qualify as a verified environment.
    if scan["summary"]["missing_dependency_edges"]:
        return "incomplete_dependency_graph"
    if any(e.get("group") or e.get("marker") for p in scan["packages"] for e in p["evidence"]):
        return "conditional_or_optional_dependencies"
    for path, raw in project.bundle.files.items():
        name = PurePosixPath(path).name.lower()
        if name.startswith("constraints"):
            return "unsupported_constraints"
        if name.endswith((".in", ".txt")):
            for line in raw.decode("utf-8-sig").splitlines():
                line = line.split("#", 1)[0].strip()
                if not line:
                    continue
                try:
                    spec = Requirement(line)
                except InvalidRequirement:
                    return "unsupported_requirement"
                if spec.extras or spec.marker or spec.url:
                    return "unsupported_requirement"
        if name == "pyproject.toml":
            data = tomllib.loads(raw.decode("utf-8-sig"))
            spec = data.get("project", {})
            if spec.get("requires-python"):
                try:
                    # Only the worker knows the patch version of the loaded image.
                    SpecifierSet(spec["requires-python"])
                except (InvalidSpecifier, TypeError):
                    return "unsupported_python_requirement"
            if ("dependencies" in spec.get("dynamic", []) or data.get("tool", {}).get("poetry")
                    or spec.get("optional-dependencies") or data.get("dependency-groups")):
                return "unsupported_project_configuration"
            for value in spec.get("dependencies", []):
                try:
                    dep = Requirement(value)
                except InvalidRequirement:
                    return "unsupported_requirement"
                if dep.extras or dep.url or dep.marker:
                    return "unsupported_requirement"
    tests = [PurePosixPath(f).name for f in files if f.endswith(".py")]
    if not any(n.startswith("test_") or n.endswith("_test.py") for n in tests):
        return "no_tests"
    return None


def environment_request(scan, baseline, changes):
    pins = dict(baseline)
    replacements = {c["package"]: c["to"] for c in changes}
    # A parent version change may legitimately change its locked transitive children.
    # Preserve all explicitly declared or separately targeted versions.
    parents = {c["package"] for c in changes if "parent" in c["kind"]}
    implicit = {p["name"] for p in scan["packages"] if p["relationship"] == "transitive"
                and all(e.get("role") == "locked" for e in p["evidence"])}
    released = set()
    if parents:
        children = {}
        for e in scan["edges"]:
            children.setdefault(e["parent"], set()).add(e["dependency"])
        todo = list(parents)
        while todo:
            for child in children.get(todo.pop(), ()):
                if child in implicit and child not in released and child not in replacements:
                    released.add(child)
                    todo.append(child)
    for n in released:
        pins.pop(n, None)
    pins.update(replacements)
    return pins, sorted(released)


def observe(row, output, wanted, recheck, check):
    version = output.get("python_version")
    if isinstance(version, str) and version.startswith("3.12.") and version[5:].isdigit() and len(version) <= 10:
        row["python_version"] = version
    if "installed" in output:
        installed = environment(output["installed"], wanted)
        if installed is None:
            row["reasons"] = ["installed_versions_mismatch"]
            return False
        row["installed"] = installed
        row["rescan"] = recheck.run(installed, check)
        row["compatible"] = True
    error = output.get("error")
    if error is not None:
        code = error if isinstance(error, str) and error in ERRORS else "invalid_output"
        if code == "dependency_conflict":
            row["compatible"] = False
        row["reasons"] = [code]
        return False
    tests = outcomes(output.get("tests"), output.get("exit_code"))
    if "installed" not in row or not tests:
        row["reasons"] = ["incomplete_test_run"]
        return False
    row["tests"] = tests
    return True


def compare_all(report, scan, data, recheck, check, progress):
    baseline = report["baseline"]
    candidates = report["candidates"]
    for i, row in enumerate([baseline, *candidates]):
        check()
        progress("baseline" if not i else "testing_candidate",
                 25 + int(63 * i / (len(candidates) + 1)),
                 {"candidate": row["id"], "completed_runs": i, "planned_runs": len(candidates) + 1})
        pins, released = environment_request(scan, report["baseline_pins"], row.get("changes", []))
        row["released_transitive_pins"] = released
        if any(not c["cached"] for c in row.get("changes", [])):
            row["reasons"] = ["missing_candidate_wheels"]
            continue
        started = monotonic()
        output = docker.execute(data, report["sandbox"]["image_id"], pins, check)
        row["duration_ms"] = round((monotonic() - started) * 1000)
        ok = observe(row, output, pins, recheck, check)
        if i == 0:
            if ok and not row["tests"]["passed"]:
                ok, row["reasons"] = False, ["no_passing_baseline_tests"]
            if ok and row["rescan"]["unevaluated_packages"]:
                ok, row["reasons"] = False, ["incomplete_baseline_rescan"]
            if not ok:
                report["blockers"].extend(row["reasons"])
                for candidate in candidates:
                    candidate["reasons"] = ["baseline_unverified"]
                return
            row.update(status="tested", reasons=[])
            row["existing_failures"] = sorted(k for k, v in row["tests"]["outcomes"].items() if v == "failed")
        elif ok:
            compare(baseline, row, report["priorities"])


def verify(scan, source_id, config, path, kind, check, progress, strategy="minimum"):
    progress("checking_revision", 8)
    project = collect(path, kind, check)
    project.validate(scan)
    before = digest(project.files)
    progress("planning", 15)
    recheck = Recheck(config.catalog, scan)
    plan = proposals(scan, config.wheelhouse, recheck, check)
    files = project.relative_files(plan["source_scope"])
    context = {r["finding_id"]: r["assessment"]["answers"] for r in scan["findings"]}
    report = {
        **plan, "strategy": strategy, "ranking_policy": STRATEGIES[strategy], "kind": "verification", "source_scan_id": source_id,
        "source_fingerprint": scan["source_fingerprint"],
        "manifest_fingerprint": scan["manifest_fingerprint"],
        "catalog": scan["catalog"], "context_at_submission": context,
        "tree_before": before, "files_in_copy": len(files), "input_type": kind,
        "baseline": {"id": "baseline", "status": "unverified"},
        "blockers": [], "recommendation": None, "optimizer": "none",
        "verification_scope": "Linux CPython 3.12 environment overrides on fresh project copies. "
                              "A verified plan covers only the tests run and the supplied advisory snapshot.",
    }
    issue = input_problem(scan, project, files)
    if issue:
        report["blockers"].append(issue)
    if plan["missing_baseline_wheels"]:
        report["blockers"].append("missing_baseline_wheels")
    progress("checking_sandbox", 20)
    sandbox = report["sandbox"] = docker.probe()
    if not sandbox["available"]:
        report["blockers"].append(sandbox["reason"])
    if not report["candidates"]:
        report["blockers"].append("no_candidates")
    if not report["blockers"]:
        try:
            wheels = wheel_bytes(config.wheelhouse)
            report["wheelhouse_fingerprint"] = digest(wheels)
            data = docker.payload(files, wheels)
        except (OSError, InputError):
            report["blockers"].append("wheel_cache_unavailable")
    if report["blockers"]:
        for row in [report["baseline"], *report["candidates"]]:
            row["reasons"] = list(report["blockers"])
    else:
        compare_all(report, scan, data, recheck, check, progress)
    progress("checking_original", 90)
    recheck.verify_catalog()
    after = digest(collect(path, kind, check).files)
    report.update(tree_after=after, original_unchanged=before == after)
    if before != after:
        report["blockers"].append("original_changed")
        for row in report["candidates"]:
            if row["status"] == "verified":
                row.update(status="unverified", reasons=["original_changed"])
    progress("selecting", 96)
    if not report["blockers"]:
        report["recommendation"], report["optimizer"] = choose(report["candidates"], strategy)
    report["summary"] = {
        "kind": "verification", "source_scan_id": source_id,
        "decision": "verified" if report["recommendation"] else "unverified",
        "candidates": len(report["candidates"]),
        "tested": sum("tests" in c for c in report["candidates"]),
        "eligible": sum(c["status"] == "verified" for c in report["candidates"]),
        "rejected": sum(c["status"] == "rejected" for c in report["candidates"]),
        "original_unchanged": report["original_unchanged"],
    }
    return report
