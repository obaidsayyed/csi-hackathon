"""Measure bounded selection and lookup on a local synthetic ZIP."""

import argparse
import sys
import zipfile
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
from time import perf_counter

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from r5.local import scan
from r5.service import Config
from r5.store import Store


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--entries", type=int, default=10000)
    args = parser.parse_args()
    if not 1 <= args.entries <= 100000:
        parser.error("Choose 1 through 100000 entries.")
    with TemporaryDirectory() as tmp:
        path = Path(tmp) / "synthetic.zip"
        with zipfile.ZipFile(path, "w", allowZip64=True) as z:
            z.writestr("requirements.txt", "requests==2.31.0")
            for i in range(args.entries - 1):
                z.writestr(f"src/part{i}.py", "# synthetic test file")
        store = Store(tmp)
        times = []
        try:
            for i in range(3):
                start = perf_counter()
                report = scan(path, store, Config.env().catalog)
                times.append(round((perf_counter() - start) * 1000, 1))
                assert report["input"]["files_seen"] == args.entries
                assert report["input"]["cached_manifests"] == int(i > 0)
        finally:
            store.engine.dispose()
        print(f"Selected {report['input']['python_files']} Python files, "
              f"omitted {report['input']['omitted_sources']}, worker={report['analysis']['worker']}")
        print(
            f"{args.entries} entries, one manifest, {path.stat().st_size} ZIP bytes. "
            f"Three runs (ms) {times}, median {median(times)} ms"
        )


if __name__ == "__main__":
    main()
