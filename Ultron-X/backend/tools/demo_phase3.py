"""Exercise the complete public workflow on a resettable copy of the bundled sample."""

import argparse
import asyncio
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic

import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from r5.api import create_app
from r5.service import Config

API = "/api/v1/scans"


async def wait_for_result(client, sid):
    last = None
    start = monotonic()
    while True:
        job = (await client.get(f"{API}/{sid}")).raise_for_status().json()
        if job["status"] == "completed":
            return (await client.get(f"{API}/{sid}/result")).raise_for_status().json()
        if job["status"] in ("failed", "cancelled"):
            raise RuntimeError(job["error"] or job["status"])
        if monotonic() - start > 900:
            await client.post(f"{API}/{sid}/cancel")
            raise RuntimeError("Demo stopped after its 15 minute safety limit.")
        stage = (job["stage"], (job.get("summary") or {}).get("candidate"))
        if stage != last:
            print("  ", stage[0], stage[1] or "", flush=True)
            last = stage
        await asyncio.sleep(0.08)


def describe(report):
    print("\nBaseline and candidate environments")
    for row in [report["baseline"], *report["candidates"]]:
        changes = ", ".join(c["package"] + " " + c["to"] for c in row.get("changes", []))
        tests = row.get("tests")
        measured = (f"{tests['passed']}/{tests['total']} passed, {tests['skipped']} skipped"
                    if tests else "no test result")
        print(f"  {row['id']} {changes or 'original'} | {row['status']} | {measured}")
        if tests:
            for name, status in tests["outcomes"].items():
                if status != "passed":
                    print("    ", status, name)
        if "rescan" in row:
            print("    Rescanned matches:", list(row["rescan"]["findings"]))
        if "comparison" in row:
            d = row["comparison"]
            print("    Resolved:", d["resolved"], "| Remaining:", d["remaining"])
            print("    Introduced:", d["introduced"], "| New failures:", d["new_failures"])
        elif "projection" in row:
            print("    Version projection only. Remaining:", row["projection"]["remaining"])
        if row.get("reasons"):
            print("    Reasons:", ", ".join(row["reasons"]))
        if row.get("selection"):
            print("    Selection:", row["selection"])
    print("\nOriginal files unchanged:", report["original_unchanged"])
    if report["recommendation"]:
        choice = report["recommendation"]
        print("Recommendation:", choice["candidate_id"], "|", choice["reason"])
    else:
        print("UNVERIFIED. No fix recommended.")
        print("Blockers:", ", ".join(report["blockers"]) or "see individual results")
        if not report["sandbox"]["available"]:
            print("Start local Docker with Linux containers and preload python:3.12-slim.")
            print("See docs/PHASE3.md. No project test ran on the host.")


async def demo(path):
    # Deliberately use the bundled project directory and demo wheels for repeatability.
    app = create_app(Config(path))
    start = monotonic()
    async with app.router.lifespan_context(app), httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1", trust_env=False
    ) as client:
        folder = {"folder": "07-remediation"}
        sid = (await client.post(API + "/folder", json=folder)).raise_for_status().json()["id"]
        initial = await wait_for_result(client, sid)
        first = round((monotonic() - start) * 1000)
        print("Original findings in", first, "ms | snapshot", initial["catalog"]["built_utc"])
        for f in initial["findings"]:
            print("  ", f["advisory_id"], f["package"], f["version"],
                  f["assessment"]["classification"], f["assessment"]["priority"])
        # This is an explicit scenario assumption, never a claimed observation.
        for q in (await client.get(f"{API}/{sid}/questions")).raise_for_status().json():
            if q["package"] == "idna":
                reply = await client.post(
                    f"{API}/{sid}/findings/{q['finding_id']}/context",
                    json={"answers": {"exposure": "staff", "input_control": "external"}},
                )
                answer = reply.raise_for_status().json()
                print("Scenario: staff process external content.",
                      answer["previous_priority"], "->", answer["priority"])
        plan = (await client.get(f"{API}/{sid}/plan")).raise_for_status().json()
        print("Plans to compare:", len(plan["candidates"]))
        response = await client.post(f"{API}/{sid}/verify/folder", json=folder)
        report = await wait_for_result(client, response.raise_for_status().json()["id"])
        elapsed = round((monotonic() - start) * 1000)
        report["demo_timing"] = {"first_scan_ms": first, "elapsed_ms": elapsed}
        describe(report)
        print("Elapsed:", elapsed, "ms. Includes only phases that actually ran.")
        return report


def complete_demo(report):
    """The demo has a stricter contract than an arbitrary user project."""
    expected = {"test_app.py::" + name: "passed" for name in (
        "test_ascii_domain", "test_whitespace", "test_international_domain",
        "test_local_certificate_data",
    )}
    winner = report["recommendation"]
    if not winner or not report["original_unchanged"] or len(report["candidates"]) != 3:
        return False
    rows = [report["baseline"], *report["candidates"]]
    if any(row.get("tests", {}).get("outcomes") != expected for row in rows):
        return False
    if len(report["baseline"]["rescan"]["findings"]) != 2:
        return False
    singles = [c for c in report["candidates"] if c["type"] == "single"]
    combined = [c for c in report["candidates"] if c["type"] == "combined"]
    return (len(singles) == 2 and len(combined) == 1
            and all(c["status"] == "verified" for c in report["candidates"])
            and all(len(c["comparison"]["remaining"]) == 1 for c in singles)
            and combined[0]["id"] == winner["candidate_id"]
            and not combined[0]["comparison"]["remaining"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="Write a new JSON report outside the sample.")
    parser.add_argument("--require-verified", action="store_true",
                        help="Require a real baseline, two singles and the selected combined fix.")
    args = parser.parse_args()
    if args.output and (args.output.exists() or args.output.resolve().is_relative_to(ROOT / "samples")):
        parser.error("Choose a new file outside samples.")
    with TemporaryDirectory(prefix="r5-demo-") as tmp:
        result = asyncio.run(demo(Path(tmp)))
    if args.output:
        with args.output.open("x", encoding="utf-8") as out:
            json.dump(result, out, indent=2)
    if args.require_verified and not complete_demo(result):
        raise SystemExit("The complete Docker demonstration was not verified.")


if __name__ == "__main__":
    main()
