"""Select manifests and bounded Python text in memory. Never extract source trees or run setup scripts."""

from __future__ import annotations

import os
import stat
import zipfile
from dataclasses import dataclass, field
from hashlib import sha256
from pathlib import Path, PurePosixPath

MiB = 1024**2
MAX_MEMBERS = 100_000
MAX_DECLARED = 5 * 1024**3
MAX_FILE = 8 * MiB
MAX_MANIFESTS = 256
MAX_TOTAL = 32 * MiB
MAX_SOURCE = 256 * 1024
MAX_SOURCES = 1500
MAX_SOURCE_BYTES = 8 * MiB
IGNORED = {
    ".git",
    ".hg",
    ".svn",
    ".venv",
    "venv",
    "__pycache__",
    ".tox",
    ".nox",
    "node_modules",
    "site-packages",
    ".mypy_cache",
    ".pytest_cache",
    ".ruff_cache",
}
NAMES = {
    "pyproject.toml",
    "uv.lock",
    "poetry.lock",
    "pipfile.lock",
    "pip-inspect.json",
    "pylock.toml",
    "requirements.in",
    "requirements.txt",
}


class InputError(ValueError):
    pass


def supported(rel):
    path = PurePosixPath(rel.lower())
    name = path.name
    if name in NAMES or (name.startswith("pylock.") and name.endswith(".toml")):
        return True
    return (
        name.startswith(("requirements", "constraints"))
        or "requirements" in path.parts[:-1]
    ) and path.suffix in (".in", ".txt")


def checked_path(name):
    if (
        not name
        or len(name) > 1024
        or "\\" in name
        or ":" in name
        or any(ord(c) < 32 for c in name)
        or name.startswith("/")
        or any(p in ("", ".", "..") or p.endswith((".", " ")) for p in name.split("/"))
    ):
        raise InputError("Invalid or unsafe file path.")
    return name


def restricted_folder(root, folder):
    if not root:
        raise InputError(
            "Local folder imports are disabled. Configure R5_PROJECT_ROOT."
        )
    base = Path(root).resolve(strict=True)
    if folder != ".":
        checked_path(folder)
    path = base
    for part in PurePosixPath(folder).parts:
        path = path / part
        if path.is_symlink() or (hasattr(path, "is_junction") and path.is_junction()):
            raise InputError("Linked project folders are not allowed.")
    if not path.is_dir() or not path.resolve().is_relative_to(base):
        raise InputError("Folder must be inside R5_PROJECT_ROOT.")
    return path


@dataclass
class Bundle:
    files: dict[str, bytes] = field(default_factory=dict)
    entries: int = 0
    bytes_used: int = 0
    excluded: int = 0
    names: set = field(default_factory=set)

    sources: dict[str, bytes] = field(default_factory=dict)
    source_bytes: int = 0
    omitted: int = 0
    omissions: list = field(default_factory=list)

    def omit(self, name, reason):
        self.excluded += 1
        self.omitted += 1
        if len(self.omissions) < 20:
            self.omissions.append({"file": name, "code": reason})

    def select(self, name, size, *, python=False):
        self.entries += 1
        if self.entries > MAX_MEMBERS:
            raise InputError("Too many project files.")
        name = checked_path(name)
        key = name.casefold()
        if key in self.names:
            raise InputError("Duplicate file path in project.")
        self.names.add(key)
        if IGNORED.intersection(PurePosixPath(key).parts[:-1]):
            self.excluded += 1
            return False
        if python and key.endswith(".py"):
            if (
                size > MAX_SOURCE
                or self.source_bytes + size > MAX_SOURCE_BYTES
                or len(self.sources) >= MAX_SOURCES
            ):
                self.omit(name, "source_limit")
                return False
            return True
        if not supported(name):
            self.excluded += 1
            return False
        if (
            size > MAX_FILE
            or self.bytes_used + size > MAX_TOTAL
            or len(self.files) >= MAX_MANIFESTS
        ):
            raise InputError("Manifest size or count limit exceeded.")
        return True

    def add(self, name, stream):
        if name.casefold().endswith(".py"):
            data = stream.read(MAX_SOURCE + 1)
            if len(data) > MAX_SOURCE or self.source_bytes + len(data) > MAX_SOURCE_BYTES:
                self.omit(name, "source_limit")
                return
            self.sources[name] = data
            self.source_bytes += len(data)
            return
        data = stream.read(MAX_FILE + 1)
        if len(data) > MAX_FILE or self.bytes_used + len(data) > MAX_TOTAL:
            raise InputError("Manifest data limit exceeded.")
        self.files[name] = data
        self.bytes_used += len(data)

    def fingerprint(self, *, source=False):
        sign = sha256()
        for k, v in sorted((self.sources if source else self.files).items()):
            sign.update(k.encode() + b"\x00" + sha256(v).digest())
        return sign.hexdigest()


def read_archive(path, check):
    bundle = Bundle()
    try:
        with zipfile.ZipFile(path) as archive:
            if (
                len(archive.filelist) > MAX_MEMBERS
                or sum(i.file_size for i in archive.filelist) > MAX_DECLARED
            ):
                raise InputError("ZIP exceeds expanded size or entry limits.")
            for info in archive.filelist:
                check()
                checked_path(info.orig_filename.removesuffix("/"))
                kind = stat.S_IFMT(info.external_attr >> 16)
                if kind not in (0, stat.S_IFDIR, stat.S_IFREG) or info.flag_bits & 1:
                    raise InputError(
                        "Links, special entries or encrypted ZIPs are unsupported."
                    )
                if info.is_dir() or not bundle.select(
                    info.filename, info.file_size, python=True
                ):
                    continue
                if (
                    info.filename.casefold().endswith(".py")
                    and info.file_size > 64 * 1024
                    and info.file_size > 200 * max(1, info.compress_size)
                ):
                    bundle.omit(info.filename, "source_compression_ratio")
                    continue
                if info.file_size > MiB and info.file_size > 200 * max(
                    1, info.compress_size
                ):
                    raise InputError("Suspicious manifest compression ratio.")
                with archive.open(info) as stream:
                    bundle.add(info.filename, stream)
    except (
        OSError,
        zipfile.BadZipFile,
        NotImplementedError,
        EOFError,
        UnicodeError,
    ) as exc:
        raise InputError("Unreadable ZIP or invalid selected file checksum.") from exc
    return bundle


def read_folder(path, check):
    bundle = Bundle()

    def onerror(_):
        raise InputError("Cannot access part of the project folder.")

    for directory, dirs, files in os.walk(
        path, topdown=True, followlinks=False, onerror=onerror
    ):
        check()
        here = Path(directory)

        def linked(p):
            return p.is_symlink() or (hasattr(p, "is_junction") and p.is_junction())

        dirs[:] = sorted(
            x for x in dirs if x.casefold() not in IGNORED and not linked(here / x)
        )
        for f in sorted(files):
            check()
            file = here / f
            if linked(file) or not file.is_file():
                continue
            rel = file.relative_to(path).as_posix()
            if bundle.select(rel, file.stat().st_size, python=True):
                if not file.resolve().is_relative_to(path.resolve()):
                    raise InputError("File is outside the selected folder.")
                with open(file, "rb") as source:
                    bundle.add(rel, source)
    return bundle
