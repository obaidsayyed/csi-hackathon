"""Resolve only the bundled demo's trusted wheels. Never execute an application."""

import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from r5 import catalog
from r5.remediation.plan import DEFAULT_WHEELS, wheel_bytes, Recheck, proposals
from r5.local import scan
from r5.store import Store


def resolve(folder, pins):
    run = subprocess.run(
        [sys.executable, "-I", "-m", "pip", "--isolated", "--disable-pip-version-check",
         "install", "--no-index", "--no-cache-dir", "--ignore-installed", "--dry-run",
         "--no-compile", "--only-binary=:all:", "--find-links", str(folder),
         "--quiet", "--report", "-", *[f"{k}=={v}" for k, v in sorted(pins.items())]],
        timeout=40, capture_output=True, check=True,
    )
    return {p["metadata"]["name"].lower(): p["metadata"]["version"]
            for p in json.loads(run.stdout)["install"]}


def main():
    check = lambda: None
    with TemporaryDirectory(prefix="r5-cache-") as tmp:
        root = Path(tmp)
        store = Store(root)
        try:
            report = scan(ROOT / "samples" / "07-remediation", store, catalog.DEFAULT_DB)
        finally:
            store.engine.dispose()
        recheck = Recheck(catalog.DEFAULT_DB, report)
        plan = proposals(report, DEFAULT_WHEELS, recheck, check)
        result = {"mode": "pip_dry_run_only", "tests_executed": False,
                  "snapshot": report["catalog"]["revision"], "environments": []}
        for file, data in wheel_bytes(DEFAULT_WHEELS).items():
            (root / file).write_bytes(data)
        for row in [{"id": "baseline", "changes": []}, *plan["candidates"]]:
            pins = {**plan["baseline_pins"], **{c["package"]: c["to"] for c in row["changes"]}}
            resolved = resolve(root, pins)
            if pins != resolved:
                raise ValueError("The demo wheel resolution differs from its exact pins.")
            scan_result = recheck.run(resolved, check)
            result["environments"].append({
                "id": row["id"], "resolved": resolved,
                "version_matches": sorted(scan_result["findings"]), "status": "unverified",
            })
        tools = root / "tools"
        tools.mkdir()
        for file, data in wheel_bytes(ROOT / "wheels" / "cp312", tools=True).items():
            (tools / file).write_bytes(data)
        # Resolve the Linux test runtime only on a Linux build system.
        if sys.platform == "linux":
            result["linux_test_tools"] = resolve(tools, {"pytest": "9.2.0"})
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
