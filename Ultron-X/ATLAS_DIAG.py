"""Read-only Atlas v2 baseline diagnostic. Run beside START_ATLAS.bat."""
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / 'backend'
sys.path.insert(0, str(BACKEND))
for base in ('LOCALAPPDATA', 'ProgramFiles'):
    folder = Path(os.environ.get(base, '')) / ('Programs/DockerDesktop' if base == 'LOCALAPPDATA' else 'Docker/Docker') / 'resources/bin'
    if (folder / 'docker.exe').is_file():
        os.environ['PATH'] += os.pathsep + str(folder)

def diagnose():
    archive = ROOT / 'Atlas-Review-v2.zip'
    if not archive.is_file() or hashlib.sha256(archive.read_bytes()).hexdigest() != '252dc58e4b960cd21ca99376b1094425675511e261e2c34ac550e73af310b2fe':
        raise SystemExit('Place ATLAS_DIAG.py beside START_ATLAS.bat and the original Atlas-Review-v2.zip.')
    from r5.remediation import docker, plan, snapshot
    info = docker.probe()
    if not info.get('available'):
        raise SystemExit(str(info))
    folder = ROOT / 'atlas-wheels'
    wheels = plan.wheel_bytes(folder)
    expected = {n: h for h, n in (line.split('  ', 1) for line in (folder / 'SHA256SUMS').read_text().splitlines())}
    if {k:hashlib.sha256(v).hexdigest() for k,v in wheels.items()} != expected:
        raise SystemExit('Atlas wheel checksum mismatch. Use the original Atlas extraction.')
    files = snapshot.collect(archive, 'archive', lambda: None).relative_files('.')
    pins = {name.lower():version for name,version in re.findall(r'^([A-Za-z0-9_-]+)==([0-9.]+)$', files['requirements.txt'].decode(),re.M)}
    if len(pins) != 9:
        raise SystemExit('Unexpected Atlas manifest.')
    data = docker.payload(files, wheels)
    # Temporary copy only. Keep the same isolation, observer, tests and exit criteria.
    source = docker.WORKER.read_text(encoding='utf-8')
    old = 'stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,'
    if source.count(old) != 1:
        raise SystemExit('Unsupported worker revision.')
    source = source.replace(old,'stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,')
    source = source.replace('        if proc.returncode == 5:', '''        result["pytest_exit"] = proc.returncode
        result["pytest_log"] = proc.stdout[-6000:].decode("utf-8", "replace")
        if proc.returncode == 5:''')
    with tempfile.TemporaryDirectory() as tmp:
        docker.WORKER = Path(tmp) / 'diagnostic.py'
        docker.WORKER.write_text(source, encoding='utf-8')
        print('Atlas v2 baseline only. Starting the isolated local Docker worker...', flush=True)
        result = docker.execute(data, info['image_id'], pins, lambda: None)
    log = result.pop('pytest_log', '')
    print(json.dumps(result, indent=2, ensure_ascii=True))
    print('--- pytest output ---')
    print(''.join(c for c in str(log)[:6000] if c.isprintable() or c in '\n\t').encode('ascii','backslashreplace').decode())

if __name__ == '__main__':
    diagnose()
