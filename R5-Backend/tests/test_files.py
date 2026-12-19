import io
import json
import stat
import zipfile

import pytest

from r5.ingest import InputError, read_archive, restricted_folder
from r5.manifests import inventory, parse


def zipped(entries):
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", zipfile.ZIP_DEFLATED) as z:
        for key, value in entries:
            z.writestr(key, value)
    data.seek(0)
    return data


@pytest.mark.parametrize(
    "path", ["../bad", "x/../bad", "C:/bad", r"bad\file", "/absolute", "bad./x"]
)
def test_traversal(path):
    # ZipInfo converts backslashes to forward slashes on Windows. Restore the
    # original name after construction so the ZIP contains the exact test path.
    member = zipfile.ZipInfo(path)
    member.filename = path
    member.compress_type = zipfile.ZIP_DEFLATED
    archive = zipped([(member, "")])
    with zipfile.ZipFile(archive) as z:
        assert z.infolist()[0].orig_filename == path
    archive.seek(0)
    with pytest.raises(InputError, match="Invalid or unsafe file path"):
        read_archive(archive, lambda: None)


def test_compression_limit():
    with pytest.raises(InputError):
        read_archive(zipped([("requirements.txt", " " * 1500000)]), lambda: None)


def test_duplicate():
    with pytest.raises(InputError):
        read_archive(
            zipped([("requirements.txt", "a"), ("REQUIREMENTS.txt", "b")]), lambda: None
        )


def test_symlink():
    info = zipfile.ZipInfo("link")
    info.create_system = 3
    info.external_attr = (stat.S_IFLNK | 0o777) << 16
    with pytest.raises(InputError):
        read_archive(zipped([(info, "target")]), lambda: None)


def test_filter():
    b = read_archive(
        zipped(
            [
                ("dir/.venv/requirements.txt", "bad"),
                ("dir/a.py", "bad"),
                ("dir/requirements.txt", "thing==1"),
            ]
        ),
        lambda: None,
    )
    assert b.entries == 3 and b.files == {"dir/requirements.txt": b"thing==1"}


def test_scope(tmp_path):
    for folder in ("../out", "/root", "C:/out", "a/../out"):
        with pytest.raises(InputError):
            restricted_folder(tmp_path, folder)


def test_requirements():
    rows, warnings = parse(
        "requirements.txt",
        b"#comment\nA_b==1.2 \\\n --hash=sha256:000\nother>=2\nlast==3.*\n-r extras.txt\ns @ https://user:secret@example.invalid/s\n",
    )
    assert [r["name"] for r in rows] == ["a-b", "other", "last", "s"]
    assert [r["version"] for r in rows] == ["1.2", None, None, None]
    assert len(warnings) == 2 and "secret" not in str(rows)


def test_parse_invalid():
    with pytest.raises(InputError):
        parse("pyproject.toml", b"[invalid")
    rows, notes = parse("requirements.txt", b"==\nfoo==2")
    assert len(notes) == 1 and len(rows) == 1


def inv(files):
    return inventory(files, lambda f, r: (parse(f, r), False), lambda: None)


@pytest.mark.parametrize(
    "name,raw",
    [
        (
            "poetry.lock",
            b'[[package]]\nname="X"\nversion="1"\n[package.dependencies]\nY = "^2"\n[[package]]\nname="Y"\nversion="2"',
        ),
        (
            "uv.lock",
            b'[[package]]\nname="X"\nversion="1"\ndependencies=[{name="Y"}]\n[[package]]\nname="Y"\nversion="2"',
        ),
        (
            "pylock.toml",
            b'[[packages]]\nname="X"\nversion="1"\ndependencies=[{name="Y"}]\n[[packages]]\nname="Y"\nversion="2"',
        ),
    ],
)
def test_locks(name, raw):
    packages, edges, _, _ = inv(
        {"pyproject.toml": b'[project]\ndependencies=["x>=1"]', name: raw}
    )
    assert len(packages) == 2 and packages[1]["dependency_path"] == ["x", "y"]
    assert edges[0]["in_inventory"]


def test_inspect_cycle():
    raw = {
        "installed": [
            {
                "requested": True,
                "metadata": {"name": "x", "version": "1", "requires_dist": ["y"]},
            },
            {"metadata": {"name": "y", "version": "1", "requires_dist": ["x"]}},
        ]
    }
    packages, edges, _, _ = inv({"pip-inspect.json": json.dumps(raw).encode()})
    assert len(edges) == 2 and packages[1]["relationship"] == "transitive"


def test_missing_lock_and_conflicting_declarations():
    files = {
        "pyproject.toml": b'[project]\ndependencies=["x>1"]',
        "Pipfile.lock": b'{"default":{"x":{"version":"==1"}}}',
    }
    packages, *_ = inv(files)
    assert {p["version"] for p in packages} == {None, "1"}


def test_monorepo_separate():
    packages, *_ = inv(
        {"a/requirements.txt": b"foo==1", "b/requirements.txt": b"foo==2"}
    )
    assert [(p["scope"], p["version"]) for p in packages] == [("a", "1"), ("b", "2")]


def test_local_readonly(tmp_path):
    from r5.catalog import DEFAULT_DB
    from r5.local import scan
    from r5.store import Store

    sub = tmp_path / "project"
    sub.mkdir()
    target = sub / "requirements.txt"
    target.write_bytes(b"R5-placeholder==1")
    store = Store(tmp_path)
    try:
        assert scan(sub, store, DEFAULT_DB)["summary"]["packages"] == 1
        assert scan(target, store, DEFAULT_DB)["input"]["cached_manifests"] == 1
    finally:
        store.engine.dispose()
    assert list(sub.iterdir()) == [target]
    assert target.read_bytes() == b"R5-placeholder==1"


def test_declared_extras():
    packages, *_ = inv(
        {"pyproject.toml": b'[project.optional-dependencies]\nextras=["pkg==0.1"]'}
    )
    assert packages[0]["evidence"][0]["group"] == "extras"
