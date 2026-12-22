"""Resettable local demo through real FastAPI handlers. No example reports are read."""

import argparse
import asyncio
from datetime import datetime
import io
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from time import monotonic
import zipfile

import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from r5.api import create_app
from r5.service import Config
from tools.demo_phase3 import complete_demo, describe, wait_for_result

API = "/api/v1/scans"


def elapsed(start):
    return round(1000 * (monotonic() - start))


async def submit(client, folder):
    job = (await client.post(API + "/folder", json={"folder": folder})).raise_for_status().json()
    result = await wait_for_result(client, job["id"])
    return API + "/" + job["id"], result


async def ask(client, url, body):
    response = await client.post(url + "/explain", json=body)
    data = response.raise_for_status().json()
    print("\nExplanation from", data["engine"], data["model"] if data.get("model") else data.get("reason"))
    print(data["text"])
    return data


async def export(client, url, output, name, vid=None):
    params = {"verification_id": vid} if vid else {}
    response = await client.get(url + "/reports/bundle", params=params)
    response.raise_for_status()
    with zipfile.ZipFile(io.BytesIO(response.content)) as z:
        if z.testzip() is not None:
            raise ValueError("Damaged report archive")
        payloads = {k: z.read(k) for k in ("summary.pdf", "review.json", "findings.sarif",
                                          "inventory.cdx.json", "triage.vex.json")}
    path = output / name
    path.mkdir()
    for filename, value in payloads.items():
        (path / filename).write_bytes(value)
    print("Five reports written to", path)


def regression_evidence(result):
    winner = result.get("recommendation")
    if not winner or not result["original_unchanged"] or result["baseline"]["tests"]["passed"] != 4:
        return False
    if set(winner["changes"]) != {"certifi"} or len(winner["remaining"]) != 1:
        return False
    rejected = [c for c in result["candidates"] if c["status"] == "rejected"
                and "test_app.py::test_existing_directory_key" in c["comparison"]["new_failures"]]
    return len(rejected) == 2 and any(c["type"] == "combined" for c in rejected)


async def demo(client, output, *, regression=False, interactive=False, deterministic=False, preload=False):
    setup_start = monotonic()
    setup = None
    if preload:
        print("Preloading local Qwen before the timed demo...", flush=True)
        setup = (await client.post("/api/v1/assistant/preload", json={})).raise_for_status().json()
        setup["elapsed_ms"] = elapsed(setup_start)
        print("Preload", setup, flush=True)
    start = monotonic()
    print("\n1. Check the three reachability outcomes")
    first_url, original = await submit(client, "05-context")
    first_ms = elapsed(start)
    print("Initial completed scan in", first_ms, "ms")
    print("Local snapshot", original["catalog"]["built_utc"])
    for f in original["findings"]:
        print(" ", f["advisory_id"], f["package"], f["assessment"]["classification"])
    if original["summary"]["reachability"] != {"reachable": 1, "no_path_found": 1, "unknown": 1}:
        raise RuntimeError("The sample did not reproduce the three expected classifications.")
    await export(client, first_url, output, "coverage")
    print("\n2. Clarify the deployment and request verification")
    project = "08-regression" if regression else "07-remediation"
    url, scan = await submit(client, project)
    questions = (await client.get(url + "/questions")).raise_for_status().json()
    q = next((q for q in questions if q["package"] == "idna"), None)
    if q is None:
        raise RuntimeError("The idna evidence is unavailable. Check source analysis.")
    answers = {"exposure": "staff", "input_control": "external"}
    if interactive:
        for key, prompt in q["questions"].items():
            options = prompt["choices"]
            while True:
                answer = input(f"{prompt['prompt']} ({', '.join(options)}) [{answers.get(key,'unknown')}] ").strip()
                if not answer or answer in options:
                    answers[key] = answer or answers.get(key, "unknown")
                    break
    print("Reported scenario", answers)
    fid = q["finding_id"]
    response = await client.post(url + "/findings/" + fid + "/context", json={"answers": answers})
    changed = response.raise_for_status().json()
    print("idna priority", changed["previous_priority"], "->", changed["priority"])
    print(changed["assessment"]["rationale"][-1]["text"])
    plan = (await client.get(url + "/plan")).raise_for_status().json()
    print("Candidates generated", len(plan["candidates"]))
    verification_started = monotonic()
    job = await client.post(url + "/verify/folder", json={"folder": project})
    vid = job.raise_for_status().json()["id"]
    # The immutable answer and the independent sandbox comparison can run concurrently.
    question = {"finding_id": fid, "question": "Why is this the priority given who supplies the input?",
                "focus": "priority", "mode": "deterministic" if deterministic else "auto"}
    async def timed_verification():
        res = await wait_for_result(client, vid)
        return res, elapsed(verification_started)
    (verification, verification_ms), explanation = await asyncio.gather(
        timed_verification(), ask(client, url, question))
    describe(verification)
    print("\n3. Export the original findings with the recorded comparison")
    follow_up = {"finding_id": fid, "verification_id": vid, "mode": question["mode"],
                 "question": "Which plan qualified and why did the other options lose?", "focus": "verification"}
    comparison, _ = await asyncio.gather(ask(client, url, follow_up), export(client, url, output, project, vid))
    (output / "comparison-explanation.json").write_text(json.dumps(comparison, indent=2), encoding="utf-8")
    (output / "explanation.json").write_text(json.dumps(explanation, indent=2), encoding="utf-8")
    demo_ms = elapsed(start)
    verified = regression_evidence(verification) if regression else complete_demo(verification)
    used_model = explanation["engine"] == comparison["engine"] == "ollama"
    timed = not interactive and used_model and verified
    metrics = {
        "preload": setup, "including_preload_ms": elapsed(setup_start),
        "sample": project, "interactive": interactive, "first_completed_scan_ms": first_ms,
        "verification_ms": verification_ms, "demo_ms": demo_ms, "engine": explanation["engine"],
        "comparison_engine": comparison["engine"], "comparison_fallback_reason": comparison["reason"],
        "fallback_reason": explanation["reason"], "verification_decision": verification["summary"]["decision"],
        "tested_candidates": verification["summary"]["tested"], "sample_acceptance": verified,
        "original_unchanged": verification["original_unchanged"],
        "targets": {"first_ms": 5000, "demo_ms": 40000},
        "full_timing_targets_met": (first_ms <= 5000 and demo_ms <= 40000) if timed else None,
        "scope": "First submission through two report sets and both explanations. Excludes process startup and follow-up chat.",
    }
    (output / "timing.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print("\nElapsed", demo_ms, "ms. First completed scan", first_ms, "ms.")
    print("Docker sample acceptance", verified, "| Ollama used", used_model)
    if not timed:
        print("Full automated timing target remains unverified.")
    else:
        print("Both timing targets met", metrics["full_timing_targets_met"])
    print("Saved run", output)
    if interactive:
        print("\nAsk about idna, certifi, a call path or the tests. Press Enter to exit.")
        while question_text := input("Question > ").strip():
            body = {"question": question_text, "verification_id": vid, "mode": question["mode"]}
            if not any(word in question_text.lower() for word in ("certifi", "idna", "cve-", "ghsa-")):
                body["finding_id"] = fid
            try:
                await ask(client, url, body)
            except httpx.HTTPStatusError as exc:
                print("Question could not be matched.", exc.response.json()["detail"])
    return metrics


async def launch(args, output):
    with TemporaryDirectory(prefix="r5-phase4-") as temp:
        app = create_app(Config(Path(temp)))
        async with app.router.lifespan_context(app), httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1", trust_env=False
        ) as client:
            return await demo(client, output, regression=args.regression, interactive=args.interactive,
                              deterministic=args.deterministic, preload=args.preload)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preload", action="store_true", help="Measure loading before starting the demo clock")
    parser.add_argument("--regression", action="store_true", help="Try the legacy directory example")
    parser.add_argument("--interactive", action="store_true", help="Choose answers and ask follow-up questions")
    parser.add_argument("--deterministic", action="store_true", help="Skip all calls to Ollama")
    parser.add_argument("--require-verified", action="store_true", help="Fail unless the Docker example is confirmed")
    parser.add_argument("--require-ollama", action="store_true", help="Fail on fallback")
    parser.add_argument("--check-timing", action="store_true", help="Require real Docker, Ollama and both timings")
    parser.add_argument("--output", type=Path, help="New output directory outside samples")
    args = parser.parse_args()
    if (args.deterministic and (args.require_ollama or args.check_timing or args.preload)
            or args.interactive and args.check_timing):
        parser.error("Use automatic inference and scripted answers for strict timing.")
    output = (args.output or ROOT / "demo-runs" / datetime.now().strftime("%Y%m%d-%H%M%S-%f")).resolve()
    if output.exists() or output.is_relative_to((ROOT / "samples").resolve()):
        parser.error("Use a new output folder outside the sample projects.")
    output.mkdir(parents=True)
    stats = asyncio.run(launch(args, output))
    if args.require_verified and not stats["sample_acceptance"]:
        raise SystemExit("Docker acceptance was not confirmed. Review the comparison.")
    if args.require_ollama and (stats["engine"] != "ollama" or stats["comparison_engine"] != "ollama"):
        raise SystemExit("Ollama did not supply a valid explanation.")
    if args.check_timing and not stats["full_timing_targets_met"]:
        raise SystemExit("Full timing requirements were not demonstrated.")


if __name__ == "__main__":
    main()
