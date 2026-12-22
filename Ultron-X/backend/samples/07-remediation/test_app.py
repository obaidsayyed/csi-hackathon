"""Small functional checks for the disposable Docker project."""

from app import display_domain, has_local_bundle


def test_ascii_domain():
    assert display_domain("example.org") == "example.org"


def test_whitespace():
    assert display_domain("  example.org  ") == "example.org"


def test_international_domain():
    assert display_domain("bücher.example") == "xn--bcher-kva.example"


def test_local_certificate_data():
    assert has_local_bundle()
