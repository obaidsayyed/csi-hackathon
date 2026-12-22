"""Generate bounded version proposals and compare advisory identities offline."""

from collections import defaultdict
from contextlib import closing
from hashlib import sha256
from itertools import combinations, product
import json
from pathlib import Path

from packaging.utils import parse_wheel_filename, InvalidWheelFilename
from packaging.version import InvalidVersion, Version

from .. import catalog
from ..ingest import InputError, MiB

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_WHEELS = ROOT / "sandbox" / "wheels"
MAX_TARGETS = 5
MAX_RUNS = 16
MAX_PACKAGES = 200


def wheel_index(folder):
    versions = defaultdict(set)
    try:
        paths = sorted(folder.glob("*.whl"))
    except OSError:
        paths = []
    if len(paths) > 512:
        raise InputError("Use a smaller project wheel cache (512 files maximum).")
    for path in paths:
        if not path.is_file() or path.is_symlink():
            continue
        try:
            name, version, _, _ = parse_wheel_filename(path.name)
        except InvalidWheelFilename:
            continue
        versions[name].add(version)
    return versions


def wheel_bytes(folder, *, tools=False):
    names = {"pytest", "packaging", "iniconfig", "pluggy", "pygments"}
    files = {}
    total = 0
    if tools or folder.resolve() == DEFAULT_WHEELS.resolve():
        sums = (ROOT / "wheels" if tools else folder) / "SHA256SUMS"
        expected = {Path(f).name: h for h, f in
                    (line.split("  ", 1) for line in sums.read_text().splitlines())}
    else:
        expected = None
    for path in sorted(folder.glob("*.whl")):
        if path.is_symlink() or not path.is_file():
            raise InputError("Wheel cache must contain ordinary local wheels.")
        try:
            name, _, _, _ = parse_wheel_filename(path.name)
        except InvalidWheelFilename:
            continue
        if tools and name not in names:
            continue
        if len(files) >= 512 or total + path.stat().st_size > 128 * MiB:
            raise InputError("Use a wheel cache no larger than 128 MiB and 512 wheels.")
        raw = path.read_bytes()
        if expected is not None and sha256(raw).hexdigest() != expected.get(path.name):
            raise InputError("Bundled wheel checksum mismatch.")
        files[path.name] = raw
        total += len(raw)
    return files


def inventory(scan):
    """Phase 3 accepts one pinned environment. Never invent versions from ranges."""
    if "analysis" not in scan or scan.get("kind") == "verification":
        raise InputError("Start from a completed Phase 2 or later project scan.")
    packages = scan["packages"]
    if not packages or len({p["scope"] for p in packages}) != 1:
        raise InputError("Scan a single application with a resolved dependency inventory.")
    if len(packages) > MAX_PACKAGES:
        raise InputError("Verification supports up to 200 pinned packages.")
    result = {}
    for p in packages:
        if not p["version"] or p["name"] in result:
            raise InputError("Resolve unpinned or ambiguous package versions before testing.")
        result[p["name"]] = p["version"]
    return result


def distance(before, after):
    a, b = Version(before).release, Version(after).release
    if a[:1] != b[:1]:
        return 100
    if a[:2] != b[:2]:
        return 10
    return 1


def identifier(row):
    return row["package"] + "/" + row["advisory_id"]


def evidence(rows):
    return {identifier(row): {
        "package": row["package"], "advisory_id": row["advisory_id"],
        "version": row["version"], "priority": row["assessment"]["priority"],
        "finding_id": row["finding_id"],
    } for row in rows}


class Recheck:
    """Use the same catalog.lookup logic and dated snapshot for each environment."""

    def __init__(self, path, scan):
        self.path = path
        self.revision = scan["catalog"]["revision"]
        self.original = evidence(scan["findings"])
        self.cache = {}

    def verify_catalog(self):
        if catalog.metadata(self.path)["revision"] != self.revision:
            raise InputError("Catalog revision changed. Rescan the original project.")

    def run(self, packages, check):
        self.verify_catalog()
        findings, unknown = {}, []
        with closing(catalog.connect(self.path)) as db:
            if json.loads(db.execute("select info from metadata").fetchone()[0])["revision"] != self.revision:
                raise InputError("Catalog revision changed. Rescan the original project.")
            for name, version in sorted(packages.items()):
                check()
                pair = name, version
                if pair not in self.cache:
                    self.cache[pair] = catalog.lookup(db, *pair)
                matches, incomplete = self.cache[pair]
                if incomplete:
                    unknown.append(name)
                for hit in matches:
                    key = name + "/" + hit["advisory_id"]
                    findings[key] = {
                        "package": name, "version": version, "advisory_id": hit["advisory_id"],
                        "severity_labels": hit["severity_labels"],
                        "original_finding_id": self.original.get(key, {}).get("finding_id"),
                    }
                if len(findings) > 2000:
                    raise InputError("Too many advisories for a remediation comparison.")
        return {"findings": findings, "unevaluated_packages": unknown}


def delta(before, after):
    left, right = set(before), set(after)
    return {
        "resolved": sorted(left - right), "remaining": sorted(left & right),
        "introduced": sorted(right - left),
    }


def options(current, available, fixes):
    cached = sorted(v for v in available if v > current and not v.is_prerelease and not v.is_devrelease)
    published = set()
    for value in fixes:
        try:
            v = Version(value)
        except InvalidVersion:
            continue
        if v > current and not v.is_prerelease and not v.is_devrelease:
            published.add(v)
    minimum = min(published, default=None)
    chosen = []
    if cached:
        above = [v for v in cached if minimum is None or v >= minimum]
        chosen = [(above or cached)[0], cached[-1]]
    elif minimum is not None:
        chosen = [minimum]
    return list(dict.fromkeys(chosen))


def proposals(scan, folder, recheck, check):
    pinned = inventory(scan)
    recheck.verify_catalog()
    available = wheel_index(folder)
    targets = defaultdict(lambda: {"fixes": set(), "addresses": set(), "roles": set(), "score": 0})
    parents = defaultdict(set)
    for edge in scan["edges"]:
        parents[edge["dependency"]].add(edge["parent"])
    for row in scan["findings"]:
        check()
        name = row["package"]
        for target in [name, *sorted(parents[name] - {name})]:
            if target not in pinned:
                continue
            item = targets[target]
            item["addresses"].add(identifier(row))
            item["roles"].add("parent" if target != name else "dependency")
            if target == name:
                item["fixes"].update(row["published_fixes"])
            level = row["assessment"]["priority"]
            item["score"] += 10 if level in ("critical", "high") else 1
    choices, missing = {}, []
    ranked = sorted(targets, key=lambda name: (-targets[name]["score"], name))
    for name in ranked:
        t = targets[name]
        versions = options(Version(pinned[name]), available[name], t["fixes"])
        if not versions:
            missing.append(name)
            continue
        choices[name] = [
            {"package": name, "from": pinned[name], "to": str(v),
             "kind": sorted(t["roles"]), "addresses": sorted(t["addresses"]),
             "cached": v in available[name]} for v in versions
        ]
    selected = list(choices)[:MAX_TARGETS]
    groups = [[one] for name in selected for one in choices[name]]
    # Reserve space for a coordinated change before exploring smaller subsets.
    if len(selected) >= 2:
        groups.append([choices[n][0] for n in selected])
        groups.append([choices[n][-1] for n in selected])
    for count in range(2, len(selected) + 1):
        for subset in combinations(selected, count):
            groups.extend(product(*(choices[n] for n in subset)))
    candidates, seen = [], set()
    for changes in groups:
        key = tuple(sorted((c["package"], c["to"]) for c in changes))
        if key in seen:
            continue
        seen.add(key)
        if len(candidates) >= MAX_RUNS:
            continue
        check()
        wanted = {**pinned, **dict(key)}
        preview = recheck.run(wanted, check)
        candidates.append({
            "id": f"plan-{len(candidates)+1:02d}", "changes": list(changes),
            "type": "single" if len(changes) == 1 else "combined",
            "projection": {**delta(recheck.original, preview["findings"]),
                           "unevaluated_packages": preview["unevaluated_packages"]},
            "status": "unverified",
        })
    guidance = {
        "idna": "Limit domain input length before conversion, including content supplied through staff tools. Confirm that the limit is applied on every entry path.",
        "werkzeug": "Check the deployment OS and restrict file serving to approved directories and known file names. Confirm the restriction on each deployment.",
        "django": "Apply bounded request and field sizes before HTML processing. Confirm the same limits on batch imports and templates.",
        "pyyaml": "Restrict configuration imports to trusted files. Review the loader choice and migrate untrusted input to a safe loader where compatible.",
    }
    advice = []
    for row in scan["findings"]:
        a = row["assessment"]
        guidance_source = a.get("mapping") or a.get("knowledge", {})
        if guidance_source.get("condition"):
            note = guidance_source["condition"]
            if guidance_source.get("platform"):
                note += " Confirm the deployment condition before adjusting priority."
            advice.append({
                "finding_id": row["finding_id"], "status": "unverified",
                "action": guidance.get(row["package"], note), "condition": note,
                "reference": guidance_source["reference"],
            })
    return {
        "source_scope": scan["packages"][0]["scope"], "catalog_revision": recheck.revision,
        "baseline_pins": pinned, "priorities": recheck.original, "candidates": candidates,
        "missing_baseline_wheels": sorted(n for n, v in pinned.items() if Version(v) not in available[n]),
        "no_upgrade_available": missing, "manual_review": advice,
        "search": {"max_candidates": MAX_RUNS, "excluded_targets": list(choices)[MAX_TARGETS:],
                   "omitted_combinations": len(seen) - len(candidates),
                   "policy": "Up to five targets and two stable versions each. Projections change only listed pins."},
    }
