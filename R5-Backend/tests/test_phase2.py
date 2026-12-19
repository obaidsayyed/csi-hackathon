"""Phase 2 integration, compatibility and evidence checks. No fixture code is run."""

import asyncio
import io
import socket
import zipfile

import pytest

from r5 import analysis_runner, mappings, risk
from r5.catalog import DEFAULT_DB, connect, lookup
from r5.engine import analyse
from r5.ingest import MAX_SOURCE, read_archive
from r5.service import Config
from r5.store import Store
from test_api import API, SAMPLES, send, session, wait


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture(autouse=True)
async def offline(anyio_backend, monkeypatch):
    """Guard test code after AnyIO has created the event loop.

    Windows asyncio uses a TCP loopback pair for its own wakeups. The async
    fixture keeps that runner alive across the test and restores the socket
    methods before loop shutdown. Test code gets no localhost exemption.
    """
    def reject(*args, **kwargs):
        raise AssertionError("Network use in an offline test")

    with monkeypatch.context() as guard:
        guard.delenv("R5_SEMGREP", raising=False)
        guard.setattr(socket.socket, "connect", reject)
        guard.setattr(socket.socket, "connect_ex", reject)
        yield


def assert_connections_blocked():
    # A closed socket cannot send traffic even if this guard regresses.
    probe = socket.socket()
    probe.close()
    for address in [("127.0.0.1", 8000), ("192.0.2.1", 443)]:
        for connect in (probe.connect, probe.connect_ex):
            with pytest.raises(AssertionError, match="Network use in an offline test"):
                connect(address)


def test_offline_guard_in_sync_test():
    assert_connections_blocked()


@pytest.mark.anyio
async def test_offline_guard_inside_running_loop():
    assert asyncio.get_running_loop().is_running()
    assert_connections_blocked()


def zipped(files):
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as z:
        for k, v in files.items():
            z.writestr(k, v)
    return stream.getvalue()


def scan(files, store):
    bundle = read_archive(io.BytesIO(zipped(files)), lambda: None)
    return analyse(bundle, DEFAULT_DB, store, lambda: None, lambda *args: None)


@pytest.fixture
def history(tmp_path):
    store = Store(tmp_path)
    try:
        yield store
    finally:
        store.engine.dispose()


def by_package(report, name):
    return next(f for f in report["findings"] if f["package"] == name)


def fixture(code):
    return {"requirements.txt": "idna==3.10", "app.py": code}


def test_source_only_edit_and_repeated_scan(history):
    files = fixture("import idna as names\nnames.encode(input())")
    a = scan(files, history)
    b = scan(fixture("import idna as names\nprint('ok')"), history)
    c = scan(files, history)
    assert a["manifest_fingerprint"] == b["manifest_fingerprint"]
    assert a["source_fingerprint"] != b["source_fingerprint"]
    assert a["source_fingerprint"] == c["source_fingerprint"]
    assert b["input"]["cached_manifests"] == 1
    assert a["findings"] == c["findings"]
    assert a["findings"][0]["reachability"] == "reachable"
    assert b["findings"][0]["reachability"] == "no_path_found"
    assert not b["findings"][0]["assessment"]["call_path"]


def test_scopes_and_advisory_identity(history):
    parts = {
        "apps/a/requirements.txt": "idna==3.10",
        "apps/a/app.py": "import idna\nidna.encode(input())",
        "apps/a/b/requirements.txt": "idna==3.10",
        "apps/a/b/app.py": "print(1)",
        "apps/c/requirements.txt": "idna==3.10",
        "app.py": "import idna\nidna.encode(input())",
    }
    report = scan(parts, history)
    assert report["analysis"]["unassigned_sources"] == 1
    assert len({f["finding_id"] for f in report["findings"]}) == 3
    assert {f["scope"]: f["assessment"]["classification"] for f in report["findings"]} == {
        "apps/a": "reachable", "apps/a/b": "no_path_found", "apps/c": "unknown",
    }


def test_no_source_and_no_mapping(history):
    report = scan({"requirements.txt": "idna==3.10\nrequests==2.32.4"}, history)
    assert report["analysis"]["worker"] == "not_needed"
    assert report["source_fingerprint"] is None
    assert report["summary"]["reachability"]["unknown"] == 2
    assert by_package(report, "idna")["assessment"]["reason_code"] == "missing_source"
    assert by_package(report, "requests")["assessment"]["reason_code"] == "no_mapping"
    assert all(f["reachability"] == "not_assessed" for f in report["findings"])


def test_local_scope_relative_import_and_input_threading(history):
    report = scan({
        "requirements.txt": "idna==3.10",
        "src/pkg/__main__.py": (
            "from .work import render as show\n"
            "import sys\n"
            "if __name__ == '__main__':\n    show(other='irrelevant', domain=sys.argv[1])"
        ),
        "src/pkg/work.py": (
            "import idna as library\n"
            "def render(domain, other):\n"
            "    return library.encode(domain, strict=other)"
        ),
    }, history)
    a = report["findings"][0]["assessment"]
    assert a["classification"] == "reachable"
    assert a["input_origin"] == dict(kind="sys.argv", file="src/pkg/__main__.py", line=4)
    assert [x["line"] for x in a["call_path"]] == [3, 4, 3]
    assert a["call_path"][1]["defined_in"] == "src/pkg/work.py"


def test_transitive_edge_alone_does_not_prove_a_call(history):
    files = {
        "pyproject.toml": '[project]\ndependencies=["example-root"]',
        "uv.lock": '[[package]]\nname="example-root"\nversion="1"\ndependencies=[{name="idna"}]\n'
                   '[[package]]\nname="idna"\nversion="3.10"',
        "app.py": "print(1)",
    }
    row = by_package(scan(files, history), "idna")
    assert row["relationship"] == "transitive"
    assert row["assessment"]["reason_code"] == "transitive_gap"
    files["app.py"] = "import idna\nidna.encode('example.org')"
    assert by_package(scan(files, history), "idna")["reachability"] == "reachable"


def test_incomplete_inputs(history):
    files = fixture("print('ok')")
    files["broken.py"] = "if )"
    files["big.py"] = "x" * (MAX_SOURCE + 1)
    files["compressed.py"] = "#" * 150000
    report = scan(files, history)
    assert report["input"]["omitted_sources"] == 2
    assert report["findings"][0]["assessment"]["reason_code"] == "incomplete_source"
    assert report["analysis"]["scopes"]["."]["limitations"][0]["code"] == "unparsed_source"


def test_ambiguity_and_version_limits(history):
    report = scan(dict(fixture("import idna\nidna.encode('a')"),
                       **{"requirements.txt": "idna==3.10\nidna==3.11"}), history)
    assert len(report["findings"]) == 2
    assert {f["assessment"]["reason_code"] for f in report["findings"]} == {"ambiguous_version"}
    assert mappings.lookup(dict(package="idna", identifiers=["CVE-2026-45409"], version="3.14")) is None
    assert mappings.lookup(dict(package="unrelated", identifiers=["CVE-2026-45409"], version="3.10")) is None


def test_every_mapping_joins_real_bundled_advisories():
    db = connect(DEFAULT_DB)
    try:
        examples = {"idna": "3.6", "pyyaml": "5.3", "django": "4.2.13", "werkzeug": "3.0.5"}
        joined = set()
        for package, version in examples.items():
            for f in lookup(db, package, version)[0]:
                rule = mappings.lookup(dict(f, package=package, version=version))
                if rule:
                    joined.add((package, rule["advisory"]))
                    assert rule["reference"].startswith("https://")
        assert joined == set(mappings.MAPPINGS)
    finally:
        db.close()


def test_worker_failure_keeps_phase_one(monkeypatch, history):
    def fail(*args, **kwargs):
        raise TimeoutError
    monkeypatch.setattr(analysis_runner, "run", fail)
    report = scan(fixture("print(1)"), history)
    assert report["summary"]["version_matches"] == 1
    assert report["analysis"]["worker"] == "unavailable"
    assert report["findings"][0]["assessment"]["reason_code"] == "worker_unavailable"


def test_worker_cancellation():
    class Cancelled(Exception):
        pass
    def cancel():
        raise Cancelled
    with pytest.raises(Cancelled):
        analysis_runner.run([analysis_runner.sys.executable, "-I", "-c", "import time; time.sleep(10)"], cancel)


def test_semgrep_missing_is_not_a_pass(monkeypatch, tmp_path):
    monkeypatch.setenv("R5_SEMGREP", str(tmp_path / "absent"))
    assert analysis_runner.semgrep({"a.py": b"input()"}, lambda: None)["status"] == "unavailable"


def test_optional_adapter_metadata_only(monkeypatch):
    captured = []
    def fake(command, check, *, cwd, env, timeout):
        captured.append(cwd)
        assert "--disable-version-check" in command and "--metrics=off" in command
        assert (cwd / "source_0.py").read_bytes() == b"input()"
        assert set(p.name for p in cwd.iterdir()) == {"source_0.py"}
        return {"results": [{"path": "source_0.py", "check_id": "r5.input.input",
                             "start": {"line": 1}, "extra": {"lines": "sensitive"}}]}
    monkeypatch.setenv("R5_SEMGREP", analysis_runner.sys.executable)
    monkeypatch.setattr(analysis_runner, "run", fake)
    meta = analysis_runner.semgrep({"src/name.py": b"input()"}, lambda: None)
    assert meta["matches"] == [{"file": "src/name.py", "rule": "r5.input.input", "line": 1}]
    assert "sensitive" not in str(meta)
    assert not captured[0].exists()


@pytest.mark.anyio
async def test_acceptance_context_restart_and_cleanup(tmp_path):
    config = Config(tmp_path)
    async with session(config) as client:
        raw = (SAMPLES / "zips" / "05-context.zip").read_bytes()
        sid = await send(client, "example.zip", raw)
        base = f"{API}/{sid}"
        job = await wait(client, sid)
        assert job["summary"]["reachability"] == {"reachable": 1, "no_path_found": 1, "unknown": 1}
        assert not list((tmp_path / "pending").iterdir())
        before = (await client.get(base + "/result")).json()
        old = by_package(before, "idna")
        assert old["assessment"]["priority"] == "medium"
        assert old["assessment"]["input_origin"]["line"] == 7
        assert all(f["exploitability"] == "not_assessed" for f in before["findings"])
        [question] = (await client.get(base + "/questions")).json()
        path = base + "/findings/" + question["finding_id"] + "/context"
        r = await client.post(path, json={"answers": {"exposure": "public"}})
        assert r.status_code == 200, r.text
        assert (r.json()["previous_priority"], r.json()["priority"]) == ("medium", "high")
        r = await client.post(path, json={"answers": {"exposure": "staff"}})
        assert r.json()["priority"] == "medium"
        r = await client.post(path, json={"answers": {"input_control": "external"}})
        assert r.json()["priority"] == "high"
        for bad in ({"arbitrary": "public"}, {"exposure": "wrong"}, {}, {"platform": "yes"}):
            assert (await client.post(path, json={"answers": bad})).status_code == 422
        wrong = base + "/findings/wrong/context"
        assert (await client.post(wrong, json={"answers": {"exposure": "staff"}})).status_code == 404
        events = (await client.get(base + "/events")).text
        assert "source_analysis" in events and "contextual_risk" in events
    async with session(config) as client:
        after = (await client.get(base + "/result")).json()
        row = by_package(after, "idna")
        assert row["assessment"]["call_path"] == old["assessment"]["call_path"]
        assert row["severity_labels"] == old["severity_labels"] == ["MEDIUM"]
        assert len(row["assessment"]["history"]) == 3
        assert row["assessment"]["answers"] == {"exposure": "staff", "input_control": "external"}
        assert after["summary"]["priorities"]["high"] == 1
        assert (await client.get(base)).json()["summary"] == after["summary"]
        assert (await client.delete(base)).status_code == 200
        assert (await client.get(base + "/questions")).status_code == 404


@pytest.mark.anyio
async def test_simultaneous_answers_and_folder(tmp_path):
    async with session(Config(tmp_path)) as client:
        sid = (await client.post(API + "/folder", json={"folder": "05-context"})).json()["id"]
        base = f"{API}/{sid}"
        assert (await wait(client, sid))["status"] == "completed"
        [q] = (await client.get(base + "/questions")).json()
        path = base + "/findings/" + q["finding_id"] + "/context"
        expected = {"exposure": "staff", "input_control": "external"}
        responses = await asyncio.gather(*[
            client.post(path, json={"answers": {k: v}}) for k, v in expected.items()
        ])
        assert all(r.status_code == 200 for r in responses)
        assert (await client.get(base + "/questions")).json()[0]["answers"] == expected


@pytest.mark.anyio
async def test_legacy_history_unchanged(tmp_path):
    store = Store(tmp_path)
    store.create("old", "old.zip")
    store.update("old", status="completed", result={"findings": [], "summary": {}})
    store.engine.dispose()
    async with session(Config(tmp_path)) as client:
        assert (await client.get(API + "/old/result")).json() == {"findings": [], "summary": {}}
        assert (await client.get(API + "/old/questions")).status_code == 409
        r = await client.post(API + "/old/findings/x/context", json={"answers": {"exposure": "staff"}})
        assert r.status_code == 409


def test_why_unsupported_calls_stay_unknown(history):
    report = scan(fixture("import idna\ngetattr(idna, input())('name')"), history)
    a = report["findings"][0]["assessment"]
    assert (a["classification"], a["reason_code"]) == ("unknown", "unsupported_calls")
    assert not a["questions"]
    assert report["analysis"]["scopes"]["."]["limitations"][0]["line"] == 2


def test_no_entry_unknown(history):
    report = scan(fixture("import idna\ndef helper(x): return idna.encode(x)"), history)
    assert report["findings"][0]["assessment"]["reason_code"] == "no_entry"


def test_sensitive_literals_are_not_saved(history, tmp_path):
    marker = tmp_path / "executed"
    source = f"import idna\nopen({str(marker)!r},'w')\nidna.encode('private-example-host')"
    report = scan(fixture(source), history)
    history.create("secret-test", "upload.zip")
    history.update("secret-test", status="completed", result=report)
    assert not marker.exists()
    assert "private-example-host" not in str(history.get("secret-test", True))
    assert all(b"private-example-host" not in p.read_bytes() for p in tmp_path.glob("history.sqlite3*"))


def test_platform_question_and_kev_floor(history):
    report = scan({
        "requirements.txt": "Werkzeug==3.1.6",
        "app.py": "from werkzeug.security import safe_join\nsafe_join('data', input())",
    }, history)
    row = report["findings"][0]
    a = row["assessment"]
    assert a["questions"]["platform"]["condition"] == "Windows with NTFS"
    risk.answer(report, row["finding_id"], {"platform": "no"}, "t1")
    assert a["priority"] == "low"
    row["context"] = {"example": {"kev": {"listed": True}}}
    risk.prioritise(row)
    assert a["priority"] == "high"
    assert row["severity_labels"] == ["MEDIUM"]


def test_fixed_content_requires_consistent_evidence(history):
    for code, expected in [("input()", "medium"), ("'example.org'", "low")]:
        report = scan(fixture("import idna\nidna.encode(" + code + ")"), history)
        row = report["findings"][0]
        changed = risk.answer(report, row["finding_id"], {"input_control": "fixed", "exposure": "local"}, "t1")
        assert changed["priority"] == expected
        assert changed["assessment"]["classification"] == "reachable"
        assert row["severity_labels"] == ["MEDIUM"]


def test_context_can_be_reset_and_history_is_bounded(history):
    report = scan(fixture("import idna\nidna.encode(input())"), history)
    row = report["findings"][0]
    for i in range(25):
        risk.answer(report, row["finding_id"], {"exposure": "staff" if i % 2 else "public"}, str(i))
    assert row["assessment"]["priority"] == "high"
    risk.answer(report, row["finding_id"], {"exposure": "unknown"}, "reset")
    assert row["assessment"]["priority"] == "medium"
    assert len(row["assessment"]["history"]) == 20
    assert row["assessment"]["history"][-1]["previous_priority"] == "high"


def test_no_severity_is_not_low():
    f = {"severity_labels": [], "context": {}, "assessment": {"classification": "unknown", "answers": {}}}
    risk.prioritise(f)
    assert f["assessment"]["priority"] == "review"
