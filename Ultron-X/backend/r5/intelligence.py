"""Dated, local CVE evidence. Never extrapolate a global score to an installation."""
from datetime import date


def signals(finding, catalog, today):
    feeds = {row["type"]: row for row in catalog.get("feeds", [])}
    ids = sorted(i for i in finding["identifiers"] if i.startswith("CVE-"))
    context = finding["context"]
    listed = [i for i in ids if context.get(i, {}).get("kev", {}).get("listed")]
    scored = [i for i in ids if context.get(i, {}).get("epss") is not None]
    best = max(scored, key=lambda i: context[i]["epss"], default=None)
    row = context.get(best, {})
    epss_date = (feeds.get("epss", {}).get("published") or "")[:10]
    age = (today - date.fromisoformat(epss_date)).days if epss_date else None
    return {
        "kev": "listed" if listed else "not_listed" if ids and "kev" in feeds else "unknown",
        "listed": listed, "epss_cve": best, "epss": row.get("epss"),
        "percentile": row.get("percentile"), "epss_date": epss_date or None,
        "kev_date": (feeds.get("kev", {}).get("published") or "")[:10] or None,
        "current_at_scan": age is not None and 0 <= age < 30,
        "scored_aliases": len(scored), "cve_count": len(ids),
    }


def summary(f):
    t = f.get("threat")
    if not t:
        return "Threat data unavailable for this scan."
    kev = t["kev"].replace("_", " ")
    score = "unavailable" if t["epss"] is None else f"{100*t['epss']:.3f}%"
    pct = "" if t["percentile"] is None else f" (percentile {100*t['percentile']:.2f})"
    return f"KEV {kev}   /   EPSS {score}{pct}   /   Global 30-day estimate as of {t['epss_date'] or 'unknown date'}"
