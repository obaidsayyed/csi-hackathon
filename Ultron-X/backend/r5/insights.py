"""Explain the boundaries of each decision without changing the decision."""
from collections import Counter, defaultdict

from . import relations


FOLLOW_UP = {
    "missing_source": "Include application Python files under the matching dependency directory.",
    "ambiguous_version": "Supply one resolved environment per directory so calls can be assigned to a version.",
    "incomplete_source": "Review omitted or unparsed files and rescan a smaller, complete project scope.",
    "worker_unavailable": "Check the local analysis worker and repeat the scan before relying on call evidence.",
    "no_entry": "Include the application launcher or route registration in this scope.",
    "unsupported_calls": "Trace the unresolved dispatch sites and callbacks from the real launcher.",
    "ambiguous_target": "Check shadowing, loader selection and runtime replacement of imported objects.",
    "transitive_gap": "Confirm the installed dependency graph and inspect the parent library's call path.",
    "no_mapping": "Compare the affected operation in the advisory with the deployed package and its callers.",
    "partial_mapping": "Inspect wrappers, indirect invocations and runtime options outside the direct rule.",
    "supported_path": "Check the runtime conditions and who controls the relevant input on this path.",
    "no_supported_path": "Review other entry points, plugins and deployment-only code before closing this finding.",
}


def target(rule):
    if not rule:
        return ""
    api = " or ".join(rule["symbols"])
    mode = rule.get("mode")
    if mode == "decoder":
        return "Image.open restricted to " + rule["format"] + " followed by " + api + " on that image"
    if mode == "rank_filter":
        return api + " with a constructed ImageFilter.RankFilter"
    if mode == "morph":
        return api + " on a MorphOp with an identified image argument"
    if mode == "open":
        return api + " restricted to " + rule["format"]
    if mode == "save":
        return api + " with explicit output format " + rule["format"]
    return api


def describe(a, pkg, parents, nearby):
    rule = a["mapping"]
    area = a["knowledge"].get("area")
    reason = a["knowledge"].get("rule_limit", a["reason_code"])
    operation = target(rule)
    calls = a["usage"]["calls"]
    symbols = {p["symbol"] for p in calls}
    if reason == "partial_mapping":
        if symbols.intersection(rule["symbols"]):
            gap = "The API name appeared, but the receiver or arguments did not establish " + operation + "."
        else:
            gap = "No supported path established " + operation + ". This rule covers direct matches only."
    elif reason == "no_mapping":
        gap = ("The advisory describes " + area + ". " if area else "") + (
            "There is no reviewed API rule for this match. Package usage cannot settle reachability.")
    else:
        gap = a["reason"]
    observation = ""
    if reason in {"partial_mapping", "no_mapping"}:
        if "brotli.compress" in symbols and area == "Brotli decompression":
            observation = "The observed compression call writes data. It does not establish decompression."
        elif pkg == "pillow":
            if rule and rule.get("mode") in {"decoder", "open"} and "PIL.Image.new" in symbols:
                observation = "Creating a blank image does not establish a path into this input format."
            elif rule and rule.get("mode") == "save" and "PIL.Image.Image.save" in symbols:
                observation = "An output filename alone cannot confirm the encoder or the options passed to it."
            elif area == "PDF processing" and "PIL.Image.Image.save" in symbols:
                observation = "An image save does not establish Pillow PDF parsing or append operations."
            elif area in {"Font processing", "Font rendering"} and "PIL.ImageDraw.ImageDraw.text" in symbols:
                observation = "Drawing text alone does not establish the font engine, font input or stroke settings."
        elif pkg == "certifi" and "certifi.where" in symbols:
            observation = "The code retrieves a bundle path. Which certificates the runtime accepts is unresolved."
        elif pkg == "urllib3" and parents:
            observation = "A parent may use the HTTP library internally. Its response handling needs separate evidence."
        elif pkg == "requests" and any(s.startswith("requests.Session.") for s in symbols):
            observation = "A session request alone does not establish this helper call inside Requests."
    if not observation and calls and a["classification"] == "unknown":
        observation = "The observed call to " + calls[0]["symbol"] + " is package-level evidence only."
    if nearby and pkg == "certifi" and any(p.get("options", {}).get("verify") == "certifi.where()" for p in nearby):
        observation = "A request passes the bundle path to verify. Certificate selection and trust at runtime remain unresolved."
    if pkg == "requests" and area == "Credential file lookup" and any(
            item["options"].get("trust_env") is False for item in a["usage"].get("settings", [])):
        observation = ("A session sets trust_env to false. That observation cannot establish credential "
                       "handling for other sessions or explicit helper calls.")
    next_step = FOLLOW_UP.get(reason, FOLLOW_UP["no_mapping"])
    if reason in {"partial_mapping", "no_mapping"} and parents and not calls:
        next_step = "Confirm the parent relationship in the deployed environment and trace its internal use of this package."
    return dict(code=reason, gap=gap, expected=operation, observation=observation,
                next_step=next_step, related_calls=nearby,
                rule_kind=("direct_only" if rule and rule.get("positive_only") else
                           "reviewed" if rule else "unmapped"))


def enrich(bundle, items, edges, findings, analysis):
    dependency = relations.enrich(items, edges, bundle.files)
    packages = {(p["scope"], p["name"], p["version"]): p for p in items}
    calls = {}
    for f in findings:
        a = f["assessment"]
        if a["usage"]["calls"]:
            calls[f["scope"], f["package"], f["version"]] = a["usage"]["calls"]
    reasons, kinds, limitations = Counter(), Counter(), Counter()
    counts = defaultdict(Counter)
    for f in findings:
        key = f["scope"], f["package"], f["version"]
        a = f["assessment"]
        parents = packages[key]["parent_evidence"]
        # Report observed parent call sites as context only. They never create
        # a child hit, an input origin or a verified dependency edge.
        nearby = []
        for link in parents[:3]:
            parent_key = f["scope"], link["parent"], link["parent_version"]
            points = calls.get(parent_key, ())
            for point in points:
                if point.get("options") and len(nearby) < 4:
                    nearby.append(dict(point, parent=link["parent"], kind=link["kind"]))
        detail = describe(a, f["package"], parents, nearby)
        if a["classification"] == "unknown":
            scope = analysis["scopes"].get(f["scope"], {})
            limits = scope.get("limitations", [])
            if detail["code"] in {"incomplete_source", "unsupported_calls", "ambiguous_target", "no_entry"}:
                detail["scope_limits"] = limits[:4]
        a["review_detail"] = detail
        if parents:
            detail["parents"] = parents[:3]
        classification = a["classification"]
        kinds[detail["rule_kind"]] += 1
        counts[key]["findings"] += 1
        counts[key][classification] += 1
        if a["mapping"]:
            counts[key]["mapped"] += 1
        if classification == "unknown":
            reasons[detail["code"]] += 1
    scopes = analysis["scopes"]
    rows = list(scopes.values())
    for row in rows:
        limitations.update(row.get("limitation_sites", {}))
    def total(key):
        return sum(row.get(key, 0) for row in rows)
    parsed, excluded, received = total("parsed"), total("excluded_tests_or_setup"), total("files")
    analysis["coverage"] = dict(
        python_files=len(bundle.sources), parsed=parsed, excluded_tests_or_setup=excluded,
        omitted=bundle.omitted, not_processed=len(bundle.sources) - received,
        unassigned=analysis["unassigned_sources"], incomplete=received - parsed - excluded,
        scopes=len(rows), entries=total("entries"), call_edges=total("call_edges"),
        findings=len(findings), mapped=analysis["mapped_findings"], rule_kinds=dict(kinds),
        unknown_reasons=dict(reasons), limitation_sites=dict(limitations), dependency=dependency,
        packages=[dict(scope=scope, name=name, version=version, **values)
                  for (scope, name, version), values in counts.items()],
    )
