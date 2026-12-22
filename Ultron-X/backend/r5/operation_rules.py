"""Supplementary, positive-only entry points for existing reviewed conditions.

Each row is tied to a specific (distribution, OSV source, operation area).
No package-wide, suffix, text or version heuristic may create a rule. A hit
identifies an API path only. Input layout, native code and runtime configuration
remain separate review conditions. See documentation/COVERAGE.md.
"""

from hashlib import sha256
import json


# Only an explicit single-format Image.open followed by this receiver operation.
# Some formats parse at open time. Missing load/seek evidence is inconclusive.
IMAGE_ROUTES = (
    ("24rc-8hj2-v98c", "BMP decoding", "BMP", "load"),
    ("462x-pgg6-55fp", "TIFF and EXIF input", "TIFF", "load"),
    ("c6hw-5grf-ff96", "TIFF and EXIF input", "TIFF", "load"),
    ("q45j-58j2-45rg", "TIFF and EXIF input", "TIFF", "load"),
    ("wqgw-9xfh-qf2g", "TIFF and EXIF input", "TIFF", "load"),
    ("5xm2-6676-qcp9", "PNG metadata and animation", "PNG", "load"),
    ("g4qv-2jxx-769h", "PNG metadata and animation", "PNG", "load"),
    ("65qm-jvmh-6pqg", "GIF frame processing", "GIF", "seek"),
    ("78g4-xqwv-q3g8", "JPEG 2000 input", "JPEG2000", "load"),
    ("vjc4-5qp5-m44j", "JPEG 2000 input", "JPEG2000", "load"),
    ("gg2r-wvfm-q9rx", "MSP input", "MSP", "load"),
    ("vx6w-vv9f-6gvg", "EPS rendering", "EPS", "load"),
    ("w889-685w-c8fh", "EPS rendering", "EPS", "load"),
    ("cfh3-3jmp-rvhc", "PSD input", "PSD", "load"),
    ("pwv6-vv43-88gr", "PSD input", "PSD", "load"),
    ("whj4-6x5x-4v2j", "FITS input", "FITS", "load"),
    ("62p4-gmf7-7g93", "McIDAS imagery", "MCIDAS", "load"),
    ("5x8w-8jj5-q52h", "FlashPix processing", "FPX", "load"),
    ("8g5g-8vmr-9782", "JPEG input", "JPEG", "load"),
    ("g842-9rc4-69pw", "Spider image input", "SPIDER", "seek"),
    ("9v9v-9qvf-h2hj", "Windows metafiles", "WMF", "load"),
)


def supplement(info, conditions):
    extra = {}

    def add(source, area, **rule):
        key = ("pillow", "GHSA-" + source)
        item = conditions.get(key)
        if item and item["area"] == area and "rule" not in item:
            extra[key] = rule

    for source, area, fmt, action in IMAGE_ROUTES:
        add(source, area, symbols=["PIL.Image.Image." + action], mode="decoder",
            argument="fp", format=fmt)
    for source in ("xj96-63gp-2gmr", "27h8-gf7j-v5hc"):
        add(source, "Rank filtering", symbols=["PIL.Image.Image.filter"],
            mode="rank_filter", argument="filter")
    add("58r4-6rv3-gfh8", "Morphology operations", symbols=["PIL.ImageMorph.MorphOp.apply"],
        mode="morph", argument="image")
    if extra:
        # Do not modify the underlying SQLite rows or the base rule registry.
        revision = json.dumps(sorted(extra.items()), sort_keys=True).encode()
        info.update(revision=info["revision"] + "." + sha256(revision).hexdigest()[:12],
                    base_direct_rules=info["direct_rules"], additional_rules=len(extra),
                    direct_rules=info["direct_rules"] + len(extra))
    return extra
