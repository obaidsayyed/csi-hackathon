"""Check the Windows wheel set before installation, without any dependencies."""

import platform
import sys
from hashlib import file_digest
from pathlib import Path

root = Path(__file__).resolve().parents[1]
if (
    sys.platform != "win32"
    or sys.version_info[:2] != (3, 12)
    or platform.machine().lower() not in ("amd64", "x86_64")
    or sys.maxsize <= 2**32
):
    sys.exit("The bundled wheels require CPython 3.12 x64 on Windows. See README.md.")
for line in (root / "wheels" / "SHA256SUMS").read_text().splitlines():
    digest, name = line.split("  ", 1)
    with (root / "wheels" / name).open("rb") as wheel:
        if file_digest(wheel, "sha256").hexdigest() != digest:
            sys.exit("Wheel checksum mismatch: " + name)
print("Windows wheels checked.")
