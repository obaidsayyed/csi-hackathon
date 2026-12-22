"""Original project exports. A candidate is always a separate observation."""

from collections import defaultdict
import io
import json
from urllib.parse import quote
import zipfile

from . import VERSION
from ..intelligence import summary as threat_text
from .evidence import LIMIT, key, location

TYPES = {
    "json": ("review.json", "application/json"),
    "sarif": ("findings.sarif", "application/sarif+json"),
    "sbom": ("inventory.cdx.json", "application/vnd.cyclonedx+json"),
    "vex": ("triage.vex.json", "application/vnd.cyclonedx+json"),
    "pdf": ("summary.pdf", "application/pdf"),
    "bundle": ("reports.zip", "application/zip"),
}


def props(**values):
    return [{"name": "r5:" + k, "value": str(v)} for k, v in values.items() if v is not None]


def cyclonedx(review, vex=False):
    scan = review.scan
    doc = {
        "bomFormat": "CycloneDX", "specVersion": "1.5", "version": 1,
        "metadata": {
            "timestamp": review.updated,
            "component": {"type": "application", "name": "Ultron X project " + review.sid,
                          "bom-ref": "original", "version": scan["manifest_fingerprint"][:16]},
            "properties": props(feeds=json.dumps(scan["catalog"].get("feeds", [])), scan_id=review.sid, catalog_built_utc=scan["catalog"]["built_utc"],
                                catalog_revision=scan["catalog"]["revision"], inventory="original project",
                                unresolved=scan["summary"]["unresolved"],
                                missing_edges=scan["summary"]["missing_dependency_edges"],
                                verification_id=review.vid, limitations=LIMIT),
        },
        "components": [],
    }
    ids, by_name = {}, defaultdict(list)
    links = defaultdict(set)
    for index, p in enumerate(scan["packages"]):
        ref = ids[key(p)] = f"p{index}"
        by_name[p["scope"], p["name"]].append(ref)
        entry = {"type": "library", "name": p["name"], "bom-ref": ref,
                 "properties": props(directory=p["scope"], relationship=p["relationship"], status=p["status"])}
        if p["version"]:
            entry.update(version=p["version"], purl="pkg:pypi/" + p["name"] + "@" + quote(p["version"], safe=""))
        doc["components"].append(entry)
        if p["relationship"] == "direct":
            links["original"].add(ref)
    for edge in scan["edges"]:
        candidates = by_name[edge["scope"], edge["dependency"]]
        parent = ids.get((edge["scope"], edge["parent"], edge.get("parent_version")))
        if parent and edge["in_inventory"] and len(candidates) == 1 and candidates[0] != parent:
            links[parent].add(candidates[0])
    # Omit uncertain nodes from the dependency graph rather than asserting they have no children.
    doc["dependencies"] = [{"ref": ref, "dependsOn": sorted(children)} for ref, children in sorted(links.items())]
    if vex:
        doc["vulnerabilities"] = []
        for f in review.findings:
            a = f["assessment"]
            details = [a["reason"], *[r["text"] for r in a["rationale"]]]
            if a.get("usage") and a["classification"] == "unknown":
                details.append(a["usage"]["detail"])
                if a["usage"]["calls"]:
                    point = a["usage"]["calls"][0]
                    details.append("Package call " + point["symbol"] + " at " + location(point) + ".")
            review_detail = a.get("review_detail", {})
            for field in ("gap", "observation", "next_step"):
                if review_detail.get(field) and review_detail[field] not in details:
                    details.append(review_detail[field])
            if a.get("knowledge", {}).get("condition"):
                details.append(a["knowledge"]["condition"])
            if a["call_path"]:
                details.append("Call evidence at " + location(a["call_path"][-1]) + ".")
            details.extend((threat_text(f) + ".", review.action(f), LIMIT))
            doc["vulnerabilities"].append({
                "bom-ref": "v-" + f["finding_id"], "id": f["advisory_id"],
                "source": {"name": "OSV", "url": f["sources"][0]},
                "affects": [{"ref": ids[key(f)]}],
                "analysis": {"state": "in_triage", "detail": " ".join(details)},
                "recommendation": review.action(f),
                "properties": props(threat=json.dumps(f.get("threat")), intelligence=json.dumps(f.get("context")), classification=a["classification"], priority=a["priority"],
                                    finding_id=f["finding_id"], reason=a["reason_code"],
                                    usage=a.get("usage", {}).get("level"),
                                    cwes=", ".join(a.get("knowledge", {}).get("cwes", [])) or None,
                                    reported_context=json.dumps(a["answers"], sort_keys=True)),
            })
    return doc


def physical(step):
    value = {"artifactLocation": {"uri": quote(step.get("file") or step["path"], safe="/")}}
    if step.get("line"):
        value["region"] = {"startLine": step["line"]}
    return {"physicalLocation": value}


def sarif(review):
    rules, indices, results = [], {}, []
    for f in review.findings:
        rid, a = f["advisory_id"], f["assessment"]
        if rid not in indices:
            indices[rid] = len(rules)
            rules.append({"id": rid, "shortDescription": {"text": f"Dependency advisory {rid}"},
                          "helpUri": f["sources"][0]})
        path = a["call_path"]
        manifest = review.inventory[key(f)]["evidence"][0]
        primary = path[-1] if path else manifest
        result = {
            "ruleId": rid, "ruleIndex": indices[rid],
            "level": {"high": "error", "critical": "error", "medium": "warning",
                      "low": "note", "review": "warning"}[a["priority"]],
            "message": {"text": (f"{f['package']} {f['version']} matches {rid}. "
                                 f"Review priority is {a['priority']}. {a['reason']} {review.action(f)}")},
            "locations": [physical(primary)],
            "partialFingerprints": {"r5FindingId/v1": f["finding_id"]},
            "properties": {"r5": {"threat": f.get("threat"), "intelligence": f.get("context"), "priority": a["priority"], "reachability": a["classification"],
                                  "reason": a["reason_code"], "rationale": a["rationale"],
                                  "usage": a.get("usage"), "knowledge": a.get("knowledge"),
                                  "reviewDetail": a.get("review_detail"),
                                  "receiverEvidence": a.get("receiver_evidence"),
                                  "reported": a["answers"], "sources": f["sources"],
                                  "inputOrigin": a["input_origin"], "advisoryLabels": f["severity_labels"],
                                  "exploitability": f["exploitability"], "scope": f["scope"]}},
        }
        if path:
            result["relatedLocations"] = [dict(physical(manifest), id=1, message={"text": "Package declaration"})]
            if a["input_origin"]:
                result["relatedLocations"].append(dict(physical(a["input_origin"]), id=2,
                                                       message={"text": "Possible input source"}))
            trace = [{"location": dict(physical(s), message={"text": s["symbol"]})} for s in path]
            result["codeFlows"] = [{"threadFlows": [{"locations": trace}]}]
        results.append(result)
    return {
        "$schema": "https://docs.oasis-open.org/sarif/sarif/v2.1.0/errata01/os/schemas/sarif-schema-2.1.0.json",
        "version": "2.1.0", "runs": [{
            "tool": {"driver": {"name": "Ultron X", "version": VERSION, "rules": rules}}, "results": results,
            "properties": {"r5": review.header()},
        }],
    }


def render(review, fmt):
    if fmt == "pdf":
        from .pdf import summary
        return summary(review)
    if fmt == "bundle":
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as z:
            for name, (filename, _) in TYPES.items():
                if name != "bundle":
                    z.writestr(filename, render(review, name))
        return buf.getvalue()
    if fmt == "json":
        obj = {"schema": "r5.review.v1", **review.header(),
               "priority_order": [f["finding_id"] for f in review.findings],
               "original": review.scan, "verification": review.verification}
    elif fmt == "sarif":
        obj = sarif(review)
    elif fmt in {"vex", "sbom"}:
        obj = cyclonedx(review, fmt == "vex")
    else:
        raise ValueError("Unsupported format")
    return json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False).encode()
