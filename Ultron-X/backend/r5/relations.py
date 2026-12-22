"""Bounded provenance for dependency links. Only inventory edges drive the solver."""
from collections import Counter, defaultdict
from pathlib import PurePosixPath
import re

from packaging.utils import canonicalize_name

# Exact release metadata, not a resolver. Never infer a version or add a
# package. In particular, installed extras, markers and vendor builds may vary.
REFERENCE = {
    ("requests", "2.32.3"): (
        ("certifi", "charset-normalizer", "idna", "urllib3"),
        "https://pypi.org/project/requests/2.32.3/"),
    ("reportlab", "4.3.1"): (
        ("pillow", "chardet"),
        "https://pypi.org/project/reportlab/4.3.1/"),
}
NAME = re.compile(r"[a-zA-Z0-9](?:[a-zA-Z0-9_.-]{0,198}[a-zA-Z0-9])?")
VIA = re.compile(r"#\s*via(?:\s+(.*))?$", re.I)
CAP = 12


def annotations(files, declared):
    """Accept only literal pip-compile names attached to an inventoried line."""
    for path in sorted(declared):
        if not path.lower().endswith((".txt", ".in")):
            continue
        lines = files[path].decode("utf-8-sig", errors="replace").splitlines()
        for start, child in declared[path].items():
            if not start or start > len(lines):
                continue
            cursor = start - 1
            # Follow continuation hashes within this requirement only.
            while (cursor + 1 < len(lines) and cursor - start < 1024 and
                   lines[cursor].rstrip().endswith("\\") and
                   lines[cursor + 1].lstrip().startswith("--hash")):
                cursor += 1
            match = re.search(r"\s+#\s*via\s+([^#]+)$", lines[cursor], re.I)
            if match:
                labels = [(cursor + 1, match.group(1))]
            else:
                cursor += 1
                if cursor >= len(lines):
                    continue
                match = VIA.fullmatch(lines[cursor].strip())
                if not match:
                    continue
                labels = [(cursor + 1, match.group(1))] if match.group(1) else []
                if not labels:
                    for pos in range(cursor + 1, min(len(lines), cursor + 1 + CAP)):
                        sub = re.fullmatch(r"\s*#\s{2,}(\S+)\s*", lines[pos])
                        if not sub:
                            break
                        labels.append((pos + 1, sub.group(1)))
            for line, raw in labels:
                for name in raw.split(",", CAP)[:CAP]:
                    if NAME.fullmatch(name.strip()):
                        yield str(PurePosixPath(path).parent), child, canonicalize_name(name.strip()), path, line


def enrich(items, edges, files):
    counts = Counter((p["scope"], p["name"]) for p in items)
    by_name, declared = {}, defaultdict(dict)
    for p in items:
        key = p["scope"], p["name"]
        p["parent_evidence"] = []
        if counts[key] == 1:
            by_name[key] = p
            for e in p["evidence"]:
                if e.get("line"):
                    declared[e["path"]][e["line"]] = p["name"]
    seen = set()
    totals = Counter()
    limited = set()

    def add(scope, child, parent, kind, source, line=None, version=None):
        key = scope, child
        item = by_name.get(key)
        ancestor = by_name.get((scope, parent))
        if not item or not ancestor or child == parent:
            return
        if version and ancestor["version"] != version:
            return
        if kind != "submitted" and (not ancestor["version"] or not item["version"]):
            return
        # Prefer submitted dependency rows, then annotation, then external metadata.
        if (scope, child, parent) in seen:
            return
        if len(item["parent_evidence"]) >= CAP:
            limited.add(key)
            return
        seen.add((scope, child, parent))
        row = dict(parent=parent, parent_version=ancestor["version"], kind=kind, source=source)
        if line:
            row["line"] = line
        item["parent_evidence"].append(row)
        totals[kind] += 1

    for edge in edges:
        if edge["in_inventory"]:
            add(edge["scope"], edge["dependency"], edge["parent"], "submitted",
                edge["source"], version=edge["parent_version"])
    for scope, child, parent, path, line in annotations(files, declared):
        add(scope, child, parent, "annotation", path, line)
    for (scope, parent), item in by_name.items():
        profile = REFERENCE.get((parent, item["version"]))
        if profile:
            for child in profile[0]:
                add(scope, child, parent, "release_metadata", profile[1])
    return dict(parent_links=dict(totals), truncated_packages=len(limited),
                ambiguous_names=sum(n > 1 for n in counts.values()),
                roles=dict(Counter(p["relationship"] for p in items)),
                missing_children=sum(not e["in_inventory"] for e in edges),
                package_rows=len(items))
