# Phase 4 verification record

Measured on 19 December 2026 using CPython 3.12.16 on Linux x86-64. This release starts from the supplied Ultron X Backend Phase 3 archive with SHA-256 beginning 5dff52d74180. The [original PRD](Ultron-X-PRD.pdf), [prior results](RESULTS-PHASE3.md) and [reproduction steps](../TESTING.md) are included.

## What ran

| Check | Evidence |
| --- | --- |
| Baseline before changes | All 147 Phase 3 checks passed. |
| Expanded automated suite | 187 passed, including all earlier tests unchanged and 40 new checks. Warnings were treated as errors. |
| Socket compatibility | 187 passed on Linux with CPython's TCP socket-pair fallback. This is a compatibility exercise. Native Windows Phase 4 execution remains open. |
| Dependency setup | Installed from the bundled wheels in a fresh virtual environment under a path containing spaces. Verified all 33 backend wheels and all four sandbox wheels. Pip dependency checking passed. A separate Windows x64 Python 3.12 dry run resolved the requirements. |
| API and exports | Ran local Uvicorn and submitted the eight sample archives. Checked events, context, exports, deletion, the original CLI example and the unavailable-sandbox branch. |
| Interoperability | Nine sets of SARIF, CycloneDX inventory and CycloneDX VEX were validated against the [OASIS SARIF 2.1.0 schema](https://github.com/oasis-tcs/sarif-spec/blob/main/sarif-2.1/schema/sarif-schema-2.1.0.json) and the [CycloneDX 1.5 schema](https://github.com/CycloneDX/specification/blob/1.5/schema/bom-1.5.schema.json). These covered all samples and a linked verification report. Opened the PDFs with a strict parser and visually checked rendered pages. |
| Local model | Ran the regular qwen2.5:3b model with Ollama 0.40.24, CPU inference, loopback only and cloud features disabled. Verified tag detection, empty-request preload, an explanation of priority and a second explanation of the comparison. The model was used for both responses. |
| Failure handling | Tested the deterministic path with no local service. Malformed and contradictory model output, timeouts and attempts to redirect were also checked using controlled transport responses. Missing Docker yielded zero tested candidates and no verified recommendation. Strict verification exited unsuccessfully as intended. |

## Measurements

In one Linux run with real CPU inference, model loading took 14.628 seconds. The first completed scan took 311 ms. The timed demo with two explanations and two report sets took 26.452 seconds, or 41.079 seconds including preloading. Docker was unavailable. These timings exclude all actual sandbox runs and cannot certify the complete demo target. The optional preloading step records its own time. Earlier cold-start trials reached a shorter timeout, so the release includes explicit preloading and a bounded fallback.

The [static benchmark output](example-phase4-benchmark.json) records three rounds on two small directories. Median static processing took 249.20 ms cold, 3.57 ms unchanged, and 224.49 ms with one directory changed. Both unchanged scopes were reused. After the edit one was reused and the count of reachable findings dropped from two to one. These timings do not estimate model, HTTP, test or large-repository performance.

## What remains open

The developer's earlier Windows Phase 3 output reported a 688 ms initial scan, four passes per environment, two original version matches, one remaining after each single upgrade and zero after both. The combined plan was selected and the original files were unchanged. That run took 16.734 seconds. It did not include the Phase 4 workflow.

The Phase 3 sandbox, comparison code and demo wheels remain unchanged. No Docker daemon was available for this Phase 4 build. No submitted application tests ran on the host. The live Windows Phase 4 comparison, the new regression sample under Docker, the joint Ollama and Docker timing, and optional Semgrep and OR-Tools runs are still unconfirmed. The two controlled comparison scenarios in the test suite exercise reporting logic only. Run the strict commands in the [Phase 4 guide](PHASE4.md) for measured acceptance on the presentation machine.
