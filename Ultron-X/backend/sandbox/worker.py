"""Trusted supervisor sent to a disposable Linux container. Never run on the host."""

import io
from importlib.metadata import distributions
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import tomllib
import zipfile

# pytest runs in a child process. Only per-node outcomes leave the container.
PYTEST_DRIVER = r'''
import sys, os, json
from pathlib import Path
base = Path.cwd().parent
sys.path.extend(["/r5-deps/site", str(base / "tools-installed")])
import pytest
sys.path[:0] = [str(Path.cwd()), str(Path.cwd() / "src")]

class Observer:
    def __init__(self):
        self.collected = []
        self.outcomes = {}
        self.invalid = False
    def pytest_collection_finish(self, session):
        self.collected = [item.nodeid for item in session.items]
        if len(set(self.collected)) != len(self.collected):
            self.invalid = True
    def pytest_collectreport(self, report):
        if report.failed or report.skipped:
            self.invalid = True
    def pytest_deselected(self, items):
        if items:
            self.invalid = True
    def pytest_runtest_logreport(self, report):
        key = report.nodeid
        if self.outcomes.get(key) == "failed":
            return
        if report.failed:
            self.outcomes[key] = "failed"
        elif report.skipped or hasattr(report, "wasxfail"):
            self.outcomes[key] = "skipped"
        elif report.when == "call" and report.passed:
            self.outcomes[key] = "passed"

watch = Observer()
code = int(pytest.main(["-q", "-p", "no:cacheprovider", "-o", "addopts=", "."], plugins=[watch]))
if watch.invalid or set(watch.collected) != set(watch.outcomes):
    sys.exit(3)
if not watch.collected:
    sys.exit(5)
if code not in (0, 1) or bool(code) != ("failed" in watch.outcomes.values()):
    sys.exit(3)
(base / "outcomes.json").write_text(json.dumps(watch.outcomes), encoding="utf-8")
sys.exit(code)
'''


def install(root, group, target, requirements):
    destination = Path("/r5-deps/site") if group == "wheels" else root / target
    result = subprocess.run(
        [sys.executable, "-I", "-B", "-m", "pip", "--isolated", "--disable-pip-version-check",
         "install", "--no-index", "--only-binary=:all:", "--no-cache-dir", "--no-compile",
         "--ignore-installed", "--find-links", str(root / group), "--target", str(destination),
         "--report", str(root / (target + ".json")), "--quiet", *requirements],
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
        timeout=45, cwd=root, check=False,
    )
    if result.returncode:
        if group == "tools":
            return "test_tools_unavailable"
        if b"ResolutionImpossible" in result.stderr or b"conflicting dependencies" in result.stderr:
            return "dependency_conflict"
        return "pip_resolution_failed"


def supports_python(project, version):
    # Use only the separately installed, trusted test tooling for this check.
    from packaging.specifiers import SpecifierSet, InvalidSpecifier

    for path in project.rglob("*"):
        name = path.name.lower()
        if not path.is_file() or not (name in {"pyproject.toml", "uv.lock"}
                                      or name.startswith("pylock") and name.endswith(".toml")):
            continue
        try:
            doc = tomllib.loads(path.read_text(encoding="utf-8-sig"))
            info = doc.get("project", {}) if name == "pyproject.toml" else doc
            spec = info.get("requires-python", "")
            if not isinstance(spec, str) or not SpecifierSet(spec).contains(version):
                return False
        except (InvalidSpecifier, ValueError, AttributeError):
            return False
    return True


def main():
    # A second check protects against accidental invocation of this file.
    if (os.environ.get("R5_CONTAINER") != "1" or not Path("/.dockerenv").is_file()
            or sys.platform != "linux" or sys.version_info[:2] != (3, 12) or os.getuid() == 0):
        return {"error": "invalid_runtime"}
    os.environ.update(HOME="/tmp", PYTEST_DISABLE_PLUGIN_AUTOLOAD="1",
                      PIP_CONFIG_FILE=os.devnull, PYTHONDONTWRITEBYTECODE="1")
    with tempfile.TemporaryDirectory(dir="/tmp") as tmp:
        root = Path(tmp)
        raw = sys.stdin.buffer.read(180 * 1024**2 + 1)
        if len(raw) > 180 * 1024**2:
            return {"error": "payload_too_large"}
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            for info in archive.infolist():
                name = info.filename
                if not name.startswith(("project/", "wheels/", "tools/")) or ".." in name.split("/"):
                    return {"error": "invalid_input"}
                path = root / name
                path.parent.mkdir(exist_ok=True, parents=True)
                path.write_bytes(archive.read(info))
        del raw
        for part in ["wheels", "tools", "project"]:
            (root / part).mkdir(exist_ok=True)
        pins = json.loads(os.environ.pop("R5_PINS"))
        if not pins or not all(re.fullmatch(r"[a-z0-9][a-z0-9._-]*==[a-zA-Z0-9.+!-]+", x) for x in pins):
            return {"error": "invalid_pins"}
        error = install(root, "tools", "tools-installed", ["pytest==9.2.0"])
        if error:
            return {"error": "test_tools_unavailable"}
        sys.path.insert(0, str(root / "tools-installed"))
        python_version = sys.version.split()[0]
        if not supports_python(root / "project", python_version):
            return {"error": "unsupported_python_requirement", "python_version": python_version}
        error = install(root, "wheels", "deps", pins)
        if error:
            return {"error": error}
        installed = json.loads((root / "deps.json").read_bytes())["install"]
        packages = {r["metadata"]["name"]: r["metadata"]["version"] for r in installed}
        # Check the actual isolated directory, not just the resolver's report.
        actual = [(d.metadata["Name"], d.version) for d in distributions(path=["/r5-deps/site"])]
        if len(actual) != len(installed) or dict(actual) != packages:
            return {"error": "installed_versions_mismatch"}
        result = {"installed": dict(actual), "python_version": python_version}
        proc = subprocess.run(
            [sys.executable, "-I", "-S", "-B", "-c", PYTEST_DRIVER],
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            timeout=60, cwd=root / "project", check=False,
        )
        if proc.returncode == 5:
            return {**result, "error": "no_tests"}
        output = root / "outcomes.json"
        if (proc.returncode not in (0, 1) or not output.is_file()
                or output.is_symlink() or output.stat().st_size > 512 * 1024):
            return {**result, "error": "incomplete_test_run"}
        current = [(d.metadata["Name"], d.version) for d in distributions(path=["/r5-deps/site"])]
        if sorted(current) != sorted(actual):
            return {"error": "environment_changed_during_tests"}
        result["tests"] = json.loads(output.read_bytes())
        result["exit_code"] = proc.returncode
        return result


if __name__ == "__main__":
    try:
        value = main()
    except subprocess.TimeoutExpired:
        value = {"error": "phase_timeout"}
    except Exception:
        value = {"error": "worker_error"}
    print(json.dumps(value, ensure_ascii=True))
