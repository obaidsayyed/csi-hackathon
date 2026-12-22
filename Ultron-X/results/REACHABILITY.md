# Ultron X source evidence verification

20 December 2026. Tested on Linux x86-64 with CPython 3.12.16, Node 24.24.0 and Chromium 158.0.8127.0. Historical evidence from the Reachability archive before Spatial integration. The [preceding release](DUAL.md) has separate logs.

## Catalogue comparison

The same two project archives were passed through the original dual-interface engine and the updated engine with fresh history. The package inventory, finding IDs, source and manifest fingerprints, threat fields, published fixes, priority and reachability results matched across both runs. The original PyPI, KEV and EPSS database is byte-identical. The new database contains metadata and rules. It adds no advisory matches.

| Input | Findings | Findings with a function rule before | After | Reachable | Unknown |
| --- | ---: | ---: | ---: | ---: | ---: |
| product-catalogue.zip | 71 | 1 | 22 | 1 | 70 |
| product-catalogue-core.zip | 2 | 1 | 1 | 1 | 1 |

In the full project, the worker parsed 20 application files and excluded 18 Python test or setup files. It traced the idna call. Of the 70 unknown findings, 62 share evidence of a package call. These cover Pillow (57), Requests (2), Brotli (2) and certifi (1). The eight urllib3 findings had no direct import in the analysed files. Indirect use is still possible. The smaller project had a certifi package call and a reachable idna path.

The full scan still has eight critical, 43 high and 20 medium priorities. The worker recorded limits involving dynamic dispatch, deferred calls, local resolution, loops, comprehensions, unsupported statements and exception handling. None of the 70 unknowns was automatically reclassified as safe. An observed call to a package cannot establish that every advisory in it applies at runtime.

- [Before](before.json) and [after](after.json) contain input hashes and single-run elapsed times for local ZIP parsing and analysis. These exclude browser and sandbox time and do not measure a speedup.
- [Browser upload](catalogue-browser.txt), [overview](catalogue-overview.png) and [finding detail](catalogue-detail.png) came from the compiled application started from the extracted build. The browser checked the full catalogue, selected the package-call group, searched for brotli.compress and checked both results. The no-direct-import filter returned eight rows. No external page requests or JavaScript errors were observed.
- The reference catalogue projects were scanned as data. They were never installed or executed. The original eight application examples remain bundled.

## Automated checks

| Suite | Passed | Evidence |
| --- | ---: | --- |
| Python backend and integration | 240 | [Clean extraction](source-python.txt) |
| Frontend units including motion and evidence filters | 9 | [Formatting, lint, units and production build](source-frontend.txt) |
| Isolated legacy frontend units | 5 | [Legacy checks](source-frontend.txt) |
| Chromium with the local application | 17 | [Browser checks](source-browser.txt) |
| Chromium with controlled verification responses | 3 | [Controlled comparisons](source-controlled.txt) |

All 274 checks passed. This count includes controlled service responses and excludes repeated runs. The existing tests were preserved. The new Python checks cover all 31 additional rules against the shipped snapshot, including matching calls, imports without calls and local names that shadow installed packages. They also cover format restrictions, aliases, competing distributions, missing data, excluded tests, scope boundaries, source changes and report output.

A fresh extraction into a directory with spaces used a new environment and [offline installation](source-install.txt). The [installation checks](source-install-checks.txt) cover dependency consistency, wheel checksums, a Windows target resolution dry run on Linux and a byte-for-byte database rebuild. See [database metadata](source-database.json) and [sandbox wheel resolution](source-sandbox-wheels.json). The clean extraction preceded inclusion of this documentation and the test logs. The final archive was compared with the tested application files.

Native Windows startup, live Docker verification, live Ollama inference and optional Semgrep were unavailable here. The browser suite exercised the Docker-unavailable state and deterministic explanations. The separate controlled comparisons use test-only transcripts. They do not establish that a new package combination will pass. Use the [acceptance guide](../TESTING.md) for the live checks.
