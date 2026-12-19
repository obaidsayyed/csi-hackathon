import asyncio
import socket
import time
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Event

import httpx
import pytest

from r5.api import create_app
from r5.service import Config
from r5.store import Store

SAMPLES = Path(__file__).resolve().parents[1] / "samples"
API = "/api/v1/scans"


@pytest.fixture()
def anyio_backend():
    return "asyncio"


@asynccontextmanager
async def session(config):
    app = create_app(config)
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1"
        ) as client:
            yield client


@pytest.fixture()
async def client(tmp_path):
    async with session(Config(tmp_path)) as c:
        yield c


async def wait(c, sid):
    stop = time.monotonic() + 15
    while time.monotonic() < stop:
        data = (await c.get(API + "/" + sid)).raise_for_status().json()
        if data["status"] in ("completed", "failed", "cancelled"):
            return data
        await asyncio.sleep(0.01)
    pytest.fail("Scan timed out")


async def send(c, filename, content):
    response = await c.post(API, files={"file": (filename, content)})
    assert response.status_code == 202
    return response.json()["id"]


@pytest.mark.anyio
async def test_network_free_scan_and_cache(client, monkeypatch):
    def offline(*args):
        raise AssertionError("Network access attempted")

    monkeypatch.setattr(socket.socket, "connect", offline)
    assert (await client.get("/api/v1/health")).json()["catalog"]["records"] > 0
    for hit in [0, 1]:
        sid = await send(client, "requirements.txt", b"requests==2.31.0")
        path = API + "/" + sid
        assert (await wait(client, sid))["status"] == "completed"
        result = (await client.get(path + "/result")).json()
        assert result["input"]["cached_manifests"] == hit
        assert result["packages"][0]["status"] == "matched"
        assert result["packages"][0]["evidence"][0]["line"] == 1
        assert "CVE-2024-35195" in {x["advisory_id"] for x in result["findings"]}
        assert all(x["reachability"] == "not_assessed" for x in result["findings"])
        assert (await client.get(path + "/sbom")).json()["components"][0][
            "purl"
        ] == "pkg:pypi/requests@2.31.0"
        events = (await client.get(path + "/events")).text
        assert "completed" in events and "matching" in events
        assert (await client.get(path + "/events?after=999999")).text == ""
        assert (await client.delete(path)).status_code == 200
        assert (await client.get(path)).status_code == 404
    assert (await client.delete("/api/v1/cache")).json()["removed"] == 1


@pytest.mark.anyio
async def test_browser_controls(client):
    html = (await client.get("/docs")).text
    assert "/assets/swagger-ui-bundle.js" in html and "https://" not in html
    assert (await client.get("/assets/swagger-ui-bundle.js")).status_code == 200
    assert (await client.get("/openapi.json")).status_code == 200
    assert (
        await client.get(API, headers={"Origin": "https://external.invalid"})
    ).status_code == 403
    assert (
        await client.get(API, headers={"Host": "external.invalid"})
    ).status_code == 400


@pytest.mark.anyio
async def test_upload_and_folder(client, tmp_path):
    content = (SAMPLES / "zips" / "02-transitive.zip").read_bytes()
    r1 = await send(client, "this.zip", content)
    r2 = (await client.post(API + "/folder", json={"folder": "02-transitive"})).json()[
        "id"
    ]
    for sid in [r1, r2]:
        assert (await wait(client, sid))["summary"]["transitive"] == 4
        data = (await client.get(f"{API}/{sid}/result")).json()
        u = next(p for p in data["packages"] if p["name"] == "urllib3")
        assert u["dependency_path"] == ["requests", "urllib3"]
        assert len(data["edges"]) == 4
    assert len((await client.get(API)).json()) == 2
    assert not list((tmp_path / "pending").glob("*"))


@pytest.mark.anyio
async def test_failures(client, tmp_path):
    assert (
        await client.post(API + "/folder", json={"folder": ".."})
    ).status_code == 422
    assert (await client.post(API, files={"file": ("x.py", b"a")})).status_code == 415
    assert (await client.post(API, files={"file": ("x.zip", b"")})).status_code == 422
    for file, body in [("x.zip", b"bad"), ("uv.lock", b"nonsense")]:
        sid = await send(client, file, body)
        assert (await wait(client, sid))["status"] == "failed"
        assert (await client.get(f"{API}/{sid}/result")).status_code == 409
    assert not list((tmp_path / "pending").glob("*"))


@pytest.mark.anyio
async def test_cancel_and_queue(tmp_path, monkeypatch):
    import r5.service as service

    gate = Event()
    original = service.analyse

    def delayed(*args):
        gate.wait(5)
        return original(*args)

    monkeypatch.setattr(service, "analyse", delayed)
    cfg = Config(tmp_path, capacity=1)
    async with session(cfg) as c:
        sid = await send(c, "requirements.txt", b"foo==1")
        try:
            assert (
                await c.post(API, files={"file": ("requirements.txt", b"foo==2")})
            ).status_code == 429
            assert (await c.delete(API + "/" + sid)).status_code == 409
            assert (await c.post(API + "/" + sid + "/cancel")).status_code == 200
        finally:
            gate.set()
        assert (await wait(c, sid))["status"] == "cancelled"
        assert (await c.post(API + "/" + sid + "/cancel")).status_code == 409


def test_restart(tmp_path):
    store = Store(tmp_path)
    store.create("sample", "x.zip")
    store.engine.dispose()
    reopened = Store(tmp_path)
    assert reopened.get("sample")["stage"] == "interrupted"
    reopened.engine.dispose()


@pytest.mark.anyio
async def test_cache_changed_versions_and_history(tmp_path):
    cfg = Config(tmp_path)
    async with session(cfg) as c:
        sid = await send(c, "requirements.txt", b"requests==2.31.0")
        assert (await wait(c, sid))["status"] == "completed"
    async with session(cfg) as c:
        assert (await c.get(API + "/" + sid)).json()["status"] == "completed"
        sid = await send(c, "requirements.txt", b"requests==2.32.4")
        assert (await wait(c, sid))["status"] == "completed"
        report = (await c.get(API + "/" + sid + "/result")).json()
        assert report["input"]["cached_manifests"] == 0
        assert all("CVE-2024-35195" not in r["identifiers"] for r in report["findings"])


@pytest.mark.anyio
async def test_byte_limit(tmp_path):
    async with session(Config(tmp_path, upload_mb=1)) as c:
        response = await c.post(API, files={"file": ("big.zip", b"x" * (1024**2 + 1))})
        assert response.status_code == 413
        assert not list((tmp_path / "pending").glob("*"))


@pytest.mark.anyio
async def test_ranges_are_unknown(client):
    sid = await send(client, "requirements.txt", b"foo>=1\nbar~=2.0\n")
    job = await wait(client, sid)
    assert job["summary"]["unresolved"] == 2
    result = (await client.get(API + "/" + sid + "/result")).json()
    assert all(p["status"] == "unresolved" for p in result["packages"])
    assert result["warnings"]


@pytest.mark.anyio
async def test_project_code_ignored(client, tmp_path):
    import io
    import zipfile

    data = io.BytesIO()
    marker = tmp_path / "unexpected"
    with zipfile.ZipFile(data, "w") as z:
        z.writestr(
            "setup.py", f"from pathlib import Path\nPath({str(marker)!r}).touch()"
        )
        z.writestr("requirements.txt", "r5-fixture-placeholder==1.0")
    sid = await send(client, "project.zip", data.getvalue())
    assert (await wait(client, sid))["status"] == "completed"
    assert not marker.exists()


@pytest.mark.anyio
async def test_empty_project(client):
    import io
    import zipfile

    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as z:
        z.writestr("README.md", "Hello")
    sid = await send(client, "docs.zip", data.getvalue())
    job = await wait(client, sid)
    assert job["status"] == "failed" and "No supported" in job["error"]
