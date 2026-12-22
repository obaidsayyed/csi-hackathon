# Ultron X Spatial verification

20 December 2026 · Linux x86-64 · CPython 3.12.16 · Node 24.24.0 · npm 11.21.3 · Chromium 158.0.8127.0 with SwiftShader

## Automated checks

| Suite | Passed | Evidence |
| --- | ---: | --- |
| Python backend and integration | 241 | [Tests with warnings treated as errors](spatial/python.txt) |
| Frontend unit | 12 | [Model, scoring, session, motion and graph checks](spatial/frontend.txt) |
| Isolated legacy | 5 | [Archived implementation checks](spatial/frontend.txt) |
| Production UI with local FastAPI | 23 | [Playwright runs against the compiled build](spatial/browser.txt) |
| Controlled comparisons | 3 | [Test-only service transcripts](spatial/controlled.txt) |
| **Total** | **284** | Repeated runs counted once |

The 241 Python checks include all 187 original backend tests and 54 integration checks. The original application passed [240 checks before integration](spatial/baseline.txt). The new test checks World routes, the unknown-page response and fixed Docker settings. Some automated tests use controlled services. The comparison suite uses a separate test server to verify rankings and regression handling. It does not demonstrate real container execution.

## What was verified

- The compiled Studio and World share one scan and retain context. After changing access in both views, the downloaded review retained the final answer. Changing views during a delayed result request preserved the original upload and submitted one source scan and one explicitly requested verification. The browser also exercised all four direct World routes, Back, Forward, refresh, a single Studio WebGL canvas, the honeycomb in both directions, World travel, reduced motion and the compact interface.
- Each of the five Studio file downloads matched its HTTP response byte for byte. World checked the linked verification in JSON, PDF header, SARIF count, SBOM inventory, original VEX state and bundle contents.
- The two [static ZIPs](../examples/spatial-static/README.md) are independent inputs created for this release. The multi example returned 71 findings across five packages, with 1 reachable and 70 unknown. Studio exposed all 57 Pillow findings. Both Brotli findings remained unknown with package-call evidence. The table and both views were checked against the service, and downloaded JSON retained the complete findings array. The core example returned one reachable and one unknown finding. The original product-catalogue ZIPs were absent, so their earlier figures are historical.
- [Live local Ollama check](spatial/live-ollama.txt) used a separately installed regular qwen2.5:3b model and the extracted build. Studio requested preload, submitted 05-context, asked about priority and rendered the exact explanation returned by the backend. The same run checked the [390-pixel-wide dock and actions menu](spatial/mobile.png) and the inventory. The normal isolated browser run exercised deterministic fallback.
- The [offline Python setup](spatial/extracted-install.txt) and all Python tests ran from a new extraction under a path with spaces. The [Windows wheel dry run](spatial/win-resolution.txt) targeted CPython 3.12 win_amd64 on Linux and explicitly included colorama because environment markers follow the host. Both the [application wheels](spatial/wheel-integrity.txt) and [sandbox wheels](spatial/sandbox-wheels.txt) passed their recorded checksums.
- [Integrity checks](spatial/integrity.txt) record both database hashes, SQLite quick checks, the upstream comparison, compiled asset hashes and checks for prototype markers. [npm ci](spatial/npm-ci.txt) used an already populated local cache. [A second production build](spatial/locked-rebuild.txt) reproduced dist byte for byte. Type checking, lint and formatting passed. npm reported upstream deprecation warnings. Dependency upgrades were outside the integration scope.

## Limits

- Native Windows startup, a physical GPU, optional Semgrep and live Docker remain unverified here. The running backend returned docker_unavailable. The UI left verification unverified and showed no winning plan. No Docker image or model weights are included. See [Windows preparation](../QUICK_START_WINDOWS.md) and the [acceptance procedure](../TESTING.md).
- The compact browser script recorded 616 ms to the first review and 3909 ms for the partial workflow on this host. It executed zero Docker candidates. The full 40-second demonstration target remains unverified.
- The graph shows up to 38 package nodes. The full inventory and findings remain searchable. Static call paths cannot establish runtime exploitability. Bookmarks and tile selection support inspection. The backend controls the candidate set and never applies edits to the original project.

## Previous releases

[Reachability release](REACHABILITY.md) · [Dual release](DUAL.md) · [Earlier integration](PREVIOUS.md). Logs and screenshots outside the spatial directory refer to earlier releases.
