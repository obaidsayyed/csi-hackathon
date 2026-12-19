"""Real scans and API requests. Sandbox transcripts here are explicit test doubles."""

import io
import shutil
import stat
import zipfile

import pytest

from r5.catalog import DEFAULT_DB
from r5.ingest import InputError
from r5.local import scan
from r5.remediation import docker, workflow
from r5.remediation.decision import choose, compare, environment, outcomes
from r5.remediation.plan import DEFAULT_WHEELS
from r5.remediation.snapshot import collect, digest
from r5.risk import answer
from r5.service import Config
from r5.store import Store
from test_api import API, SAMPLES, send, session, wait

FOLDER = SAMPLES / "07-remediation"
ARCHIVE = SAMPLES / "zips" / "07-remediation.zip"
ORIGINAL_PREFIX = docker.command_prefix
IMAGE_ID = "sha256:" + "1" * 64
IGNORE = lambda *args: None


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.delenv("R5_SEMGREP", raising=False)
    monkeypatch.setattr(docker, "command_prefix", lambda: None)


@pytest.fixture(scope="module")
def prior(tmp_path_factory):
    store = Store(tmp_path_factory.mktemp("prior"))
    try:
        doc = scan(FOLDER, store, DEFAULT_DB)
        row = next(f for f in doc["findings"] if f["package"] == "idna")
        answer(doc, row["finding_id"], {"input_control": "external", "exposure": "staff"}, "fixture")
        return doc
    finally:
        store.engine.dispose()


def verify(original, config, path=FOLDER):
    return workflow.verify(original, "source", config, path, "folder", IGNORE, IGNORE)


def transcript(pins, results=None):
    tests = results or {"test_fixture.py::one": "passed", "test_fixture.py::two": "passed"}
    return {"installed": dict(pins), "tests": tests, "exit_code": int("failed" in tests.values())}


def fake_docker(monkeypatch, callback):
    monkeypatch.setattr(docker, "probe", lambda: {"available": True, "image_id": IMAGE_ID})
    monkeypatch.setattr(docker, "execute", callback)


def test_plan_real_snapshot(prior, tmp_path):
    report = workflow.make_plan(prior, Config(tmp_path), IGNORE)
    assert len(report["priorities"]) == 2
    assert {e["priority"] for e in report["priorities"].values()} == {"high", "critical"}
    assert [len(x["projection"]["remaining"]) for x in report["candidates"]] == [1, 1, 0]
    assert all(c["status"] == "unverified" for c in report["candidates"])
    assert not report["missing_baseline_wheels"]
    assert report["manual_review"][0]["status"] == "unverified"


def test_docker_absent_is_unverified(prior, tmp_path):
    report = verify(prior, Config(tmp_path))
    assert report["blockers"] == ["docker_unavailable"]
    assert report["summary"]["tested"] == 0
    assert report["recommendation"] is None and "tests" not in report["baseline"]
    assert report["tree_before"] == report["tree_after"]


def test_success_transcript_chooses_combination(prior, tmp_path, monkeypatch):
    calls = []
    snapshot = {p.name: p.read_bytes() for p in FOLDER.iterdir() if p.is_file()}

    def run(data, image_id, pins, check):
        assert image_id == IMAGE_ID
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            assert z.read("project/app.py") == snapshot["app.py"]
            assert z.read("project/test_app.py") == snapshot["test_app.py"]
            assert "tools/pytest-9.2.0-py3-none-any.whl" in z.namelist()
        calls.append(pins)
        return transcript(pins)

    fake_docker(monkeypatch, run)
    report = verify(prior, Config(tmp_path))
    assert len(calls) == 4
    assert report["summary"]["eligible"] == 3
    assert report["recommendation"]["candidate_id"] == "plan-03"
    assert not report["recommendation"]["remaining"]
    assert len(report["recommendation"]["resolved"]) == 2
    assert report["baseline"]["status"] == "tested"
    assert report["candidates"][0]["selection"] == "fewer_high_priority_fixes"
    assert report["tree_before"] == report["tree_after"] == digest(snapshot)
    assert snapshot == {p.name: p.read_bytes() for p in FOLDER.iterdir() if p.is_file()}


@pytest.mark.parametrize("failure", [
    "no_tests", "container_limit", "invalid_output", "pip_resolution_failed",
    "test_tools_unavailable", "phase_timeout", "dependency_conflict",
])
def test_baseline_failure_stops_candidates(prior, tmp_path, monkeypatch, failure):
    calls = []
    def fail(data, image_id, pins, check):
        calls.append(pins)
        return {"error": failure}
    fake_docker(monkeypatch, fail)
    result = verify(prior, Config(tmp_path))
    assert len(calls) == 1
    assert result["blockers"] == [failure]
    assert all(c["reasons"] == ["baseline_unverified"] for c in result["candidates"])
    assert result["recommendation"] is None


def test_regression_rejects_apparently_clean_combination(prior, tmp_path, monkeypatch):
    def run(data, image_id, pins, check):
        if pins["certifi"] == "2026.11.20" and pins["idna"] == "3.22":
            return transcript(pins, {"test_fixture.py::one": "failed", "test_fixture.py::two": "passed"})
        return transcript(pins)
    fake_docker(monkeypatch, run)
    r = verify(prior, Config(tmp_path))
    bad = r["candidates"][-1]
    assert bad["comparison"]["new_failures"] == ["test_fixture.py::one"]
    assert bad["status"] == "rejected" and bad["reasons"] == ["new_failures"]
    assert not bad["comparison"]["remaining"]
    assert r["recommendation"]["candidate_id"] != bad["id"]


def test_baseline_failures_are_separate(prior, tmp_path, monkeypatch):
    def run(data, image_id, pins, check):
        return transcript(pins, {"one": "passed", "two": "failed"})
    fake_docker(monkeypatch, run)
    r = verify(prior, Config(tmp_path))
    assert r["baseline"]["existing_failures"] == ["two"]
    assert r["recommendation"] and not r["candidates"][0]["comparison"]["new_failures"]


def test_new_dependency_advisory_is_rejected(prior, tmp_path, monkeypatch):
    def run(data, image_id, pins, check):
        extra = {"requests": "2.31.0"} if pins != {"certifi": "2026.5.20", "idna": "3.10"} else {}
        return transcript({**pins, **extra})
    fake_docker(monkeypatch, run)
    r = verify(prior, Config(tmp_path))
    assert not r["recommendation"]
    assert r["summary"]["rejected"] == 3
    assert "requests/CVE-2024-35195" in r["candidates"][0]["comparison"]["introduced"]


def test_changed_during_test_invalidates_result(prior, tmp_path, monkeypatch):
    source = tmp_path / "project"
    shutil.copytree(FOLDER, source)
    def run(data, image_id, pins, check):
        (source / "settings.json").write_text("{}")
        return transcript(pins)
    fake_docker(monkeypatch, run)
    r = verify(prior, Config(tmp_path), source)
    assert r["blockers"] == ["original_changed"]
    assert not r["original_unchanged"] and not r["recommendation"]
    assert not r["summary"]["eligible"]


@pytest.mark.parametrize("filename", ["app.py", "test_app.py", "requirements.txt"])
def test_modified_reupload_refused_before_execution(prior, tmp_path, filename, monkeypatch):
    source = tmp_path / "project"
    shutil.copytree(FOLDER, source)
    with (source / filename).open("ab") as f:
        f.write(b"\n# changed")
    fake_docker(monkeypatch, lambda *a: pytest.fail("Stale input executed"))
    with pytest.raises(InputError, match="changed"):
        verify(prior, Config(tmp_path), source)


def test_catalog_revision_guard(prior, tmp_path):
    modified = dict(prior, catalog={"revision": "different"})
    with pytest.raises(InputError, match="Catalog revision"):
        verify(modified, Config(tmp_path))


def test_missing_wheels(prior, tmp_path, monkeypatch):
    fake_docker(monkeypatch, lambda *a: pytest.fail("No baseline wheels available"))
    r = verify(prior, Config(tmp_path, wheelhouse=tmp_path))
    assert r["missing_baseline_wheels"] == ["certifi", "idna"]
    assert not r["recommendation"]
    assert r["blockers"] == ["missing_baseline_wheels"]
    assert all(not c["cached"] for item in r["candidates"] for c in item["changes"])


def test_missing_candidate_wheels_preserve_baseline(prior, tmp_path, monkeypatch):
    for name in ["idna-3.10-py3-none-any.whl", "certifi-2026.5.20-py3-none-any.whl"]:
        shutil.copyfile(DEFAULT_WHEELS / name, tmp_path / name)
    fake_docker(monkeypatch, lambda data, image_id, pins, check: transcript(pins))
    r = verify(prior, Config(tmp_path, wheelhouse=tmp_path))
    assert r["baseline"]["status"] == "tested"
    assert not r["recommendation"]
    assert all(c["reasons"] == ["missing_candidate_wheels"] for c in r["candidates"])


def test_parent_alternative_from_lock(tmp_path):
    store = Store(tmp_path)
    try:
        doc = scan(SAMPLES / "02-transitive", store, DEFAULT_DB)
    finally:
        store.engine.dispose()
    # Names simulate a wheel index only. No fabricated wheel ever goes to pip.
    (tmp_path / "requests-2.33.0-py3-none-any.whl").touch()
    plan = workflow.make_plan(doc, Config(tmp_path, wheelhouse=tmp_path), IGNORE)
    choice = next(c for row in plan["candidates"] for c in row["changes"]
                  if c["package"] == "requests" and "parent" in c["kind"])
    pins, released = workflow.environment_request(doc, plan["baseline_pins"], [choice])
    assert "urllib3" in released and "idna" in released
    assert pins == {"requests": "2.33.0"}


@pytest.mark.parametrize("changed,reason", [
    ({"a": "passed"}, "missing_tests"),
    ({"a": "passed", "b": "skipped"}, "new_skips"),
    ({"a": "passed", "b": "passed", "c": "passed"}, "extra_tests"),
    ({"a": "failed", "b": "passed"}, "new_failures"),
])
def test_compare_same_tests(changed, reason):
    baseline = {"installed": {"x": "1"}, "tests": outcomes({"a": "passed", "b": "passed"}, 0),
                "rescan": {"findings": {"x/id": {"severity_labels": ["HIGH"]}}}}
    candidate = {"installed": {"x": "2"}, "tests": outcomes(changed, int("failed" in changed.values())),
                 "rescan": {"findings": {}, "unevaluated_packages": []}}
    compare(baseline, candidate, {})
    assert candidate["status"] == "rejected" and reason in candidate["reasons"]


def test_malformed_sandbox_records_rejected():
    assert outcomes({}, 0) is None
    assert outcomes({"ok": "passed"}, 1) is None
    assert outcomes({"a": "bad"}, 0) is None
    assert environment({"wrong": "1.0"}, {"right": "1.0"}) is None
    assert environment({"a": "broken version"}, {}) is None
    assert environment({"a_b": "1", "a-b": "2"}, {}) is None


def test_lexicographic_priority_and_disruption():
    def candidate(name, changes, cost, high, total):
        return {"id": name, "status": "verified", "comparison": {
            "high_priority_resolved": ["h"] * high, "resolved": ["x"] * total,
            "environment_changes": {i: {} for i in range(changes)}, "change_cost": cost,
            "remaining": [],
        }}
    options = [candidate("a", 1, 100, 1, 1), candidate("b", 2, 2, 1, 3),
               candidate("c", 1, 1, 1, 1), candidate("d", 1, 1, 0, 5)]
    choice, engine = choose(options)
    assert choice["candidate_id"] == "c"
    assert options[1]["selection"] == "more_changes"
    assert engine in ("exact_enumeration", "ortools_cp_sat")
    assert choose([{"id": "failed", "status": "unverified"}])[0] is None


@pytest.mark.parametrize("name", ["../outside", "/absolute", ".env", "app/.env.local", "cert.key"])
def test_verification_rejects_unsafe_files(tmp_path, name):
    path = tmp_path / "sample.zip"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr(name, "x")
    with pytest.raises(InputError):
        collect(path, "archive", IGNORE)


def test_linked_zip_entry_refused(tmp_path):
    path = tmp_path / "sample.zip"
    entry = zipfile.ZipInfo("asset.dat")
    entry.create_system = 3
    entry.external_attr = (stat.S_IFLNK | 0o777) << 16
    with zipfile.ZipFile(path, "w") as z:
        z.writestr(entry, "outside")
    with pytest.raises(InputError):
        collect(path, "archive", IGNORE)


def test_docker_arguments_and_worker_syntax():
    import ast
    args = docker.command(["docker"], "r5-test", IMAGE_ID, {"idna": "3.22"})
    for required in ["--pull=never", "--network=none", "--read-only", "--cap-drop=ALL",
                     "--security-opt=no-new-privileges:true", "--user=65534:65534",
                     "--memory=1024m", "--pids-limit=96", "--cpus=1", "--rm"]:
        assert required in args
    assert all(x not in args for x in ("--mount", "-v", "--privileged"))
    tree = ast.parse(args[-1])
    driver = next(n.value.value for n in tree.body if isinstance(n, ast.Assign))
    ast.parse(driver)
    assert "pytest.main" in driver
    assert "--no-index" in args[-1] and "--only-binary=:all:" in args[-1]


@pytest.mark.anyio
async def test_http_round_trip_and_cleanup(tmp_path):
    async with session(Config(tmp_path)) as c:
        sid = await send(c, "project.zip", ARCHIVE.read_bytes())
        assert (await wait(c, sid))["status"] == "completed"
        url = API + "/" + sid
        assert len((await c.get(url + "/plan")).json()["candidates"]) == 3
        initial = (await c.get(url + "/result")).json()
        res = await c.post(url + "/verify", files={"file": ("project.zip", ARCHIVE.read_bytes())})
        assert res.status_code == 202
        job = res.json()["id"]
        assert (await wait(c, job))["status"] == "completed"
        check = API + "/" + job
        result = (await c.get(check + "/result")).json()
        assert result["source_scan_id"] == sid
        assert result["summary"]["decision"] == "unverified"
        assert "docker_unavailable" in result["blockers"]
        assert (await c.get(url + "/result")).json() == initial
        assert (await c.get(check + "/questions")).status_code == 409
        assert (await c.get(check + "/sbom")).status_code == 409
        assert "checking_revision" in (await c.get(check + "/events")).text
        assert not list((tmp_path / "pending").iterdir())
        assert (await c.post(url + "/verify", files={"file": ("x.txt", b"bad")})).status_code == 415
        assert (await c.post(url + "/verify/folder", json={"folder": ".."})).status_code == 422
    async with session(Config(tmp_path)) as c:
        assert (await c.get(check + "/result")).json() == result
        assert (await c.delete(check)).status_code == 200
        assert (await c.get(url + "/result")).status_code == 200


@pytest.mark.anyio
async def test_folder_missing_tests_and_scope(tmp_path):
    async with session(Config(tmp_path)) as c:
        req = {"folder": "05-context"}
        sid = (await c.post(API + "/folder", json=req)).json()["id"]
        await wait(c, sid)
        url = API + "/" + sid
        job = (await c.post(url + "/verify/folder", json=req)).json()["id"]
        await wait(c, job)
        result = (await c.get(API + "/" + job + "/result")).json()
        assert "no_tests" in result["blockers"] and not result["recommendation"]
        other = (await c.post(url + "/verify/folder", json={"folder": "06-source-change"})).json()["id"]
        assert "changed" in (await wait(c, other))["error"]


@pytest.mark.anyio
async def test_unpinned_is_never_guessed(tmp_path):
    async with session(Config(tmp_path)) as c:
        sid = await send(c, "requirements.txt", b"idna>=3")
        await wait(c, sid)
        assert (await c.get(API + "/" + sid + "/plan")).status_code == 422


def test_worker_never_uses_a_remote_context(monkeypatch):
    with monkeypatch.context() as patch:
        patch.setattr(shutil, "which", lambda name: "/opt/docker")
        patch.setenv("DOCKER_HOST", "tcp://untrusted.invalid:1234")
        patch.setenv("DOCKER_CONTEXT", "remote")
        patch.setenv("R5_DOCKER_HOST", "ssh://untrusted.invalid")
        # Get the original function without connecting to a daemon.
        assert ORIGINAL_PREFIX() is None
        patch.setenv("R5_DOCKER_HOST", "unix:///var/run/docker.sock")
        assert ORIGINAL_PREFIX()[-1] == "unix:///var/run/docker.sock"
        assert "DOCKER_HOST" not in docker.docker_env()
        assert "DOCKER_CONTEXT" not in docker.docker_env()


def test_probe_pins_local_image(monkeypatch):
    from types import SimpleNamespace
    monkeypatch.setattr(docker, "command_prefix", lambda: ["docker"])
    def inspect(args, **kw):
        assert args[:3] == ["docker", "image", "inspect"]
        return SimpleNamespace(returncode=0, stdout=("linux " + IMAGE_ID).encode())
    monkeypatch.setattr(docker.subprocess, "run", inspect)
    assert docker.probe()["image_id"] == IMAGE_ID


def test_unverified_if_install_mismatches(prior, tmp_path, monkeypatch):
    fake_docker(monkeypatch, lambda data, image, pins, check: transcript({"idna": "3.22"}))
    r = verify(prior, Config(tmp_path))
    assert r["blockers"] == ["installed_versions_mismatch"]
    assert not r["recommendation"]


def test_no_candidate_without_a_passing_baseline(prior, tmp_path, monkeypatch):
    fake_docker(monkeypatch, lambda data, image, pins, check: transcript(pins, {"one": "failed"}))
    r = verify(prior, Config(tmp_path))
    assert "no_passing_baseline_tests" in r["blockers"]
    assert r["recommendation"] is None


def test_asset_size_cap():
    from r5.remediation.snapshot import Project
    with pytest.raises(InputError):
        Project().add("huge.dat", 9 * 1024**2, lambda: None)


def test_conditional_specification_blocked(prior):
    import copy
    doc = copy.deepcopy(prior)
    doc["packages"][0]["evidence"][0]["marker"] = "sys_platform == 'win32'"
    project = collect(FOLDER, "folder", IGNORE)
    assert workflow.input_problem(doc, project, project.files) == "conditional_or_optional_dependencies"


def test_phase3_job_cancellation(tmp_path):
    from threading import Event
    from time import monotonic, sleep
    from r5.service import Service
    import r5.service as service_module
    start = Event()
    def stalled(original, source_id, config, path, kind, check, progress):
        start.set()
        deadline = monotonic() + 8
        while monotonic() < deadline:
            check()
            sleep(0.01)
        raise AssertionError("cancellation was not observed")
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(service_module, "verify", stalled)
        service = Service(Config(tmp_path))
        try:
            sid = service.submit("fixture.zip", "archive", io.BytesIO(ARCHIVE.read_bytes()),
                                 verification=("scan", {"analysis": {}}))["id"]
            assert start.wait(timeout=5)
            assert service.cancel(sid)
            deadline = monotonic() + 5
            while monotonic() < deadline and service.store.get(sid)["status"] != "cancelled":
                sleep(0.01)
            assert service.store.get(sid)["status"] == "cancelled"
            assert not list((tmp_path / "pending").iterdir())
        finally:
            service.close()


@pytest.mark.parametrize("constraint,version,allowed", [
    (">=3.12.1", "3.12.16", True),
    ("<3.12.1", "3.12.16", False),
    ("==3.12.*", "3.12.0", True),
    ("==arbitrary", "3.12.16", False),
])
def test_exact_container_python_requirements(tmp_path, constraint, version, allowed):
    from sandbox.worker import supports_python
    (tmp_path / "pyproject.toml").write_text(f'[project]\nrequires-python = "{constraint}"\n')
    assert supports_python(tmp_path, version) is allowed


def test_lock_python_restriction_is_also_checked(tmp_path):
    from sandbox.worker import supports_python
    (tmp_path / "pyproject.toml").write_text('[project]\nrequires-python = ">=3.11"\n')
    (tmp_path / "uv.lock").write_text('requires-python = ">=3.13"\n')
    assert not supports_python(tmp_path, "3.12.16")


def test_strict_demo_requires_all_four_named_tests(prior, tmp_path, monkeypatch):
    from tools.demo_phase3 import complete_demo
    tests = {"test_app.py::" + name: "passed" for name in (
        "test_ascii_domain", "test_whitespace", "test_international_domain",
        "test_local_certificate_data",
    )}
    fake_docker(monkeypatch, lambda data, image, pins, check: transcript(pins, tests))
    report = verify(prior, Config(tmp_path))
    assert complete_demo(report)
    report["baseline"]["tests"]["outcomes"]["test_app.py::test_local_certificate_data"] = "failed"
    assert not complete_demo(report)
