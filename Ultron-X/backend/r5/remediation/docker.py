"""Only this module can start application tests, and only via a local Docker daemon."""

import io
import json
import os
import re
import shutil
import subprocess
from threading import Thread
from time import monotonic
from uuid import uuid4
import zipfile

from ..ingest import InputError, MiB
from .plan import ROOT, wheel_bytes

IMAGE = "python:3.12-slim"
WORKER = ROOT / "sandbox" / "worker.py"
TIMEOUT = 165
CPU_LIMIT = 1
MEMORY_MB = 1024


def command_prefix():
    exe = shutil.which("docker")
    if not exe:
        return None
    default = "npipe:////./pipe/docker_engine" if os.name == "nt" else "unix:///var/run/docker.sock"
    host = os.environ.get("R5_DOCKER_HOST", default)
    if not (host.startswith("unix:///") or host.startswith("npipe:////./pipe/")):
        return None
    return [exe, "--host", host]


def docker_env():
    # Never honor a remote DOCKER_HOST or DOCKER_CONTEXT.
    return {k: v for k, v in os.environ.items() if not k.upper().startswith("DOCKER_")}


def probe():
    command = command_prefix()
    info = {"available": False, "image": IMAGE}
    if not command:
        return dict(info, reason="docker_unavailable")
    try:
        r = subprocess.run(
            [*command, "image", "inspect", "--format", "{{.Os}} {{.Id}}", IMAGE],
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            timeout=8, env=docker_env(), check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return dict(info, reason="docker_unavailable")
    if r.returncode:
        return dict(info, reason="local_image_or_daemon_unavailable")
    match = re.fullmatch(r"linux (sha256:[0-9a-f]{64})", r.stdout.decode("ascii", "replace").strip())
    if not match:
        return dict(info, reason="linux_image_required")
    return dict(info, available=True, image_id=match[1])


def payload(files, wheels):
    # Only controlled bytes are transported. No original folder or host socket is mounted.
    tooling = wheel_bytes(ROOT / "wheels" / "cp312", tools=True)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_STORED) as archive:
        for prefix, items in [("tools", tooling), ("wheels", wheels), ("project", files)]:
            for name, data in sorted(items.items()):
                archive.writestr(prefix + "/" + name, data)
    if buffer.tell() > 180 * MiB:
        raise InputError("Sandbox input exceeds the transfer limit.")
    return buffer.getvalue()


def command(prefix, name, image, pins):
    if not re.fullmatch("sha256:[0-9a-f]{64}", image):
        raise InputError("Invalid local sandbox image.")
    args = json.dumps([f"{key}=={v}" for key, v in sorted(pins.items())], separators=(",", ":"))
    if len(args) > 12000:
        raise InputError("Dependency list exceeds the sandbox command limit.")
    return [
        *prefix, "run", "--rm", "-i", "--name", name, "--pull=never", "--network=none",
        "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges:true",
        "--user=65534:65534", "--pids-limit=96", f"--cpus={CPU_LIMIT}", f"--memory={MEMORY_MB}m",
        f"--memory-swap={MEMORY_MB}m", "--tmpfs=/tmp:rw,noexec,nosuid,nodev,mode=1777,size=512m",
        "--tmpfs=/r5-deps:rw,exec,nosuid,nodev,mode=1777,size=256m",
        "--workdir=/tmp", "--log-driver=none", "--init",
        "--env", "R5_CONTAINER=1", "--env", "R5_PINS=" + args,
        "--entrypoint", "python", image, "-I", "-B", "-c", WORKER.read_text(encoding="utf-8"),
    ]


def remove(prefix, name):
    try:
        subprocess.run(
            [*prefix, "rm", "-f", name], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL, timeout=8, env=docker_env(), check=False,
        )
    except (OSError, subprocess.SubprocessError):
        pass


def execute(data, image_id, pins, check):
    prefix = command_prefix()
    if not prefix:
        return {"error": "docker_unavailable"}
    check()
    name = "r5-check-" + uuid4().hex
    args = command(prefix, name, image_id, pins)
    try:
        proc = subprocess.Popen(
            args, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, env=docker_env(), shell=False,
        )
    except OSError:
        return {"error": "container_start_failed"}
    # Reader and writer threads avoid blocking cancellation on a large Windows pipe.
    output = bytearray()

    def feed():
        try:
            with proc.stdin as stream:
                stream.write(data)
        except OSError:
            pass

    def receive():
        try:
            with proc.stdout as stream:
                output.extend(stream.read(MiB + 1))
        except OSError:
            pass

    threads = [Thread(target=fn, daemon=True) for fn in (feed, receive)]
    for thread in threads:
        thread.start()
    deadline = monotonic() + TIMEOUT
    try:
        while proc.poll() is None:
            check()
            if monotonic() >= deadline or len(output) > MiB:
                return {"error": "container_limit"}
            try:
                proc.wait(timeout=0.15)
            except subprocess.TimeoutExpired:
                pass
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait()
        if proc.returncode:
            remove(prefix, name)
        for thread in threads:
            thread.join(timeout=2)
    if proc.returncode or len(output) > MiB or any(t.is_alive() for t in threads):
        return {"error": "container_failed"}
    try:
        result = json.loads(output)
    except (ValueError, RecursionError):
        return {"error": "invalid_output"}
    return result if isinstance(result, dict) else {"error": "invalid_output"}
