"""Manage short-lived local analysis processes. No user-supplied commands or rules."""

import base64
import json
import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic

RULES = Path(__file__).resolve().parents[1] / "rules" / "inputs.json"
WORKER = Path(__file__).resolve().with_name("source.py")


def run(command, check, data=None, *, cwd=None, env=None, timeout=25):
    deadline = monotonic() + timeout
    with subprocess.Popen(
        command, cwd=cwd, env=env, stdin=subprocess.PIPE if data else subprocess.DEVNULL,
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
    ) as process:
        try:
            while True:
                check()
                if monotonic() >= deadline:
                    raise TimeoutError
                try:
                    output = process.communicate(data, timeout=0.2)[0]
                    break
                except subprocess.TimeoutExpired:
                    data = None
            if process.returncode or len(output) > 16 * 1024**2:
                raise ValueError("Incomplete local analysis")
            return json.loads(output)
        finally:
            if process.poll() is None:
                process.kill()
                process.communicate()


def input_rules():
    # Support exactly the simple call patterns in the packaged Semgrep file.
    rules = json.loads(RULES.read_bytes())["rules"]
    return {r["pattern"].removesuffix("(...)"): r["id"] for r in rules}


def analyse(requests, sources, check):
    if not requests:
        return {}, "not_needed"
    for item in requests:
        item["files"] = [
            (name, relative, base64.b64encode(sources[name]).decode("ascii"))
            for name, relative in item["files"]
        ]
    try:
        data = json.dumps({"scopes": requests, "rules": input_rules()}).encode("ascii")
        result = run([sys.executable, "-I", "-B", str(WORKER)], check, data)
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        return {}, "unavailable"
    return result, "completed"


def semgrep(sources, check):
    """Optional second opinion. Report only known rule IDs and positions."""
    binary = os.getenv("R5_SEMGREP")
    if not binary or not sources:
        return {"status": "disabled" if not binary else "not_needed"}
    try:
        exe = Path(binary)
        if not exe.is_absolute() or not exe.is_file() or exe.suffix.lower() in {".bat", ".cmd"}:
            return {"status": "unavailable"}
        allowed = set(input_rules().values())
        with TemporaryDirectory(prefix="r5-rules-") as tmp:
            root = Path(tmp)
            names = {}
            for index, (file, content) in enumerate(sorted(sources.items())):
                check()
                name = f"source_{index}.py"
                (root / name).write_bytes(content)
                names[name] = file
            env = {k: os.environ[k] for k in ("PATH", "SystemRoot", "WINDIR", "LANG")
                   if k in os.environ}
            env.update(HOME=tmp, USERPROFILE=tmp, TMPDIR=tmp, TEMP=tmp, TMP=tmp,
                       SEMGREP_SEND_METRICS="off", SEMGREP_ENABLE_VERSION_CHECK="0")
            command = [
                str(exe), "scan", "--oss-only", "--metrics=off", "--disable-version-check",
                "--no-git-ignore", "--no-rewrite-rule-ids", "--jobs=1", "--quiet",
                "--json", "--config", str(RULES), ".",
            ]
            result = run(command, check, cwd=root, env=env, timeout=30)
            matches = []
            for row in result["results"]:
                name, code = Path(row["path"]).name, row["check_id"]
                line = row["start"]["line"]
                if name in names and code in allowed and isinstance(line, int) and line > 0:
                    matches.append({"file": names[name], "line": line, "rule": code})
            return {
                "status": "partial" if result.get("errors") else "completed",
                "matches": matches[:100], "count": len(matches),
            }
    except (OSError, ValueError, KeyError, TypeError, AttributeError, subprocess.SubprocessError):
        return {"status": "unavailable"}
