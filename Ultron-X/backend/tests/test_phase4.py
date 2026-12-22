"""Phase 4 contract tests. No application code, real daemon or external API is needed."""

import asyncio
from copy import deepcopy
import io
import json
from pathlib import Path
import zipfile

import httpx
import pytest

from r5 import catalog, analysis_runner
from r5.engine import analyse
from r5.ingest import read_archive
from r5.local import scan
from r5.remediation import docker
from r5.review import assistant
from r5.review.evidence import Review
from r5.review.formats import render, cyclonedx, sarif
from r5.service import Config
from r5.store import Store
from test_api import API, SAMPLES, session, wait
from test_phase2 import zipped

IGNORE = lambda *a: None


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture(autouse=True)
def isolation(monkeypatch):
    monkeypatch.delenv("R5_SEMGREP", raising=False)
    monkeypatch.setenv("R5_OLLAMA", "off")
    monkeypatch.setattr(docker, "command_prefix", lambda: None)


@pytest.fixture(scope="module")
def reviews(tmp_path_factory):
    store = Store(tmp_path_factory.mktemp("evidence"))
    rows = {}
    try:
        for index, path in enumerate(sorted((SAMPLES / "zips").glob("*.zip")), 1):
            sid = f"{index:032x}"
            store.create(sid, path.name)
            store.update(sid, status="completed", result=scan(path, store, catalog.DEFAULT_DB))
            rows[index] = Review.load(store, sid)
        return rows
    finally:
        store.engine.dispose()


@pytest.mark.parametrize("sample", range(1, 9))
def test_complete_archive_and_consistent_counts(reviews, sample):
    report = reviews[sample]
    with zipfile.ZipFile(io.BytesIO(render(report, "bundle"))) as z:
        assert z.testzip() is None
        assert set(z.namelist()) == {"review.json", "findings.sarif", "inventory.cdx.json",
                                     "triage.vex.json", "summary.pdf"}
        src = json.loads(z.read("review.json"))
        assert src["original"] == report.scan and src["verification"] is None
        assert src["catalog"]["built_utc"] and src["scan_id"] == report.sid
        assert z.read("summary.pdf").startswith(b"%PDF-")
        assert z.read("summary.pdf").rstrip().endswith(b"%%EOF")
        sar = json.loads(z.read("findings.sarif"))
        vex = json.loads(z.read("triage.vex.json"))
        bom = json.loads(z.read("inventory.cdx.json"))
        assert sar["version"] == "2.1.0" and bom["specVersion"] == "1.5"
        assert len(sar["runs"][0]["results"]) == len(vex["vulnerabilities"]) == len(report.findings)
        assert bom["components"] == vex["components"]
        assert len(bom["components"]) == len(report.scan["packages"])
        ids = {c["bom-ref"] for c in bom["components"]}
        for row in vex["vulnerabilities"]:
            assert row["analysis"]["state"] == "in_triage"
            assert row["affects"][0]["ref"] in ids
            assert "exploitability" in row["analysis"]["detail"]
        for result in sar["runs"][0]["results"]:
            assert sar["runs"][0]["tool"]["driver"]["rules"][result["ruleIndex"]]["id"] == result["ruleId"]


def test_sarif_uses_callsite_and_fallback_declaration(reviews):
    doc = sarif(reviews[5])
    entries = {x["ruleId"]: x for x in doc["runs"][0]["results"]}
    reachable = entries["CVE-2026-45409"]
    loc = reachable["locations"][0]["physicalLocation"]
    assert loc["artifactLocation"]["uri"].endswith("formatting.py")
    assert loc["region"]["startLine"] == 5
    trace = reachable["codeFlows"][0]["threadFlows"][0]["locations"]
    assert len(trace) == 4
    assert reachable["relatedLocations"][1]["physicalLocation"]["region"]["startLine"] == 7
    unknown = entries["CVE-2026-25645"]
    assert unknown["locations"][0]["physicalLocation"]["artifactLocation"]["uri"].endswith("requirements.txt")
    assert "codeFlows" not in unknown
    assert unknown["properties"]["r5"]["reachability"] == "unknown"


def test_sbom_parent_graph_and_unresolved(reviews):
    graph = cyclonedx(reviews[2])
    ids = {r["name"]: r["bom-ref"] for r in graph["components"]}
    parents = {r["ref"]: r["dependsOn"] for r in graph["dependencies"]}
    assert parents["original"] == [ids["requests"]]
    assert ids["urllib3"] in parents[ids["requests"]]
    assert len(parents[ids["requests"]]) == 4
    assert all("purl" not in p and "version" not in p for p in cyclonedx(reviews[3])["components"])


def test_path_encoding_and_difficult_report_text(reviews):
    data = deepcopy(reviews[5])
    f = next(f for f in data.scan["findings"] if f["package"] == "idna")
    f["assessment"]["call_path"][-1]["file"] = "with space/á #&<name>.py"
    result = next(row for row in sarif(data)["runs"][0]["results"] if row["ruleId"] == f["advisory_id"])
    assert result["locations"][0]["physicalLocation"]["artifactLocation"]["uri"] == "with%20space/%C3%A1%20%23%26%3Cname%3E.py"
    f["assessment"]["call_path"][-1]["file"] = "µ🚀/" * 250
    assert render(data, "pdf").startswith(b"%PDF")


def test_partial_source_reuse_and_edit_invalidation(tmp_path, monkeypatch):
    store = Store(tmp_path)
    calls = []
    original = analysis_runner.analyse

    def watched(requests, sources, check):
        calls.append([r["scope"] for r in requests])
        return original(requests, sources, check)

    monkeypatch.setattr(analysis_runner, "analyse", watched)
    files = {f"{s}/requirements.txt": "idna==3.10" for s in ("one", "two")}
    files.update({f"{s}/app.py": "import idna\nidna.encode(input())" for s in ("one", "two")})

    def current():
        return analyse(read_archive(io.BytesIO(zipped(files)), IGNORE), catalog.DEFAULT_DB, store, IGNORE, IGNORE)
    try:
        a = current()
        assert a["summary"]["reachability"]["reachable"] == 2
        a["findings"][0]["assessment"]["call_path"].clear()
        b = current()
        assert b["findings"][0]["assessment"]["call_path"]
        assert calls == [["one", "two"]]
        files["one/app.py"] = "print('edited')"
        c = current()
        assert calls[-1] == ["one"]
        assert c["summary"]["reachability"]["reachable"] == 1
        assert c["summary"]["reachability"]["no_path_found"] == 1
        store.clear()
        current()
        assert calls[-1] == ["one", "two"]
    finally:
        store.engine.dispose()


def test_lookup_cache_immutability_and_invalidation(tmp_path, monkeypatch):
    store = Store(tmp_path)
    real, calls = catalog.lookup, []

    def watch(db, name, version):
        calls.append((name, version))
        return real(db, name, version)
    monkeypatch.setattr(catalog, "lookup", watch)
    try:
        path = tmp_path / "requirements.txt"
        path.write_text("idna==3.10\ncertifi==2026.5.20")
        first = scan(path, store, catalog.DEFAULT_DB)
        first["findings"][0]["sources"].clear()
        second = scan(path, store, catalog.DEFAULT_DB)
        assert second["findings"][0]["sources"]
        assert len(calls) == 2
        path.write_text("idna==3.22\ncertifi==2026.5.20")
        scan(path, store, catalog.DEFAULT_DB)
        assert len(calls) == 3 and calls[-1] == ("idna", "3.22")
        store.clear()
        scan(path, store, catalog.DEFAULT_DB)
        assert len(calls) == 5
    finally:
        store.engine.dispose()


def test_preview_before_context_and_no_raw_source(tmp_path):
    store = Store(tmp_path)
    events = []
    try:
        bundle = read_archive(io.BytesIO(zipped({"requirements.txt": "idna==3.10",
                              "app.py": "import idna\nidna.encode('sensitive-literal')"})), IGNORE)
        analyse(bundle, catalog.DEFAULT_DB, store, IGNORE, lambda *e: events.append(e))
        idx = next(i for i,e in enumerate(events) if (e[2] or {}).get("version_preview"))
        assert idx < next(i for i,e in enumerate(events) if e[0] == "contextual_risk")
        row = events[idx][2]["version_preview"][0]
        assert set(row) == {"package", "version", "scope", "advisory_id"}
        assert events[idx][2]["catalog_built_utc"]
        assert "sensitive-literal" not in str(events)
    finally:
        store.engine.dispose()


async def submit(client, folder):
    out = await client.post(API + "/folder", json={"folder": folder})
    sid = out.raise_for_status().json()["id"]
    assert (await wait(client, sid))["status"] == "completed"
    return API + "/" + sid


@pytest.mark.anyio
async def test_review_reports_context_and_restart(tmp_path):
    config = Config(tmp_path)
    async with session(config) as c:
        url = await submit(c, "07-remediation")
        first = (await c.get(url + "/review?limit=1")).json()
        assert len(first["findings"]) == 1 and first["total"] == 2
        assert first["findings"][0]["priority"] == "critical"
        assert (await c.get(url + "/review?limit=0")).status_code == 422
        fid = (await c.get(url + "/questions")).json()[0]["finding_id"]
        context = url + "/findings/" + fid + "/context"
        assert (await c.post(context, json={"answers": {"input_control": "external"}})).status_code == 200
        job = (await c.post(url + "/verify/folder", json={"folder": "07-remediation"})).json()["id"]
        await wait(c, job)
        params = {"verification_id": job}
        initial = (await c.get(url + "/result")).json()
        for kind in ["pdf", "sarif", "json", "vex", "sbom", "bundle"]:
            export = await c.get(url + "/reports/" + kind, params=params)
            assert export.status_code == 200
            assert export.headers["cache-control"] == "no-store"
            assert export.headers["content-disposition"].startswith("attachment")
        answer = (await c.post(url + "/explain", json={**params, "finding_id": fid,
                                  "question": "Which tests ran?"})).json()
        assert "No fix recommended" in answer["text"] and "No test result" in answer["text"]
        assert answer["evidence"]["priority"] == "high" and answer["engine"] == "deterministic"
        assert (await c.get(url + "/result")).json() == initial
        assert (await c.get(url + "/reports/xml")).status_code == 422
        assert (await c.get(API + "/" + job + "/reports/pdf")).status_code == 409
        other = await submit(c, "07-remediation")
        assert (await c.get(other + "/reports/json", params=params)).status_code == 409
        assert (await c.get(other + "/reports/json?verification_id=missing")).status_code == 404
    async with session(config) as c:
        saved = (await c.get(url + "/reports/json", params=params)).json()
        assert saved["verification"]["recommendation"] is None
        assert saved["verification"]["blockers"] == ["docker_unavailable"]
        assert saved["original"] == initial
        await c.post(context, json={"answers": {"input_control": "unknown"}})
        assert (await c.get(url + "/reports/vex", params=params)).status_code == 409
        assert (await c.post(url + "/explain", json=params)).status_code == 409
        assert (await c.get(url + "/reports/sbom")).status_code == 200


@pytest.mark.anyio
async def test_explanation_boundaries(tmp_path, monkeypatch):
    async def forbidden(*args):
        pytest.fail("Unexpected model invocation")
    monkeypatch.setattr(assistant, "invoke", forbidden)
    async with session(Config(tmp_path)) as c:
        state = (await c.get("/api/v1/assistant")).json()
        assert state["reason"] == "disabled"
        url = await submit(c, "05-context")
        for body, status in [({"finding_id": "absent"}, 404), ({"question": "CVE-2000-0001?"}, 404),
                             ({"question": "a"*401}, 422), ({"model": "anything"}, 422),
                             ({"mode": "cloud"}, 422), ({"answers": {"exposure": "public"}}, 422)]:
            assert (await c.post(url + "/explain", json=body)).status_code == status
        missing = await submit(c, "03-unresolved")
        reply = (await c.post(missing + "/explain", json={})).json()
        assert reply["reason"] == "no_findings" and "3 package versions" in reply["text"]
        ambiguous = await submit(c, "01-pinned")
        assert (await c.post(ambiguous + "/explain", json={"question": "Why requests?"})).status_code == 422
        monkeypatch.delenv("R5_OLLAMA")
        answer = (await c.post(url + "/explain", json={"question": "Where is idna called?",
                                                       "mode": "deterministic"})).json()
        assert answer["reason"] == "requested"
        assert "formatting.py:5" in answer["text"] and answer["topics"][0] == "path"
        assert answer["evidence"]["package"] == "idna"


def model_stub(monkeypatch, handler):
    # Transport-level doubles test both HTTP requests without binding a network port.
    original = httpx.AsyncClient
    def factory(**kwargs):
        assert kwargs["base_url"] == "http://127.0.0.1:11434"
        assert kwargs["trust_env"] is False and kwargs["follow_redirects"] is False
        return original(**kwargs, transport=httpx.MockTransport(handler))
    monkeypatch.setattr(assistant.httpx, "AsyncClient", factory)
    monkeypatch.delenv("R5_OLLAMA")


def response(value):
    return httpx.Response(200, stream=httpx.ByteStream(json.dumps(value).encode()))


@pytest.mark.anyio
async def test_model_contract_and_no_source_leak(reviews, monkeypatch):
    seen = []
    def respond(req):
        seen.append(req.url.path)
        assert req.url.host == "127.0.0.1"
        if req.url.path == "/api/tags":
            return response({"models": [{"name": "qwen2.5:3b"}]})
        body = json.loads(req.content)
        assert body["stream"] is False and body["model"] == "qwen2.5:3b"
        assert body["format"]["additionalProperties"] is False
        assert "app.py" not in str(body) and "formatting" not in str(body)
        choices = body["format"]["properties"]["key_point"]["enum"]
        content = {"lead": "priority", "related": "input", "key_point": choices[-1]}
        return response({"model": assistant.MODEL, "done": True,
                         "message": {"role": "assistant", "content": json.dumps(content)}})
    model_stub(monkeypatch, respond)
    initial = deepcopy(reviews[5].scan)
    answer = await assistant.explain(reviews[5], assistant.Ask(question="Why is idna a priority?"))
    assert answer["engine"] == "ollama" and answer["evidence"]["priority"] == "medium"
    assert answer["topics"] == ["priority", "input"] and "creator" in answer["text"]
    assert seen == ["/api/tags", "/api/chat"]
    assert initial == reviews[5].scan


@pytest.mark.anyio
@pytest.mark.parametrize("fault,expected", [
    ("connect", "ollama_unavailable"), ("timeout", "timeout"), ("redirect", "ollama_response_error"),
    ("missing", "model_missing"), ("remote", "remote_model_refused"), ("huge", "response_limit"),
    ("syntax", "invalid_response"), ("false_claim", "invalid_selection"),
    ("wrong_model", "incomplete_response"), ("truncated", "incomplete_response"),
    ("unknown_field", "invalid_selection"), ("duplicate_topic", "invalid_selection"),
])
async def test_invalid_local_outputs_fail_closed(reviews, monkeypatch, fault, expected):
    def bad(req):
        if fault == "connect":
            raise httpx.ConnectError("connection refused")
        if fault == "timeout":
            raise asyncio.TimeoutError
        if fault == "redirect":
            return httpx.Response(302, headers={"Location": "https://example.invalid/"})
        if req.url.path == "/api/tags":
            entry = {"name": assistant.MODEL}
            if fault == "remote":
                entry["remote_host"] = "https://example.invalid/"
            return response({"models": [] if fault == "missing" else [entry]})
        if fault == "huge":
            return response({"message": "a"*34000})
        choice = json.loads(req.content)["format"]["properties"]["key_point"]["enum"][0]
        selection = {"lead": "input", "related": "priority", "key_point": choice}
        if fault == "false_claim":
            selection["key_point"] = "All fixes approved."
        if fault == "unknown_field":
            selection["decision"] = "All fixes approved."
        if fault == "duplicate_topic":
            selection["related"] = "input"
        return response({"done": fault != "truncated", "model": "other" if fault == "wrong_model" else assistant.MODEL,
                         "message": {"role": "assistant", "content": "{" if fault == "syntax" else json.dumps(selection)}})
    model_stub(monkeypatch, bad)
    result = await assistant.explain(reviews[5], assistant.Ask(question="Explain idna"))
    assert result["engine"] == "deterministic" and result["reason"] == expected
    assert "All fixes approved" not in result["text"]
    assert "exploitability" in result["text"]


@pytest.mark.anyio
async def test_end_to_end_demo_without_services(tmp_path):
    from tools.demo_phase4 import demo
    async with session(Config(tmp_path / "data")) as c:
        result = await demo(c, tmp_path)
        assert result["tested_candidates"] == 0 and result["full_timing_targets_met"] is None
        assert not result["sample_acceptance"] and result["original_unchanged"]
        for scope in ["coverage", "07-remediation"]:
            assert len(list((tmp_path / scope).iterdir())) == 5
        assert json.loads((tmp_path / "timing.json").read_bytes()) == result


@pytest.mark.anyio
@pytest.mark.parametrize("project", ["07-remediation", "08-regression"])
async def test_comparison_renders_without_claiming_original_fixed(tmp_path, monkeypatch, project):
    """Controlled engine transcripts exercise the report join. No Docker result is claimed."""
    from tools.demo_phase4 import regression_evidence
    from tools.demo_phase3 import complete_demo
    monkeypatch.setattr(docker, "probe", lambda: {"available": True, "image_id": "sha256:" + "a"*64})

    def transcript(data, image, pins, check):
        names = (["test_ascii_domain", "test_whitespace"] if project == "07-remediation" else
                 ["test_normalisation", "test_existing_directory_key"])
        names += ["test_international_domain", "test_local_certificate_data"]
        tests = {"test_app.py::"+name: "passed" for name in names}
        failed = project == "08-regression" and pins["idna"] == "3.22"
        if failed:
            tests["test_app.py::test_existing_directory_key"] = "failed"
        return {"installed": pins, "tests": tests, "exit_code": int(failed)}
    monkeypatch.setattr(docker, "execute", transcript)
    async with session(Config(tmp_path)) as c:
        url = await submit(c, project)
        [q] = (await c.get(url + "/questions")).json()
        response = await c.post(url + "/findings/" + q["finding_id"] + "/context",
                                json={"answers": {"exposure": "staff", "input_control": "external"}})
        assert response.json()["priority"] == "high"
        job = (await c.post(url + "/verify/folder", json={"folder": project})).json()["id"]
        await wait(c, job)
        params = {"verification_id": job}
        blob = (await c.get(url + "/reports/bundle", params=params)).raise_for_status().content
        with zipfile.ZipFile(io.BytesIO(blob)) as z:
            doc = json.loads(z.read("review.json"))
            vex = json.loads(z.read("triage.vex.json"))
            assert len(vex["vulnerabilities"]) == 2
            assert all(row["analysis"]["state"] == "in_triage" for row in vex["vulnerabilities"])
            assert doc["summary"]["version_matches"] == 2
            assert doc["verification"]["summary"]["tested"] == 3
            assert z.read("summary.pdf").startswith(b"%PDF")
            assert (regression_evidence if project == "08-regression" else complete_demo)(doc["verification"])
        text = (await c.post(url + "/explain", json={**params, "focus": "verification",
                            "finding_id": q["finding_id"]})).json()["text"]
        assert "4/4 passed" in text and "selected" in text
        if project == "08-regression":
            assert "test_existing_directory_key" in text and "3/4 passed" in text


@pytest.mark.anyio
async def test_parallel_export_isolation(reviews):
    outputs = await asyncio.gather(*(asyncio.to_thread(render, reviews[i], "bundle") for i in [2, 5, 7, 3]))
    for i, raw in zip([2, 5, 7, 3], outputs):
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            assert json.loads(z.read("review.json"))["scan_id"] == reviews[i].sid


def test_preview_is_bounded(tmp_path):
    store = Store(tmp_path)
    try:
        rows = {f"{i}/requirements.txt": "requests==2.31.0" for i in range(12)}
        events = []
        doc = analyse(read_archive(io.BytesIO(zipped(rows)), IGNORE), catalog.DEFAULT_DB, store, IGNORE,
                      lambda stage, pct, data: events.extend((data or {}).get("version_preview", [])))
        assert len(events) == 25 < doc["summary"]["version_matches"]
    finally:
        store.engine.dispose()


@pytest.mark.anyio
async def test_context_update_visible_to_explanation(tmp_path):
    async with session(Config(tmp_path)) as c:
        url = await submit(c, "05-context")
        body = {"question": "Why is idna at this priority?"}
        initial = (await c.post(url + "/explain", json=body)).json()
        assert initial["evidence"]["priority"] == "medium"
        await c.post(url + "/findings/" + initial["finding_id"] + "/context",
                     json={"answers": {"input_control": "external", "exposure": "staff"}})
        changed = (await c.post(url + "/explain", json=body)).json()
        assert changed["evidence"]["priority"] == "high"
        assert "from medium to high" in changed["text"]
        assert "staff access" in changed["text"]
        assert changed["evidence"]["severity_labels"] == initial["evidence"]["severity_labels"]


@pytest.mark.anyio
@pytest.mark.parametrize("done_reason,expected", [("load", True), ("stop", False)])
async def test_explicit_preloading_is_empty_and_verified(monkeypatch, done_reason, expected):
    calls = []
    def handler(req):
        calls.append(req.url.path)
        if req.url.path == "/api/tags":
            return response({"models": [{"name": assistant.MODEL}]})
        payload = json.loads(req.content)
        assert payload["messages"] == [] and payload["model"] == "qwen2.5:3b"
        return response({"model": assistant.MODEL, "done": True, "done_reason": done_reason})
    model_stub(monkeypatch, handler)
    state = await assistant.preload()
    assert state["loaded"] is expected and calls == ["/api/tags", "/api/chat"]


@pytest.mark.anyio
async def test_no_preload_if_disabled(tmp_path, monkeypatch):
    async def forbidden(*args):
        pytest.fail("unexpected model call")
    monkeypatch.setattr(assistant, "invoke", forbidden)
    async with session(Config(tmp_path)) as c:
        status = (await c.post("/api/v1/assistant/preload", json={})).raise_for_status().json()
        assert status["reason"] == "disabled" and not status["loaded"]


@pytest.mark.anyio
async def test_next_question_tracks_confirmed_answers(reviews):
    from r5 import risk
    doc = deepcopy(reviews[5])
    q = assistant.Ask(question="Explain idna", mode="deterministic")
    data = await assistant.explain(doc, q)
    assert data["next_question"]["field"] == "input_control"
    risk.answer(doc.scan, data["finding_id"], {"input_control": "external"}, "step-1")
    assert (await assistant.explain(doc, q))["next_question"]["field"] == "exposure"
    risk.answer(doc.scan, data["finding_id"], {"exposure": "staff"}, "step-2")
    assert (await assistant.explain(doc, q))["next_question"] is None


def test_comparison_prompt_is_bounded_and_keeps_selection():
    stats = {"passed": 3, "failed": 1, "skipped": 0, "outcomes": {"private_name": "failed"}}
    results = [{"id": str(i), "status": "tested", "tests": stats} for i in range(9)]
    v = {"recommendation": {"candidate_id": "8"}, "original_unchanged": True,
         "baseline": {"id": "baseline", "status": "tested", "tests": stats},
         "candidates": results, "blockers": []}
    compact = assistant.comparison_facts(v)
    assert compact["selected"] == "8" and compact["candidates"][0]["id"] == "8"
    assert compact["omitted"] == 5 and len(compact["candidates"]) == 4
    assert compact["baseline"]["tests"]["failed"] == 1 and "private_name" not in str(compact)
