"""Parse dependency metadata as data. Never import anything from a project."""

from __future__ import annotations

import json
import re
import tomllib
from pathlib import PurePosixPath

import networkx as nx
from packaging.requirements import InvalidRequirement, Requirement
from packaging.specifiers import InvalidSpecifier, SpecifierSet
from packaging.utils import canonicalize_name
from packaging.version import InvalidVersion, Version

from .ingest import InputError

MAX_PACKAGES = 15000
MAX_LINKS = 80000
PARSER_VERSION = "1.0.0"


def clean(name):
    return canonicalize_name(name, validate=True)


def version_pin(spec):
    try:
        matches = SpecifierSet(spec)
        for test in matches:
            if test.operator in ("==", "===") and "*" not in test.version:
                v = Version(test.version)
                if v in matches:
                    return str(v)
    except (ValueError, InvalidSpecifier):
        pass
    return None


def parse(path, raw):
    name = PurePosixPath(path).name.lower()
    rows, notes = [], []

    def warn(message):
        if len(notes) < 100:
            notes.append(message)

    def add(
        key,
        version=None,
        spec="",
        role="declared",
        line=None,
        deps=(),
        marker="",
        group="",
    ):
        if len(rows) >= MAX_PACKAGES:
            raise InputError("Too many package entries.")
        if (
            not isinstance(spec, str)
            or not isinstance(marker, str)
            or not isinstance(group, str)
        ):
            raise ValueError("Malformed dependency metadata.")
        if "://" in spec or "@" in spec:
            spec = ""
            warn("Direct reference omitted.")
        if (
            len(key) > 255
            or len(spec) > 8192
            or len(marker) > 8192
            or len(group) > 1024
        ):
            raise InputError("Dependency metadata too long.")
        if version:
            version = str(Version(version))
            if len(version) > 250:
                raise ValueError("Version too long")
        else:
            version = version_pin(spec)
        rows.append(
            dict(
                name=clean(key),
                version=version,
                specifier=spec,
                role=role,
                line=line,
                dependencies=sorted({clean(k) for k in deps}),
                marker=marker,
                group=group,
            )
        )

    def req(text, line=None, role="declared", group=""):
        if len(text) > 8192:
            warn("Unusually long dependency skipped.")
            return
        try:
            item = Requirement(text)
            if item.url:
                warn("Direct reference has no verified package version.")
            add(
                item.name,
                spec=str(item.specifier),
                role=role,
                line=line,
                marker=str(item.marker or ""),
                group=group,
            )
        except InvalidRequirement:
            warn(f"Unsupported requirement at line {line or 'unknown'}.")

    try:
        text = raw.decode("utf-8-sig")
        if name.endswith((".txt", ".in")):
            constraint = name.startswith("constraints")
            continuation = ""
            for num, line in enumerate(text.splitlines(), 1):
                if not continuation:
                    start = num
                line = continuation + line.strip()
                continuation = ""
                if not line or line.startswith("#"):
                    continue
                if line.endswith("\\"):
                    if len(line) > 65536:
                        raise InputError("Requirement exceeds continuation limit.")
                    continuation = line[:-1] + " "
                    continue
                if line.startswith("-"):
                    warn(
                        f"Line {start} is a directive. Local manifests are scanned independently."
                    )
                    continue
                if constraint:
                    continue
                line = re.split(r"\s+(?:#|--hash(?:=|\s))", line, maxsplit=1)[0].strip()
                req(line, start, "direct" if name.endswith(".in") else "declared")
            if continuation:
                warn("Unfinished line continuation.")
            if constraint:
                warn("Constraints do not establish installed versions. File skipped.")
        elif name == "pyproject.toml":
            data = tomllib.loads(text)
            project = data.get("project", {})
            for dep in project.get("dependencies", []):
                req(dep, role="direct")
            for group, items in project.get("optional-dependencies", {}).items():
                for dep in items:
                    req(dep, role="direct", group=group)
            for group, items in data.get("dependency-groups", {}).items():
                for dep in items:
                    if isinstance(dep, str):
                        req(dep, role="direct", group=group)
                    else:
                        warn("Dependency group includes are not expanded.")
            poetry = data.get("tool", {}).get("poetry", {})

            def declared(items, group=""):
                for key, val in items.items():
                    if key.lower() == "python":
                        continue
                    spec = (
                        val
                        if isinstance(val, str)
                        else val.get("version", "")
                        if isinstance(val, dict)
                        else ""
                    )
                    try:
                        pin = str(Version(spec))
                        spec = "==" + pin
                    except InvalidVersion:
                        pass
                    add(key, spec=spec, role="direct", group=group)

            declared(poetry.get("dependencies", {}))
            for group, items in poetry.get("group", {}).items():
                declared(items.get("dependencies", {}), group)
            if "dependencies" in project.get("dynamic", []):
                warn("Dynamic project dependencies require a resolved inventory.")
        elif name in ("uv.lock", "poetry.lock") or name.startswith("pylock."):
            data = tomllib.loads(text)
            for pkg in data[
                "package" if name in ("uv.lock", "poetry.lock") else "packages"
            ]:
                ds = pkg.get("dependencies", [])
                deps = [d if isinstance(d, str) else d["name"] for d in ds]
                src = pkg.get("source", {})
                if any(src.get(k) == "." for k in ("editable", "virtual")):
                    for dep in deps:
                        add(dep, role="direct")
                    continue
                add(
                    pkg["name"],
                    pkg.get("version"),
                    role="locked",
                    deps=deps,
                    marker=pkg.get("marker", ""),
                )
        elif name == "pipfile.lock":
            d = json.loads(text)
            for group in ("default", "develop"):
                for k, pkg in d.get(group, {}).items():
                    add(
                        k,
                        spec=pkg.get("version", ""),
                        role="locked",
                        marker=pkg.get("markers", ""),
                        group=group,
                    )
            warn("Pipfile.lock lists versions without parent edges.")
        elif name == "pip-inspect.json":
            for rec in json.loads(text)["installed"]:
                pkg = rec["metadata"]
                deps = []
                for dep in pkg.get("requires_dist", []):
                    try:
                        deps.append(Requirement(dep).name)
                    except InvalidRequirement:
                        warn("Unrecognised installed dependency declaration.")
                add(
                    pkg["name"],
                    pkg["version"],
                    role="direct" if rec.get("requested") else "locked",
                    deps=deps,
                )
    except InputError:
        raise
    except (
        ValueError,
        TypeError,
        IndexError,
        KeyError,
        AttributeError,
        RecursionError,
    ) as exc:
        raise InputError(
            f"Cannot parse manifest {path}. Check encoding, syntax and package versions."
        ) from exc
    return rows, notes


def inventory(files, cached_parse, check):
    """Combine by directory. Graph edges are declarations, not runtime calls."""
    groups = {}
    warnings = []
    cache_hits = 0
    count = 0
    links = 0
    for file in sorted(files):
        check()
        parsed, hit = cached_parse(file, files[file])
        cache_hits += int(hit)
        rows, notes = parsed
        count += len(rows)
        links += sum(len(r["dependencies"]) for r in rows)
        if count > MAX_PACKAGES or links > MAX_LINKS:
            raise InputError("Dependency inventory limit exceeded.")
        warnings.extend(f"{file}: {note}" for note in notes)
        scope = str(PurePosixPath(file).parent)
        group = groups.setdefault(scope, {})
        for row in rows:
            group.setdefault(row["name"], []).append(dict(row, path=file))
    items, edges = [], []
    for scope, by_name in groups.items():
        graph = nx.DiGraph()
        roots = set()
        for name, rows in by_name.items():
            graph.add_node(name)
            for row in rows:
                if row["role"] == "direct":
                    roots.add(name)
                for dep in row["dependencies"]:
                    graph.add_edge(name, dep)
                    edges.append(
                        {
                            "scope": scope,
                            "parent": name,
                            "parent_version": row["version"],
                            "dependency": dep,
                            "source": row["path"],
                            "in_inventory": dep in by_name,
                        }
                    )
        graph.add_edges_from(("", r) for r in sorted(roots))
        parents = {t: s for s, t in nx.bfs_edges(graph, "")} if "" in graph else {}
        for name, rows in sorted(by_name.items()):
            check()
            by_version = {}
            for record in rows:
                by_version.setdefault(record["version"], []).append(record)
            versions = set(by_version) - {None}
            if len(versions) > 128:
                raise InputError("Too many alternative versions for one package.")
            unresolved = [r for r in rows if not r["version"]]
            if len(versions) > 1:
                warnings.append(
                    f"{scope}: {name} has multiple versions. Each is checked separately."
                )
            # Never assign a declared range an arbitrary installed version.
            bound = False
            if (
                len(versions) == 1
                and unresolved
                and any(
                    r["role"] == "locked" or r["path"].endswith("pip-inspect.json")
                    for r in rows
                )
            ):
                v = next(iter(versions))
                try:
                    bound = all(
                        not r["specifier"]
                        or SpecifierSet(r["specifier"]).contains(v, prereleases=True)
                        for r in unresolved
                    )
                except InvalidSpecifier:
                    bound = False
            if unresolved and versions and not bound:
                warnings.append(
                    f"{scope}: {name} declarations could not be linked to one compatible lock entry."
                )
            if not bound and unresolved:
                versions.add(None)
            role = (
                "direct"
                if name in roots
                else "transitive"
                if name in parents
                else "declared"
                if any(r["role"] == "declared" for r in rows)
                else "unknown"
            )
            trail = [name]
            while parents.get(trail[0]) and len(trail) < 25:
                trail.insert(0, parents[trail[0]])
            for v in sorted(versions, key=lambda s: s or ""):
                evidence = [
                    {
                        k: r[k]
                        for k in [
                            "path",
                            "line",
                            "specifier",
                            "group",
                            "marker",
                            "role",
                            "version",
                        ]
                        if r[k] is not None and r[k] != ""
                    }
                    for r in by_version[v] + (unresolved if bound else [])
                ]
                items.append(
                    dict(
                        scope=scope,
                        name=name,
                        version=v,
                        relationship=role,
                        dependency_path=trail
                        if role in ("direct", "transitive")
                        else [],
                        path_truncated=bool(parents.get(trail[0])),
                        evidence=evidence,
                    )
                )
    return items, edges, warnings, cache_hits
