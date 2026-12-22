"""Additional cases for the recipient to run. All project snippets are inert data."""
from io import BytesIO
from zipfile import ZipFile

import pytest

from r5 import catalog, knowledge
from r5.engine import analyse
from r5.ingest import read_archive
from r5.store import Store


@pytest.fixture
def project(tmp_path):
    store = Store(tmp_path)

    def scan(code, pins="Brotli==1.1.0", **files):
        data = BytesIO()
        with ZipFile(data, "w") as z:
            z.writestr("requirements.txt", pins)
            z.writestr("main.py", code)
            for name, content in files.items():
                z.writestr(name, content)
        data.seek(0)
        bundle = read_archive(data, lambda: None)
        return analyse(bundle, catalog.DEFAULT_DB, store, lambda: None, lambda *args: None)

    yield scan
    store.engine.dispose()


def test_reviewed_supplement():
    assert len(knowledge.EXTRA) == 24
    assert knowledge.INFO["direct_rules"] == knowledge.INFO["base_direct_rules"] + len(knowledge.EXTRA)
    for key, rule in knowledge.EXTRA.items():
        assert key in knowledge.CONDITIONS and key in knowledge.FACTS
        assert "rule" not in knowledge.CONDITIONS[key]
        assert rule["mode"] in {"decoder", "rank_filter", "morph"}


@pytest.mark.parametrize("body", [
    "class Reader:\n def read(self, data):\n  return decode(data)\nReader().read(input())",
    "def select():\n return decode\nselect()(input())",
    "values = [decode(input()) for _ in [1]]",
])
def test_import_bridge_and_wrappers(project, body):
    result = project("from bridge import decode\n" + body,
                     **{"bridge.py": "from brotli import decompress as decode"})
    assert result["findings"]
    for row in result["findings"]:
        a = row["assessment"]
        assert a["classification"] == "reachable"
        assert a["call_path"][-1]["symbol"] == "brotli.decompress"
        assert a["input_origin"]["file"] == "main.py"


@pytest.mark.parametrize("expr", ["(brotli.decompress(x) for x in values)",
                                   "[brotli.decompress(x) for x in []]",
                                   "[brotli.decompress(x) for x in items if False]"])
def test_deferred_and_empty(project, expr):
    result = project("import brotli\nvalues = " + expr)
    assert result["summary"]["reachability"]["reachable"] == 0


@pytest.mark.parametrize("body,hit", [
    ("im = Image.open(src, formats=['BMP'])\nim.load()", True),
    ("Image.open(src, formats=['BMP']).load()", True),
    ("Image.open(src, formats=['BMP'])", False),
    ("Image.open(src).load()", False),
    ("Image.open(src, formats=['BMP','JPEG']).load()", False),
    ("im = Image.open(src, formats=['BMP'])\nim = Image.new('RGB', (2,2))\nim.load()", False),
    ("Image.new('RGB',(1,1)).save('copy.bmp')", False),
])
def test_decoder_needs_same_receiver(project, body, hit):
    result = project("from PIL import Image\n" + body, "Pillow==11.1.0")
    assessment = next(f["assessment"] for f in result["findings"]
                      if f["assessment"]["knowledge"].get("area") == "BMP decoding")
    assert assessment["classification"] == ("reachable" if hit else "unknown")
    assert bool(assessment.get("receiver_evidence")) == hit
    assert assessment["review_detail"]["rule_kind"] == "direct_only"


def test_scopes_and_annotation_precedence(project):
    result = project("import requests\nrequests.get(url, allow_redirects=False, stream=True)",
                     "requests==2.32.3\nurllib3==2.3.0\n    # via requests\ncertifi==2025.1.31",
                     **{"other/requirements.txt": "urllib3==2.3.0", "tests/test_unused.py": "pass"})
    items = {(p["scope"], p["name"]): p for p in result["packages"]}
    assert items[".", "urllib3"]["parent_evidence"][0]["kind"] == "annotation"
    assert items[".", "certifi"]["parent_evidence"][0]["kind"] == "release_metadata"
    assert not items["other", "urllib3"]["parent_evidence"]
    assert not result["edges"]
    assert items[".", "urllib3"]["relationship"] == "declared"
    coverage = result["analysis"]["coverage"]
    assert coverage["excluded_tests_or_setup"] == 1
    assert sum(coverage["unknown_reasons"].values()) == result["summary"]["reachability"]["unknown"]
    assert sum(coverage["rule_kinds"].values()) == len(result["findings"])


def test_settings_are_context_only(project):
    result = project("""import certifi, requests
def ca():
    return certifi.where()
with requests.Session() as client:
    client.trust_env = False
    with client.get(secret_url, verify=ca(), stream=True, allow_redirects=False) as response:
        response.raw.read(1024, decode_content=False)
""", "requests==2.32.3\ncertifi==2025.1.31\nurllib3==2.3.0")
    a = next(f["assessment"] for f in result["findings"] if f["package"] == "certifi")
    assert a["classification"] == "unknown"
    points = a["review_detail"]["related_calls"]
    assert any(p["options"].get("verify") == "certifi.where()" for p in points)
    assert any(p["options"].get("decode_content") is False for p in points)
    assert "secret_url" not in str(points)
