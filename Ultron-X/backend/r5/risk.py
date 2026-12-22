"""Deterministic, reviewable policy for work ordering. No exploitability score."""

from collections import Counter

POLICY = "2.1"
LEVELS = ["low", "medium", "high", "critical"]
QUESTIONS = {
    "exposure": {
        "prompt": "Who can use this feature in the deployed application?",
        "choices": ["public", "staff", "local", "unknown"],
    },
    "input_control": {
        "prompt": "Who creates the input, including content forwarded by staff?",
        "choices": ["external", "internal", "fixed", "unknown"],
    },
    "platform": {
        "prompt": "Does the target deployment meet the listed platform condition?",
        "choices": ["yes", "no", "unknown"],
    },
}
PLATFORMS = {
    "windows": "Windows",
    "windows_ntfs": "Windows with NTFS",
    "windows_pre311": "Windows using Python earlier than 3.11",
}


def questions(mapping):
    result = {key: dict(QUESTIONS[key]) for key in ("exposure", "input_control")}
    if mapping["platform"]:
        result["platform"] = dict(QUESTIONS["platform"], condition=PLATFORMS[mapping["platform"]])
    return result


def prioritise(finding):
    a = finding["assessment"]
    answers = a["answers"]
    labels = [str(s).lower().replace("moderate", "medium") for s in finding["severity_labels"]]
    severity = max((LEVELS.index(s) for s in labels if s in LEVELS), default=None)
    level = severity
    reasons = []

    def add(code, explanation):
        reasons.append({"code": code, "text": explanation})

    if severity is None:
        add("unrated", "The catalog supplies no recognised severity. Review manually.")
    else:
        add("severity", f"The highest recognised advisory severity is {LEVELS[severity]}.")
    state = a["classification"]
    if state == "unknown":
        add("insufficient_evidence", "Keep the baseline priority until coverage improves.")
    elif state == "no_path_found":
        add("limited_negative", "No supported path was found. Keep the baseline pending review.")
    else:
        add("supported_call", "The application has a supported path to the mapped API.")
        if a["input_origin"]:
            add("input_observed", "A possible input source flows to the relevant argument. Its owner is unverified.")
        else:
            add("input_unresolved", "Input origin is unresolved. Do not assume trusted content.")
        exposure = answers.get("exposure", "unknown")
        control = answers.get("input_control", "unknown")
        if answers.get("platform") == "no":
            add("platform_excluded", "The reported target lacks a required platform condition. Confirm it for every deployment.")
            if severity is not None:
                level = max(0, severity - 1)
        elif control == "external":
            add("external_content", "User reports outside content. A staff login does not change its origin.")
            level = max(2, severity or 0)
        elif exposure == "public" and control != "fixed":
            add("public_access", "Public access was reported and fixed input has not been established.")
            level = max(2, severity or 0)
        elif control == "fixed" and a["input_origin"]:
            add("conflicting_context", "Fixed content was reported, but the path includes a possible input. Verify the restriction before reducing priority.")
        elif control == "fixed" and exposure in ("local", "staff"):
            add("restricted_fixed", "Restricted access and developer-controlled content were reported. Recheck both assumptions on deployment.")
            if severity is not None:
                level = max(0, severity - 1)
        else:
            add("review_context", "Access restrictions alone do not establish who creates the content.")
        if a["mapping"]["platform"] and answers.get("platform", "unknown") == "unknown":
            add("platform_pending", "The deployment platform condition remains unconfirmed.")
    signals = finding.get("threat", {})
    if (state == "reachable" and answers.get("platform") != "no"
            and signals.get("current_at_scan") and (signals.get("epss") or 0) >= 0.10):
        add("epss", "Reachable with global EPSS of at least 10% at scan time. Keep at least high review priority.")
        level = max(2, level or 0)
    if any(data.get("kev", {}).get("listed") for data in finding["context"].values()):
        add("kev", "The local KEV feed lists this issue. Keep at least high review priority.")
        level = max(2, level or 0, severity or 0)
    a["priority"] = LEVELS[level] if level is not None else "review"
    a["rationale"] = reasons


def counts(findings):
    frequency = Counter(f["assessment"]["priority"] for f in findings)
    return {p: frequency[p] for p in [*LEVELS, "review"]}


class InvalidAnswer(ValueError):
    pass


def answer(report, finding_id, changes, timestamp):
    """Update only reported context. Static evidence and advisory data are immutable."""
    finding = next((row for row in report["findings"] if row.get("finding_id") == finding_id), None)
    if finding is None:
        raise KeyError(finding_id)
    a = finding["assessment"]
    if not changes or any(k not in a["questions"] or v not in a["questions"][k]["choices"]
                          for k, v in changes.items()):
        raise InvalidAnswer("Use an offered question and one of its listed choices.")
    previous = a["priority"]
    before = a["answers"].copy()
    a["answers"].update(changes)
    prioritise(finding)
    if a["answers"] != before:
        a["history"].append({
            "utc": timestamp, "previous_answers": before, "answers": a["answers"].copy(),
            "previous_priority": previous, "priority": a["priority"],
            "reason_codes": [item["code"] for item in a["rationale"]],
        })
        a["history"] = a["history"][-20:]
    report["summary"]["priorities"] = counts(report["findings"])
    return {"finding_id": finding_id, "previous_priority": previous,
            "priority": a["priority"], "assessment": a}
