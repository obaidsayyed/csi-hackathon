"""Patch the two Atlas sandbox files only. Run with the server stopped."""
from pathlib import Path
from hashlib import sha256
import os
import sys

ROOT = Path(__file__).resolve().parent
KNOWN = {'backend/r5/remediation/docker.py': 'bfa8e2f9a1a1f970376608cc457a7367e7783fcacdd4679355093e1e5e77cf39', 'backend/sandbox/worker.py': '135006e6d6270e498361d7a187155d765873cdcc44092c522403c57151b9efa9'}

def patch(name, text):
    if name.endswith("docker.py"):
        return text.replace(
            '"--tmpfs=/tmp:rw,nosuid,nodev,mode=1777,size=512m",',
            '"--tmpfs=/tmp:rw,noexec,nosuid,nodev,mode=1777,size=512m",\n'
            '        "--tmpfs=/r5-deps:rw,exec,nosuid,nodev,mode=1777,size=256m",')
    text = text.replace('str(base / "deps")', '"/r5-deps/site"')
    text = text.replace('def install(root, group, target, requirements):',
        'def install(root, group, target, requirements):\n'
        '    destination = Path("/r5-deps/site") if group == "wheels" else root / target')
    text = text.replace('"--target", str(root / target)', '"--target", str(destination)')
    return text.replace('str(root / "deps")','"/r5-deps/site"')

def replace(path, data):
    temp = path.with_name(path.name + ".atlas-new")
    with temp.open("xb") as stream:
        stream.write(data)
    os.replace(temp, path)

def main():
    undo = sys.argv[1:] == ["--undo"]
    changes = []
    for name, digest in KNOWN.items():
        path = ROOT / name
        if not path.is_file():
            raise SystemExit("Place FIX_ATLAS.py beside START_ATLAS.bat in the extracted Ultron-X folder.")
        backup = path.with_name(path.name + ".atlas-original")
        old = path.read_bytes()
        original = backup.read_bytes() if backup.exists() else old
        if sha256(original).hexdigest() != digest:
            raise SystemExit("Unexpected file version. Nothing changed: " + name)
        new = patch(name, original.decode("utf-8")).encode("utf-8")
        compile(new, name, "exec")
        if old not in (original, new):
            raise SystemExit("Local edits detected. Nothing changed: " + name)
        target = original if undo else new
        if old != target:
            changes.append((path, backup, original, old, target))
    done = []
    try:
        for path, backup, original, old, target in changes:
            if not backup.exists():
                with backup.open("xb") as out:
                    out.write(original)
            replace(path, target)
            done.append((path, old))
    except Exception:
        for path, old in reversed(done):
            replace(path, old)
        raise
    print("Original sandbox restored." if undo else "Atlas sandbox patch installed. Run ATLAS_DIAG.py again.")

if __name__ == "__main__":
    main()
