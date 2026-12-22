"""Real offline API demo with temporary history. Never execute sample source."""

import asyncio
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic

import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from r5.api import create_app
from r5.service import Config


async def submit(client, project):
    path = ROOT / "samples" / project
    files = {"requirements.txt": (path / "requirements.txt").read_bytes(),
             "app.py": (path / "app.py").read_bytes(),
             "formatting.py": (path / "formatting.py").read_bytes()}
    # Identical paths in both archives, so only the changed source affects the hash.
    import io
    import zipfile
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in files.items():
            archive.writestr(name, data)
    response = await client.post("/api/v1/scans", files={"file": ("demo.zip", buf.getvalue())})
    base = "/api/v1/scans/" + response.raise_for_status().json()["id"]
    deadline = monotonic() + 90
    while True:
        job = (await client.get(base)).raise_for_status().json()
        if job["status"] == "completed":
            break
        if job["status"] in {"failed", "cancelled"} or monotonic() > deadline:
            raise RuntimeError(job.get("error") or "Demo timed out")
        await asyncio.sleep(0.02)
    result = (await client.get(base + "/result")).raise_for_status().json()
    print(f"\n{project} ({job['duration_ms']} ms worker time)")
    for f in result["findings"]:
        a = f["assessment"]
        print(f"  {f['package']:10} {f['advisory_id']:18} {a['classification']:16} {a['priority']}")
    return base, result


async def demo(folder):
    app = create_app(Config(folder))
    async with app.router.lifespan_context(app), httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1", trust_env=False
    ) as client:
        base, first = await submit(client, "05-context")
        finding = next(row for row in first["findings"] if row["package"] == "idna")
        a = finding["assessment"]
        for step in a["call_path"]:
            print(f"  {step['file']}:{step['line']}  {step['symbol']}")
        print("  Input evidence:", a["input_origin"])
        if not a["questions"]:
            raise RuntimeError("Expected questions were unavailable. Check the analysis status and snapshot.")
        print("\nSame finding, different deployment answers")
        url = base + "/findings/" + finding["finding_id"] + "/context"
        for answers in ({"exposure": "public"}, {"exposure": "staff"}, {"input_control": "external"}):
            r = (await client.post(url, json={"answers": answers})).raise_for_status().json()
            print(f"  {answers}  {r['previous_priority']} -> {r['priority']}")
            print(" ", r["assessment"]["rationale"][-1]["text"])
        print("  Original advisory labels:", finding["severity_labels"])
        _, second = await submit(client, "06-source-change")
        print("\nComparing the two revisions")
        print("  Manifest identical:", first["manifest_fingerprint"] == second["manifest_fingerprint"])
        print("  Python changed:", first["source_fingerprint"] != second["source_fingerprint"])
        print("  Manifest cache hits:", second["input"]["cached_manifests"])
        print("  This is a static comparison. No fix was applied or verified.")


if __name__ == "__main__":
    with TemporaryDirectory() as folder:
        asyncio.run(demo(Path(folder)))
