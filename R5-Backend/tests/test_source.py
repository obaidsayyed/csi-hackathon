"""Fine-grained call resolution cases. All inputs below are inert strings."""

from base64 import b64encode

import pytest

from r5.analysis_runner import input_rules
from r5.mappings import MAPPINGS
from r5.source import Scope


def check_source(code, **other):
    files = {"app.py": code, **other}
    targets = {s for m in MAPPINGS.values() for s in m.symbols}
    result = Scope(targets, input_rules()).analyse([
        (name, name, b64encode(text.encode())) for name, text in files.items()
    ])
    return result


@pytest.mark.parametrize("source", [
    "import idna\nidna.encode(input())",
    "from idna import encode as fn\nfn(input().strip())",
    "from idna import encode\nf = encode\nf(s=input())",
    "import idna as lib\nname=input()\nlib.encode(name)",
    "import idna\ndef read():\n return input()\nidna.encode(read())",
    "import idna\nif '__main__' == __name__:\n idna.encode(input())",
    "import idna\nif True:\n idna.encode(input())",
    "def run():\n from idna import encode\n encode(input())\nrun()",
])
def test_import_styles_and_possible_input(source):
    hit = check_source(source)["hits"]["idna.encode"]
    assert hit["input_origin"]["kind"] == "r5.input.input"
    assert hit["call_path"][-1]["kind"] == "affected_call"


@pytest.mark.parametrize("source", [
    "import idna\ndef unused():\n return idna.encode(input())\nprint(1)",
    "import idna\nif False:\n idna.encode(input())",
    "import idna\nFalse and idna.encode(input())",
    "import idna\nTrue or idna.encode(input())",
    "import idna\nx = idna.encode('x') if False else 1",
    "import idna\ndef run():\n return 1\n idna.encode(input())\nrun()",
    "import idna\ndef run(idna):\n return idna.encode(input())\nrun('a')",
    "import idna\nidna = object()\nidna.encode('x')",
    "import idna\nidna.encode = print\nidna.encode('x')",
    "import idna\nasync def deferred():\n idna.encode(input())\ndeferred()",
    "import idna\ndef gen():\n yield idna.encode(input())\ngen()",
    "from elsewhere import encode\nencode(input())",
    "import idna\ngetattr(idna, input())('name')",
    "import idna\ndef run(x):\n idna.encode(x)\nrun()",
    "import idna\ntext = 'idna.encode(input())'",
])
def test_avoid_unsupported_positive_claims(source):
    assert not check_source(source)["hits"]


def test_shadowed_module_and_dynamic_call():
    report = check_source("import idna\nidna.encode(input())", **{"idna.py": "def encode(x): return x"})
    assert report["uncertain_modules"] == ["idna"] and not report["hits"]
    report = check_source("import idna\ngetattr(idna, input())('name')")
    assert "dynamic_call" in {x["code"] for x in report["limitations"]}


def test_unrelated_input_and_separate_call_sites():
    code = ("import idna\ndef wrap(name, option):\n return idna.encode(name, strict=option)\n"
            "wrap('example.org', input())\n")
    assert check_source(code)["hits"]["idna.encode"]["input_origin"] is None
    hit = check_source(code + "wrap(input(), True)")["hits"]["idna.encode"]
    assert hit["input_origin"]["line"] == hit["call_path"][1]["line"] == 5
    assert hit["observations"] == 2


def test_input_overwritten_and_duplicate_symbol():
    assert check_source("import idna\nx=input()\nx='a'\nidna.encode(x)")["hits"]["idna.encode"]["input_origin"] is None
    assert check_source("def input(): return 'a'\nimport idna\nidna.encode(input())")["hits"]["idna.encode"]["input_origin"] is None


def test_flask_route_and_no_unbound_route():
    source = ("from flask import request as req, Flask\nimport idna\napp = Flask(__name__)\n"
              "@app.route('/')\ndef display():\n return idna.encode(req.args.get('domain'))")
    hit = check_source(source)["hits"]["idna.encode"]
    assert hit["call_path"][0]["kind"] == "route"
    assert hit["input_origin"]["kind"] == "r5.input.flask-request-args-get"
    assert not check_source(source.replace("Flask(__name__)", "object()"))["hits"]


def test_async_route_and_awaited_function():
    source = ("from fastapi import FastAPI\nimport idna\napi=FastAPI()\n"
              "async def show(a): return idna.encode(a)\n"
              "@api.get('/')\nasync def index(domain: str): return await show(domain)")
    hit = check_source(source)["hits"]["idna.encode"]
    assert hit["input_origin"]["kind"] == "possible_route_parameter"
    assert [x["symbol"] for x in hit["call_path"]] == ["app.index", "app.show", "idna.encode"]


def test_loader_condition_and_unrelated_safe_loader():
    prefix = "import yaml\n"
    assert not check_source(prefix + "yaml.safe_load(input())")["hits"]
    assert not check_source(prefix + "yaml.load(input(), Loader=yaml.SafeLoader)")["hits"]
    assert check_source(prefix + "yaml.load(input(), Loader=select())")["uncertain_modules"] == ["yaml"]
    assert check_source(prefix + "yaml.load(input(), Loader=yaml.FullLoader)")["hits"]["yaml.load"]


def test_recursion_bound_and_test_exclusion():
    report = check_source("def f(): f()\nf()", **{
        "tests/test_module.py": "import idna\nidna.encode('example')",
        "setup.py": "import idna\nidna.encode('example')",
    })
    assert report["excluded_tests_or_setup"] == 2
    assert report["limitations"][0]["code"] == "recursion_or_depth"
    assert not report["hits"]


def test_data_argument_positions():
    code = "from werkzeug.security import safe_join\nsafe_join(input(), 'folder')"
    assert check_source(code)["hits"]["werkzeug.security.safe_join"]["input_origin"] is None
    code = "from django.utils.html import strip_tags\nstrip_tags(input())"
    assert check_source(code)["hits"]["django.utils.html.strip_tags"]["input_origin"]
