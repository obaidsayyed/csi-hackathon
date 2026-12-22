"""Isolated UI contract tests only. This file is never loaded by the launcher."""
from pathlib import Path
import sys
import io
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from r5.remediation import docker

def controlled(data, image, pins, check):
    check()
    with zipfile.ZipFile(io.BytesIO(data)) as payload:
        regression = b"test_existing_directory_key" in payload.read("project/test_app.py")
    fails = regression and pins["idna"] == "3.22"
    outcomes = {"test_fixture.py::base": "passed",
                "test_fixture.py::compatibility": "failed" if fails else "passed"}
    return {"installed": pins, "tests": outcomes, "exit_code": int(fails)}

if __name__ == "__main__":
    print("TEST FIXTURES ONLY. Synthetic Docker transcripts. Never use for acceptance.", flush=True)
    docker.probe = lambda: {"available": True, "image": "test double", "image_id": "fixture"}
    docker.execute = controlled
    import browser_server  # Runs with temporary storage, on port 4199 only.
