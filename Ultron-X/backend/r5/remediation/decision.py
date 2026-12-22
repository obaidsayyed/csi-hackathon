"""Evaluate executed plans. A projection is never evidence for a recommendation."""

from collections import Counter

from packaging.utils import canonicalize_name, InvalidName
from packaging.version import Version, InvalidVersion

from .plan import MAX_PACKAGES, delta, distance


def environment(raw, requested):
    if not isinstance(raw, dict) or not 0 < len(raw) <= MAX_PACKAGES:
        return None
    result = {}
    try:
        for key, value in raw.items():
            if not isinstance(key, str) or not isinstance(value, str) or max(len(key), len(value)) > 250:
                return None
            name = canonicalize_name(key, validate=True)
            if name in result:
                return None
            result[name] = str(Version(value))
        if any(name not in result or Version(result[name]) != Version(ver)
               for name, ver in requested.items()):
            return None
    except (InvalidName, InvalidVersion, ValueError):
        return None
    return result


def outcomes(raw, code):
    if not isinstance(raw, dict) or not 0 < len(raw) <= 4000:
        return None
    for ident, status in raw.items():
        if (not isinstance(ident, str) or not 0 < len(ident) <= 1024
                or any(ord(c) < 32 for c in ident)
                or status not in ("passed", "failed", "skipped")):
            return None
    counts = Counter(raw.values())
    if type(code) is not int or code != int(counts["failed"] > 0):
        return None
    return {
        "total": len(raw), "passed": counts["passed"], "failed": counts["failed"],
        "skipped": counts["skipped"], "outcomes": dict(sorted(raw.items())),
    }


def compare(baseline, candidate, priorities):
    before, after = baseline["tests"]["outcomes"], candidate["tests"]["outcomes"]
    original, proposed = baseline["installed"], candidate["installed"]
    left, right = baseline["rescan"]["findings"], candidate["rescan"]["findings"]
    status = delta(left, right)
    differences = {
        n: {"from": original.get(n), "to": proposed.get(n)}
        for n in sorted(original.keys() | proposed.keys()) if original.get(n) != proposed.get(n)
    }
    penalty = sum(distance(row["from"], row["to"]) if row["from"] and row["to"] else 100
                  for row in differences.values())
    urgent = []
    for key in status["resolved"]:
        reported = priorities.get(key)
        if reported is not None:
            high = reported["priority"] in {"high", "critical"}
        else:
            high = bool({"CRITICAL", "HIGH"} & set(left[key]["severity_labels"]))
        if high:
            urgent.append(key)
    status.update(
        new_failures=sorted(n for n in after if after[n] == "failed" and before.get(n) != "failed"),
        fixed_failures=sorted(n for n in before if before[n] == "failed" and after.get(n) == "passed"),
        new_skips=sorted(n for n in after if after[n] == "skipped" and before.get(n) != "skipped"),
        missing_tests=sorted(before.keys() - after.keys()), extra_tests=sorted(after.keys() - before.keys()),
        high_priority_resolved=urgent, environment_changes=differences, change_cost=penalty,
    )
    candidate["comparison"] = status
    reasons = []
    for key in ("new_failures", "new_skips", "missing_tests", "extra_tests", "introduced"):
        if status[key]:
            reasons.append(key)
    if not status["resolved"]:
        reasons.append("no_advisories_resolved")
    if not candidate["tests"]["passed"]:
        reasons.append("no_passing_tests")
    if candidate["rescan"]["unevaluated_packages"]:
        reasons.append("incomplete_rescan")
    if reasons:
        candidate.update(status="rejected", reasons=reasons)
    else:
        candidate.update(status="verified", reasons=[])


def metrics(row):
    c = row["comparison"]
    return (len(c["high_priority_resolved"]), len(c["environment_changes"]),
            c["change_cost"], len(c["resolved"]))


STRATEGIES = {
    "minimum": "Prioritise urgent fixes, then fewer changes. With no urgent fixes, maximise coverage first.",
    "coverage": "Maximise total fixes, then urgent fixes, then minimise package changes.",
    "balanced": "Prioritise urgent fixes, then maximise twice total fixes minus changed packages.",
}


def choose(candidates, strategy="minimum"):
    if strategy not in STRATEGIES:
        raise ValueError("Unknown ranking strategy")
    eligible = sorted((c for c in candidates if c["status"] == "verified"), key=lambda c: c["id"])
    if not eligible:
        return None, "none"
    scores = [metrics(c) for c in eligible]
    # The PRD chooses fewer changed packages before version distance on equal urgent coverage.
    # If there are no urgent fixes, prefer total coverage before disruption.
    urgent = any(r[0] for r in scores)
    goals = [(a if urgent else d, -b, -cost, d, -i)
             for i, (a, b, cost, d) in enumerate(scores)]
    labels = ["fewer_high_priority_fixes" if urgent else "fewer_fixes", "more_changes",
              "larger_version_steps", "fewer_fixes", "stable_tie_break"]
    if strategy == "coverage":
        goals = [(d, a, -b, -cost, -i) for i, (a, b, cost, d) in enumerate(scores)]
        labels = ["fewer_fixes", "fewer_high_priority_fixes", "more_changes", "larger_version_steps", "stable_tie_break"]
    elif strategy == "balanced":
        goals = [(a, 2*d-b, -b, -cost, -i) for i, (a, b, cost, d) in enumerate(scores)]
        labels = ["fewer_high_priority_fixes", "lower_balance", "more_changes", "larger_version_steps", "stable_tie_break"]
    try:
        from ortools.sat.python import cp_model
    except (ImportError, OSError):
        cp_model = None
    index, engine = None, "exact_enumeration"
    if cp_model is not None:
        try:
            model = cp_model.CpModel()
            variables = [model.new_bool_var(c["id"]) for c in eligible]
            model.add_exactly_one(variables)
            solver = cp_model.CpSolver()
            solver.parameters.num_search_workers = 1
            solver.parameters.max_time_in_seconds = 1
            # Freeze each optimum before breaking ties. No floating point scores.
            for objective in zip(*goals):
                expr = sum(v * p for v, p in zip(variables, objective))
                model.maximize(expr)
                if solver.solve(model) != cp_model.OPTIMAL:
                    break
                model.add(expr == solver.value(expr))
            else:
                index = next(i for i, v in enumerate(variables) if solver.value(v))
                engine = "ortools_cp_sat"
        except (AttributeError, ValueError, RuntimeError, TypeError, StopIteration):
            index = None
    if index is None:
        index = max(range(len(goals)), key=goals.__getitem__)
    winner = eligible[index]
    a, b, cost, d = scores[index]
    for i, other in enumerate(eligible):
        if i == index:
            other["selection"] = "selected"
            continue
        other["selection"] = next(labels[j] for j in range(5) if goals[index][j] != goals[i][j])
    return {
        "strategy": strategy, "policy": STRATEGIES[strategy],
        "candidate_id": winner["id"], "status": "verified",
        "changes": winner["comparison"]["environment_changes"],
        "resolved": winner["comparison"]["resolved"],
        "remaining": winner["comparison"]["remaining"],
        "reason": (f"Resolved {a} high or critical findings and {d} total with {b} package "
                   "changes. The same tests ran without new failures or skips, and the "
                   "rescan found no new advisory matches. Selected among executed candidates."),
        "change_cost": cost,
    }, engine
