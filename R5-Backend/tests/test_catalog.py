import json
import zipfile
from contextlib import closing

import pytest

from r5.catalog import affected, connect, lookup, metadata
from r5.update import build


@pytest.mark.parametrize(
    "version,want",
    [
        ("0.3", True),
        ("1.0rc1", True),
        ("1.0.0", False),
        ("1.1", False),
        ("2.0", True),
        ("2.1", True),
        ("2.1.post1", False),
        ("3", False),
    ],
)
def test_boundaries(version, want):
    events = [
        ["introduced", "0"],
        ["fixed", "1"],
        ["introduced", "2.0"],
        ["last_affected", "2.1"],
    ]
    assert affected(version, {"ranges": [events], "versions": ["0.4"]}) is want


def test_explicit():
    assert affected("2.0", {"ranges": [], "versions": ["2.0.0"]})
    assert affected("2", {"ranges": [], "versions": ["1"]}) is False
    assert affected("2", {"ranges": [], "versions": []}) is None


def fixture(path):
    record = {
        "id": "EXAMPLE-1",
        "aliases": ["CVE-2099-1234"],
        "modified": "2025-12-01T00:00:00Z",
        "affected": [
            {
                "package": {"name": "Example_Test", "ecosystem": "PyPI"},
                "ranges": [
                    {
                        "type": "ECOSYSTEM",
                        "events": [{"introduced": "0"}, {"fixed": "2.0"}],
                    }
                ],
            }
        ],
    }
    with zipfile.ZipFile(path, "w") as z:
        for i, d in enumerate(
            [
                record,
                dict(record, id="EXAMPLE-2"),
                dict(record, id="OLD", withdrawn="2025-01-01T00:00:00Z"),
                dict(record, id="OTHER", affected=[{"package": {"ecosystem": "npm"}}]),
            ]
        ):
            z.writestr(f"{i}.json", json.dumps(d))


def test_atomic_import_enrichment_and_aliases(tmp_path):
    path = tmp_path / "input.zip"
    fixture(path)
    epss = tmp_path / "e.csv"
    epss.write_text("#date\ncve,epss,percentile\nCVE-2099-1234,0.1,0.2\n")
    kev = tmp_path / "k.json"
    kev.write_text('{"vulnerabilities":[{"cveID":"CVE-2099-1234"}]}')
    nvd = tmp_path / "n.json"
    nvd.write_text(
        '{"vulnerabilities":[{"cve":{"id":"CVE-2099-1234","vulnStatus":"Example"}}]}'
    )
    dbfile = tmp_path / "catalog"
    info = build(path, dbfile, [("epss", epss), ("kev", kev), ("nvd", nvd)])
    assert info["records"] == 2 and info["withdrawn_skipped"] == 1
    with closing(connect(dbfile)) as db:
        found, missing = lookup(db, "example-test", "1")
        assert len(found) == 1 and not missing
        assert found[0]["published_fixes"] == ["2.0"]
        assert sorted(found[0]["identifiers"]) == [
            "CVE-2099-1234",
            "EXAMPLE-1",
            "EXAMPLE-2",
        ]
        ext = found[0]["context"]["CVE-2099-1234"]
        assert (
            ext["kev"]["listed"]
            and ext["epss"] == 0.1
            and ext["nvd"]["status"] == "Example"
        )
        assert not lookup(db, "example-test", "2")[0]
    with pytest.raises(ValueError):
        build(path, dbfile, minimum=50)
    assert metadata(dbfile) == info
