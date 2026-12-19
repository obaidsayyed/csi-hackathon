"""Check that a dependency change preserves a directory's stored domain keys."""

from app import directory_key, has_local_bundle


def test_existing_directory_key():
    # The legacy dataset was indexed with transitional name processing.
    assert directory_key("faß.example") == "fass.example"


def test_normalisation():
    assert directory_key("  Example.ORG  ") == "example.org"


def test_international_domain():
    assert directory_key("bücher.example") == "xn--bcher-kva.example"


def test_local_certificate_data():
    assert has_local_bundle()
