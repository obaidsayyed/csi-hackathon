"""Reviewed API entry points. Apply only after the catalog confirms a version match."""

from dataclasses import asdict, dataclass

from packaging.specifiers import SpecifierSet

REVISION = "2026-12-19.1"


@dataclass(frozen=True)
class Mapping:
    package: str
    advisory: str
    versions: str
    symbols: tuple[str, ...]
    reference: str
    condition: str
    platform: str | None = None


def reviewed():
    for cve, versions, ghsa in [
        ("2024-3651", ">=2,<3.7", "jjg7-2v4v-x38h"),
        # Limit the direct encode() mapping to releases before the 3.14 change.
        ("2026-45409", ">=2,<3.14", "65pc-fj4g-8rjx"),
    ]:
        yield Mapping(
            "idna", "CVE-" + cve, versions, ("idna.encode", "idna.core.encode"),
            "https://github.com/kjd/idna/security/advisories/GHSA-" + ghsa,
            "Input size and any validation before domain conversion require review.",
        )
    for cve, upper, ghsa in [
        ("2020-1747", "5.3.1", "6757-jp84-gxfx"),
        ("2020-14343", "5.4", "8q59-q68h-6hv4"),
    ]:
        yield Mapping(
            "pyyaml", "CVE-" + cve, ">=5.1,<" + upper,
            ("yaml.full_load", "yaml.FullLoader", "yaml.load"),
            "https://github.com/advisories/GHSA-" + ghsa,
            "Review the origin of YAML content. For yaml.load only explicit FullLoader qualifies.",
        )
    for cve, upper, ghsa, platform in [
        ("2024-49766", "3.0.6", "f9vj-2wh5-fj8j", "windows_pre311"),
        ("2025-66221", "3.1.4", "hgf8-39gv-g3f2", "windows"),
        ("2026-21860", "3.1.5", "87hc-h4r5-73f7", "windows"),
        ("2026-27199", "3.1.6", "29vq-49wr-vm6x", "windows"),
        ("2026-102598", "3.1.9", "g6x2-hccm-hh4m", "windows_ntfs"),
    ]:
        yield Mapping(
            "werkzeug", "CVE-" + cve, ">=2.1,<" + upper,
            ("werkzeug.security.safe_join",),
            "https://github.com/pallets/werkzeug/security/advisories/GHSA-" + ghsa,
            "Review the target platform and subsequent use of the joined path.", platform,
        )
    for cve, date, symbol in [
        ("2024-53907", "dec/04", "strip_tags"),
        ("2024-38875", "jul/09", "urlize"),
        ("2024-41990", "aug/06", "urlize"),
        ("2024-45230", "sep/03", "urlize"),
    ]:
        yield Mapping(
            "django", "CVE-" + cve, ">=4.2,<5.2", ("django.utils.html." + symbol,),
            "https://www.djangoproject.com/weblog/2024/" + date + "/security-releases/",
            "Review input length and origin. Template execution is outside Python call coverage.",
        )


MAPPINGS = {(m.package, m.advisory): m for m in reviewed()}


def lookup(finding):
    matches = [
        MAPPINGS[finding["package"], identifier]
        for identifier in finding["identifiers"]
        if (finding["package"], identifier) in MAPPINGS
    ]
    if len(matches) != 1:
        return None
    mapping = matches[0]
    if not SpecifierSet(mapping.versions).contains(finding["version"]):
        return None
    return asdict(mapping)
