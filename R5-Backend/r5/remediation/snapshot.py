"""Reacquire a project without ever extracting an uploaded tree on the host."""

import os
import stat
import zipfile
from dataclasses import dataclass, field
from hashlib import sha256
from pathlib import Path, PurePosixPath

from ..ingest import (
    Bundle, IGNORED, MAX_DECLARED, MAX_MEMBERS, MiB, InputError, checked_path,
)

MAX_TREE = 32 * MiB
MAX_PROJECT_FILES = 4096


def digest(files):
    h = sha256()
    for name, content in sorted(files.items()):
        h.update(name.encode() + b"\0" + sha256(content).digest())
    return h.hexdigest()


def linked(path):
    return path.is_symlink() or (hasattr(path, "is_junction") and path.is_junction())


@dataclass
class Project:
    files: dict = field(default_factory=dict)
    bundle: Bundle = field(default_factory=Bundle)
    total: int = 0

    def add(self, name, size, opener):
        checked_path(name)
        parts = PurePosixPath(name.casefold()).parts
        if set(parts[:-1]) & IGNORED:
            return
        if (parts[-1] == ".env" or parts[-1].startswith(".env.")
                or parts[-1] in {"id_rsa", "id_ed25519", ".netrc", ".pypirc"}
                or parts[-1].endswith((".key", ".pfx", ".p12"))):
            raise InputError("Remove local secrets from the submitted copy before verification.")
        if (size > 8 * MiB or self.total + size > MAX_TREE
                or len(self.files) >= MAX_PROJECT_FILES):
            raise InputError("Verification copy exceeds the size or file count limit.")
        selected = self.bundle.select(name, size, python=True)
        with opener() as stream:
            raw = stream.read(size + 1)
        if len(raw) != size:
            raise InputError("Project changed during collection. Rescan the project.")
        self.files[name] = raw
        self.total += size
        if selected:
            if name.casefold().endswith(".py"):
                self.bundle.sources[name] = raw
                self.bundle.source_bytes += size
            else:
                self.bundle.files[name] = raw
                self.bundle.bytes_used += size

    def validate(self, scan):
        if self.bundle.omitted or scan["input"].get("omitted_sources"):
            raise InputError("Source selection was incomplete. Scan a smaller project.")
        source = self.bundle.fingerprint(source=True) if self.bundle.sources else None
        if (self.bundle.fingerprint() != scan["manifest_fingerprint"]
                or source != scan.get("source_fingerprint")):
            raise InputError("Source or dependency inputs changed. Rescan the same folder or ZIP.")

    def relative_files(self, scope):
        root = PurePosixPath(scope)
        if any(not PurePosixPath(n).is_relative_to(root) for n in self.files):
            raise InputError("Submit only one self-contained application root.")
        return {PurePosixPath(n).relative_to(root).as_posix(): b for n, b in self.files.items()}


def collect(path, kind, check):
    project = Project()
    try:
        if kind == "archive":
            with zipfile.ZipFile(path) as archive:
                entries = archive.infolist()
                if len(entries) > MAX_MEMBERS or sum(i.file_size for i in entries) > MAX_DECLARED:
                    raise InputError("Verification ZIP exceeds input limits.")
                for item in entries:
                    check()
                    checked_path(item.orig_filename.removesuffix("/"))
                    mode = stat.S_IFMT(item.external_attr >> 16)
                    if mode not in (0, stat.S_IFDIR, stat.S_IFREG) or item.flag_bits & 1:
                        raise InputError("Links, special entries and encrypted ZIPs are unsupported.")
                    if item.is_dir():
                        continue
                    if item.file_size > 65536 and item.file_size > 200 * max(1, item.compress_size):
                        raise InputError("Verification ZIP contains a highly compressed entry.")
                    project.add(item.filename, item.file_size, lambda: archive.open(item))
        elif kind == "folder":
            if linked(path) or not path.is_dir():
                raise InputError("Use an ordinary project folder.")
            root = path.resolve(strict=True)

            def fail(_):
                raise InputError("Cannot read the full verification project.")

            for here, folders, files in os.walk(root, onerror=fail, followlinks=False):
                check()
                base = Path(here)
                folders[:] = sorted(d for d in folders if d.casefold() not in IGNORED)
                if any(linked(base / d) for d in folders):
                    raise InputError("Linked folders cannot be used for verification.")
                for name in sorted(files):
                    check()
                    file = base / name
                    if linked(file) or not file.is_file() or not file.resolve().is_relative_to(root):
                        raise InputError("Linked or special files cannot be used for verification.")
                    project.add(file.relative_to(root).as_posix(), file.stat().st_size,
                                lambda: file.open("rb"))
        else:
            raise InputError("Verification requires a project folder or ZIP with tests.")
    except (zipfile.BadZipFile, EOFError, OSError, NotImplementedError) as exc:
        raise InputError("Could not read verification input.") from exc
    return project
