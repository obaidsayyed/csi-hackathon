"""Recreate the small, local test archives using only the standard library."""

import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1] / "samples"
(root / "zips").mkdir(exist_ok=True)
for sample in sorted(root.glob("0*-*")):
    with zipfile.ZipFile(
        root / "zips" / (sample.name + ".zip"), "w", zipfile.ZIP_DEFLATED
    ) as archive:
        for p in sorted(sample.iterdir()):
            if p.is_file():
                archive.write(p, sample.name + "/" + p.name)
