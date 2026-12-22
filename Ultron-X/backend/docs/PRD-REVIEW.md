# Phase 2.1 review against the approved MVP

This historical review was written at Phase 2.1. The developer subsequently confirmed the Windows tests passed. See the [Phase 3 implementation](PHASE3.md) and [current results](RESULTS.md) for the latest status.

The [original PRD v1.0](Ultron-X-PRD.pdf) covers the entire product. This review distinguishes the demonstrated Phase 2 functionality from work still required for the MVP.

## What the Windows demo showed

| PRD requirement | Evidence | Assessment |
| --- | --- | --- |
| Three distinct reachability outcomes | The first scan labelled idna reachable, PyYAML no path found and Requests unknown. | Demonstrated for the supplied sample. |
| Evidence tied to findings | The idna path starts at app.py line 11, calls preview on line 12, enters display_name via line 8 and reaches the API at formatting.py line 5. The input originates at app.py line 7. | Demonstrated. The input's origin does not establish who controls its contents. |
| Context changes priority while advisory severity stays separate | Public access raised the example from medium to high. Staff access returned it to medium. Outside content raised it to high again. The advisory label stayed MEDIUM. | Demonstrated. Staff access alone offers no basis for going below the advisory baseline. |
| Keep an alert when the affected function is unknown | The Requests match stays in the results with a no_mapping reason. | Demonstrated. |
| Recheck source changes with unchanged dependencies | The second scan had an identical manifest, changed Python fingerprint and one manifest cache hit. The previous path disappeared. | Demonstrated. This says nothing about whether an application change is a verified fix. |

The demo submits prepared context answers through the actual API. Swagger also permits manual edits. The received timings of 344 ms and 328 ms measure scan worker time only. The five second initial result and forty second full demo targets still need end-to-end measurement on the presentation laptop.

## Coverage and remaining work

- **Advisory and function coverage.** The snapshot has 26,695 records. The smaller mapping set contains 13 advisories across four packages. A catalog version match alone cannot establish a call path. See [supported APIs](PHASE2.md). Expanding coverage needs source-backed mappings and positive, negative and ambiguous tests for each new rule.
- **Static analysis.** The default scanner uses AST and NetworkX with bundled input patterns. The independent Semgrep executable is optional and has not been verified here. Dynamic Python behavior and unobserved dependency internals can leave a finding unknown.
- **Review ordering.** Ultron X computes a review priority for each finding. The response retains inventory order. A prioritized view should order by the review priority while keeping unknown and unrated findings accessible.
- **Early evidence and caching.** Worker events currently stream stages and aggregate counts. Detailed findings arrive on completion. Parsed manifests are cached, but mapped source scopes are reanalysed. Per-file incremental analysis and early individual finding delivery remain incomplete.
- **Snapshot dates.** Completed results include catalog.built_utc and catalog.latest_record_modified. Surface the date in the eventual review interface.
- **Next phase.** Use isolated copies for baseline, single-candidate and combined-candidate tests. Record remaining alerts and regressions. Missing packages, tests or isolation must result in an unverified recommendation. Never run uploaded tests on the host.
- **Later delivery.** Keep the existing JSON and component SBOM. Complete local explanations, PDF, SARIF, VEX, the interface, and final offline benchmarks in the planned later work.

## Decision

The Windows failure was in test setup. Retest the corrected suite on Windows before recording a native pass. The sample satisfies the two Phase 2 demonstration criteria for classifications and context. The complete MVP still needs the remaining features above.
