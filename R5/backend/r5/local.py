"""One-shot local scan. Use a trusted path, including ZIP64 files too large for HTTP."""

import argparse
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic

from .engine import analyse
from .ingest import Bundle, InputError, read_archive, read_folder
from .service import Config
from .store import Store


def scan(path, store, db):
    def check():
        return None

    def progress(stage, percent, summary):
        print(f"{percent:3d}%  {stage}", file=sys.stderr)

    if path.is_dir():
        files = read_folder(path, check)
    elif path.suffix.casefold() == ".zip":
        files = read_archive(path, check)
    else:
        files = Bundle()
        if not files.select(path.name, path.stat().st_size):
            raise InputError("Expected a supported manifest, ZIP or project folder.")
        with path.open("rb") as f:
            files.add(path.name, f)
    return analyse(files, db, store, check, progress)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path)
    parser.add_argument(
        "--output", type=Path, help="New JSON file. Never overwrites an existing file."
    )
    args = parser.parse_args()
    path = args.project.resolve()
    if args.output and path.is_dir() and args.output.resolve().is_relative_to(path):
        parser.error("Choose an output outside the project directory.")
    start = monotonic()
    try:
        with TemporaryDirectory() as tmp:
            store = Store(tmp)
            try:
                result = scan(path, store, Config.env().catalog)
            finally:
                store.engine.dispose()
        out = json.dumps(result, indent=2)
        if args.output:
            with args.output.open("x", encoding="utf-8") as f:
                f.write(out)
        else:
            print(out)
    except (OSError, InputError) as exc:
        parser.error(str(exc))
    print(
        f"100%  {result['summary']['version_matches']} version matches in {monotonic() - start:.3f}s",
        file=sys.stderr,
    )


if __name__ == "__main__":
    main()
