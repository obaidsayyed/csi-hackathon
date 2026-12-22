"""Join only related evidence, retaining the original project's status."""

from dataclasses import dataclass
from functools import cached_property

from fastapi import HTTPException

ORDER = ("critical", "high", "review", "medium", "low")
LIMIT = "Static reachability cannot establish exploitability. A tested alternative does not change the original project."


def key(row):
    return row["scope"], row.get("package", row.get("name")), row["version"]


def label(row):
    return row["package"] + "/" + row["advisory_id"]


def priority_key(row):
    a = row["assessment"]
    return (ORDER.index(a["priority"]), a["classification"] != "reachable",
            row["package"], row["advisory_id"], row["scope"], row["version"])


def location(step):
    return f"{step['file']}:{step['line']}"


def show_changes(changes):
    return ", ".join(f"{name} {v['from'] or 'absent'} to {v['to'] or 'removed'}"
                     for name, v in sorted(changes.items()))


def test_summary(row):
    if "tests" not in row:
        return "No test result"
    t = row["tests"]
    return f"{t['passed']}/{t['total']} passed, {t['failed']} failed, {t['skipped']} skipped"


def conclusion(v):
    if v is None:
        return "No verification job attached. Proposed changes have not been evaluated in this report."
    r = v["recommendation"]
    if r:
        return f"{r['candidate_id']} was selected. {show_changes(r['changes'])}. {r['reason']}"
    reasons = v["blockers"] or sorted({reason for c in v["candidates"] for reason in c.get("reasons", [])})
    why = ", ".join(x.replace("_", " ") for x in reasons[:6]) or "no qualifying environment"
    return f"No fix recommended. Verification is incomplete or no candidate qualified ({why})."


def accept(job):
    if job is None:
        raise HTTPException(404, "Unknown job ID.")
    if job["status"] != "completed":
        raise HTTPException(409, "Wait for a completed job.")
    return job["result"]


@dataclass
class Review:
    sid: str
    created: str
    updated: str
    scan: dict
    vid: str | None = None
    verification: dict | None = None

    @classmethod
    def load(cls, store, sid, vid=None):
        job = store.get(sid, True)
        scan = accept(job)
        if "analysis" not in scan:
            raise HTTPException(409, "Use a completed source scan from Phase 2 or later.")
        v = None
        if vid is not None:
            v = accept(store.get(vid, True))
            if (v.get("kind") != "verification" or v["source_scan_id"] != sid
                    or any(scan[k] != v[k] for k in ("source_fingerprint", "manifest_fingerprint"))
                    or scan["catalog"]["revision"] != v["catalog_revision"]):
                raise HTTPException(409, "Choose a verification job from this source scan.")
            answers = {f["finding_id"]: f["assessment"]["answers"] for f in scan["findings"]}
            if answers != v["context_at_submission"]:
                raise HTTPException(409, "Context changed. Verify again or omit verification_id.")
        return cls(sid, job["created_utc"], job["updated_utc"], scan, vid, v)

    @cached_property
    def findings(self):
        return sorted(self.scan["findings"], key=priority_key)

    @cached_property
    def inventory(self):
        return {key(p): p for p in self.scan["packages"]}

    @cached_property
    def selected(self):
        return (self.verification or {}).get("recommendation")

    def action(self, f):
        if self.selected and label(f) in self.selected["resolved"]:
            return (f"Verified alternative {self.selected['candidate_id']} removed this version match "
                    "in the test environment. The original project still needs review.")
        if self.selected and label(f) in self.selected["remaining"]:
            return "This match remains in the selected environment. Review other options."
        fixes = f["published_fixes"]
        if fixes:
            return ("Review published fix versions " + ", ".join(fixes[:4]) +
                    (" and others" if len(fixes) > 4 else "") + ". Check compatibility before adopting one.")
        return "Review the advisory and deployment conditions. No verified change covers this finding."

    def brief(self, row):
        a = row["assessment"]
        return {
            **{k: row[k] for k in ("finding_id", "advisory_id", "package", "version", "scope", "severity_labels")},
            "threat": row.get("threat"), "usage": a.get("usage"), "knowledge": a.get("knowledge"),
            "reason_code": a["reason_code"], "review_detail": a.get("review_detail"),
            "receiver_evidence": a.get("receiver_evidence"),
            "classification": a["classification"], "priority": a["priority"],
            "reason": a["reason"], "rationale": a["rationale"], "answers": a["answers"],
            "input_origin": a["input_origin"], "call_path": a["call_path"],
            "manifest": self.inventory[key(row)]["evidence"][0], "action": self.action(row),
            "sources": row["sources"], "questions": a["questions"],
        }

    def header(self):
        return {
            "scan_id": self.sid, "verification_id": self.vid, "created_utc": self.created,
            "updated_utc": self.updated, "catalog": self.scan["catalog"],
            "strategy": self.verification.get("strategy","minimum") if self.verification else None,
            "coverage": self.scan.get("analysis", {}).get("coverage"),
            "usage_counts": self.scan.get("analysis", {}).get("usage_counts"),
            "mapping_revision": self.scan.get("analysis", {}).get("mapping_revision"),
            "summary": self.scan["summary"], "conclusion": conclusion(self.verification),
            "limits": LIMIT,
        }
