"""Measure cold, warm and source-edited static analysis on copies of samples 05 and 06."""

import argparse
import io
import json
from pathlib import Path
from statistics import median
import sys
from tempfile import TemporaryDirectory
from time import perf_counter
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from r5.catalog import DEFAULT_DB
from r5.engine import analyse
from r5.ingest import read_archive
from r5.store import Store


def archive(changed):
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as z:
        for scope in ("a", "b"):
            folder = "06-source-change" if changed and scope == "b" else "05-context"
            for f in ("app.py", "formatting.py", "requirements.txt"):
                z.writestr(scope + "/" + f, (ROOT / "samples" / folder / f).read_bytes())
    return output.getvalue()


def measure(store, raw, name):
    start = perf_counter()
    preview = None
    hits = 0
    def progress(stage, pct, details):
        nonlocal preview, hits
        if (details or {}).get("version_preview") and preview is None:
            preview = round((perf_counter() - start) * 1000, 2)
        if stage == "source_reuse":
            hits = details["cached_scopes"]
    bundle = read_archive(io.BytesIO(raw), lambda: None)
    result = analyse(bundle, DEFAULT_DB, store, lambda: None, progress)
    ms = round((perf_counter() - start) * 1000, 2)
    reachable = result["summary"]["reachability"]["reachable"]
    expected = {"cold": (0, 2), "repeat": (2, 2), "edit_one_scope": (1, 1)}
    if (hits, reachable) != expected[name] or preview is None:
        raise RuntimeError("Expected coverage or invalidation did not occur.")
    return {"case": name, "preview_ms": preview, "complete_ms": ms, "cached_scopes": hits, "reachable": reachable}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rounds", type=int, choices=range(1, 11), default=3)
    args = parser.parse_args()
    old, edit = archive(False), archive(True)
    results = []
    with TemporaryDirectory() as tmp:
        store = Store(tmp)
        try:
            for _ in range(args.rounds):
                store.clear()
                for name, raw in (("cold", old), ("repeat", old), ("edit_one_scope", edit)):
                    results.append(measure(store, raw, name))
        finally:
            store.engine.dispose()
    times = {case: median(r["complete_ms"] for r in results if r["case"] == case)
             for case in ("cold", "repeat", "edit_one_scope")}
    print(json.dumps({"scope": "Static analysis only. Two small project directories. No HTTP, Docker or AI.",
                      "median_ms": times, "runs": results}, indent=2))


if __name__ == "__main__":
    main()
