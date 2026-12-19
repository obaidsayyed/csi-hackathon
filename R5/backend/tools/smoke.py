"""Run against a running local API. Submit all sample ZIPs via HTTP."""

import os
import time
from pathlib import Path

import httpx


def smoke():
    base = "http://127.0.0.1:" + os.getenv("R5_PORT", "8000")
    samples = Path(__file__).resolve().parents[1] / "samples" / "zips"
    with httpx.Client(base_url=base, trust_env=False, timeout=30) as client:
        assert client.get("/docs").status_code == 200
        print(
            "Snapshot",
            client.get("/api/v1/health")
            .raise_for_status()
            .json()["catalog"]["revision"][:12],
        )
        for f in sorted(samples.glob("*.zip")):
            with f.open("rb") as data:
                r = client.post(
                    "/api/v1/scans", files={"file": (f.name, data, "application/zip")}
                )
            sid = r.raise_for_status().json()["id"]
            path = "/api/v1/scans/" + sid
            deadline = time.monotonic() + 30
            while time.monotonic() < deadline:
                job = client.get(path).raise_for_status().json()
                if job["status"] not in ("running", "queued"):
                    break
                time.sleep(0.05)
            assert job["status"] == "completed", job
            result = client.get(path + "/result").raise_for_status().json()
            print(f.stem, job["duration_ms"], "ms", result["summary"])
            assert result["summary"]["packages"] > 0
            if f.name.startswith("02"):
                assert result["summary"]["transitive"] == 4
            if f.name.startswith("03"):
                assert result["summary"]["unresolved"] == 3
            if f.name.startswith("05"):
                assert result["summary"]["reachability"] == {
                    "reachable": 1, "unknown": 1, "no_path_found": 1
                }
                [q] = client.get(path + "/questions").raise_for_status().json()
                url = path + "/findings/" + q["finding_id"] + "/context"
                change = client.post(url, json={"answers": {"exposure": "public"}})
                reply = change.raise_for_status().json()
                print("  Context:", reply["previous_priority"], "->", reply["priority"])
                assert (reply["previous_priority"], reply["priority"]) == ("medium", "high")
                assert client.get(path + "/questions").json()[0]["priority"] == "high"
            if f.name.startswith("06"):
                assert result["summary"]["reachability"]["reachable"] == 0
            if f.name.startswith("07"):
                plan = client.get(path + "/plan").raise_for_status().json()
                print("  Phase 3 plans:", len(plan["candidates"]))
                assert plan["source_scope"] == "07-remediation"
                assert all(x["status"] == "unverified" for x in plan["candidates"])
            for p in result["packages"]:
                print(" ", p["name"], p["version"], p["relationship"], p["status"])
            print(" ", [v["advisory_id"] for v in result["findings"]])
            assert (
                client.get(path + "/events")
                .raise_for_status()
                .text.count("event: scan")
                >= 4
            )
            assert client.get(path + "/sbom").raise_for_status().json()["components"]
            client.delete(path).raise_for_status()
        print("OK")


if __name__ == "__main__":
    smoke()
