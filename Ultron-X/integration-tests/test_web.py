"""Integration checks for the shipped build. No project test execution."""
import asyncio
import re
import json
import zipfile
from io import BytesIO

import httpx
import pytest

from r5.api import create_app
from r5.service import Config
from r5.web import SAMPLES, ROOT

BASE = "/api/v1"


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def session(tmp_path):
    app = create_app(Config(tmp_path / "test history"))
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                     base_url="http://127.0.0.1:8000") as client:
            yield client


pytestmark = pytest.mark.anyio


async def test_ui_assets_and_legacy_routes(session):
    html = (await session.get("/")).text
    assert "/ui-assets/" in html
    for path in ("dashboard", "fixes", "reports", "settings"):
        assert (await session.get("/" + path)).text == html
    for asset in re.findall(r'["\'](/ui-assets/[^"\']+)', html):
        assert (await session.get(asset)).status_code == 200
    assert "/assets/swagger-ui" in (await session.get("/docs")).text
    assert "/api/v1/scans" in (await session.get("/openapi.json")).json()["paths"]


async def test_spatial_routes_and_sandbox_policy(session):
    html = (await session.get("/dashboard")).text
    for path in ("", "/dashboard", "/fixes", "/reports", "/settings"):
        assert (await session.get("/world" + path)).text == html
    assert (await session.get("/world/anything")).status_code == 404
    assert (await session.get(BASE + "/health")).json()["sandbox_limits"] == {
        "cpu": 1, "memory": 1024, "timeout": 165,
    }


async def test_local_protections(session):
    for path in ("/api/v1/invalid", "/.r5/history.sqlite3", "/data/advisories.sqlite3",
                 "/ui-assets/../package.json", "/api/v1/samples/other", "/backend/r5/api.py"):
        assert (await session.get(path)).status_code == 404
    assert (await session.get(BASE + "/health", headers={"Origin": "http://localhost:9999"})).status_code == 403
    assert (await session.get("/", headers={"Host": "elsewhere.example"})).status_code == 400


@pytest.mark.parametrize("name", SAMPLES)
async def test_only_original_samples(session, name):
    r = await session.get(BASE + "/samples/" + name)
    assert r.content == (ROOT / "samples/zips" / (name + ".zip")).read_bytes()


async def test_progress_review_and_reports(session):
    data = (await session.get(BASE + "/samples/05-context")).content
    r = await session.post(BASE + "/scans", files={"file": ("review.zip", data)})
    assert r.status_code == 202
    url = BASE + "/scans/" + r.json()["id"]
    events = await asyncio.wait_for(session.get(url + "/events"), 20)
    assert 'event: scan' in events.text and '"completed"' in events.text
    rows = (await session.get(url + "/review?limit=1")).json()
    assert rows["total"] == 3 and len(rows["findings"]) == 1
    q = (await session.get(url + "/questions")).json()[0]
    a = await session.post(url + "/findings/" + q["finding_id"] + "/context",
                           json={"answers": {"exposure": "public"}})
    assert a.json()["priority"] == "high"
    result = await session.get(url + "/reports/bundle")
    with zipfile.ZipFile(BytesIO(result.content)) as z:
        assert len(z.namelist()) == 5
        assert z.read("summary.pdf").startswith(b"%PDF")
        assert json.loads(z.read("review.json"))["summary"]["priorities"]["high"] == 1
        assert all(item["analysis"]["state"] == "in_triage"
                   for item in json.loads(z.read("triage.vex.json"))["vulnerabilities"])
    assert len((await session.get(BASE + "/scans")).json()) == 1


async def test_absent_image_does_not_imply_success(session, monkeypatch):
    from r5.remediation import docker
    from types import SimpleNamespace
    monkeypatch.setattr(docker, "command_prefix", lambda: ["docker"])
    monkeypatch.setattr(docker.subprocess, "run", lambda *a, **kw: SimpleNamespace(returncode=1))
    status = (await session.get(BASE + "/sandbox")).json()
    assert status["available"] is False
    assert status["reason"] == "local_image_or_daemon_unavailable"


async def test_kev_example_and_exports(session):
    """The dependency list is inert text. Do not install it or run it."""
    payload = (ROOT.parent / 'examples/kev-metadata/requirements.txt').read_bytes()
    r = await session.post(BASE + '/scans', files={'file': ('requirements.txt', payload)})
    assert r.status_code == 202
    path = BASE + '/scans/' + r.json()['id']
    await asyncio.wait_for(session.get(path + '/events'), 20)
    report = (await session.get(path + '/result')).json()
    entry = next(f for f in report['findings'] if 'CVE-2023-4863' in f['identifiers'])
    assert 'CVE-2023-4863' in entry['threat']['listed']
    assert entry['assessment']['priority'] in ('critical', 'high')
    assert entry['threat']['epss_date'] and entry['threat']['kev_date']
    assert 0 < entry['threat']['epss'] <= 1
    assert entry['threat']['kev'] == 'listed'
    bundle = await session.get(path + '/reports/bundle')
    with zipfile.ZipFile(BytesIO(bundle.content)) as z:
        match = next(f for f in json.loads(z.read('review.json'))['original']['findings']
                     if f['finding_id'] == entry['finding_id'])
        assert match['threat'] == entry['threat']
        assert b'EPSS' in z.read('triage.vex.json')
