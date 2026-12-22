# Phase 3 verification record

Tested on 19 December 2026 using Linux x86-64 and CPython 3.12.16. The input release was R5-Backend-Phase-2.1.zip. Its SHA-256 starts with b38aee3f80a1. The original [PRD](Ultron-X-PRD.pdf) and [Phase 2 measurements](RESULTS-PHASE2.md) are included.

## Observed results

| Check | Outcome |
| --- | --- |
| Before editing | 97 tests passed with the Phase 2.1 files. |
| Extended backend suite | 147 passed in 10.08 seconds with warnings treated as errors. Includes the original 97 tests and 50 new checks. |
| CPython TCP socket-pair fallback on Linux | 147 passed in 9.06 seconds, including the earlier Windows test correction. |
| Clean extraction | Installed using only the bundled wheels in a new virtual environment under a path containing spaces. All 29 backend and 4 demo wheel checksums matched. The backend passed pip check. A separate Windows x64 CPython 3.12 dependency dry run resolved on Linux. |
| Live local HTTP | All 7 sample ZIPs completed. Checked health, API schema, scan progress, results, component SBOM, context update, verification, deletion and temporary upload cleanup. The original Phase 2 example still matched the CLI output. |
| Strict demo with no Docker | Exited unsuccessfully as required. The ordinary demo displayed the missing Docker reason and kept all three plans unverified. |
| Offline pip resolution | Four dry runs resolved the exact requested versions using only local demo wheels. The Linux pytest tooling also resolved offline. |
| Application test reporter | Internal checks exercised a pass, failure, skip and empty collection using the bundled pytest tooling. No submitted project was run on the host. |
| Verification without Docker | The real API returned three unverified candidates, zero tested candidates and no recommendation. The original tree hashes matched. |

## Demo version comparison

These counts come from resolving the four proposed environments with pip in dry-run mode and looking up the resolved versions in the bundled OSV snapshot. The comparison uses the same snapshot revision, beginning 7a12332fc4c6. No application tests were executed in these four environments.

| Environment | certifi | idna | Remaining matches | Application tests |
| --- | --- | --- | ---: | --- |
| Baseline | 2026.5.20 | 3.10 | 2 | Unverified |
| Upgrade certifi | 2026.11.20 | 3.10 | 1 | Unverified |
| Upgrade idna | 2026.5.20 | 3.22 | 1 | Unverified |
| Upgrade both | 2026.11.20 | 3.22 | 0 | Unverified |

The [pip resolution output](example-phase3-resolution.json) and [actual unverified API report](example-phase3-unverified.json) can be reproduced using the [testing guide](../TESTING.md). No demo script uses them as inputs.

## Evidence still needed

A local Docker engine was unavailable in this environment. The container invocation, sample application tests under Docker and a real verified combined recommendation remain unconfirmed. The automated decision tests use controlled test doubles for container responses. They check how the backend handles regressions, disappearing tests, new advisories, failures and tie breaks. They do not replace a sandbox run.

OR-Tools was unavailable here. The deterministic exhaustive selection over the bounded shortlist was tested. Native Windows execution of this Phase 3 release, the optional CP-SAT path and the end-to-end timing targets remain open. The developer previously confirmed all Phase 2.1 tests passed on Windows.
