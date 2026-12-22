# Integrated Ultron X | Release verification

## Branding checks

The Ultron X build passed 223 automated checks on Linux x86-64 using Python 3.12, Node 24 and Chromium 158.

- [Backend and integration](ultron-x-python.txt) · 199 passed.
- [Frontend](ultron-x-frontend.txt) · 6 unit tests and 5 isolated prototype tests passed. Lint and production build passed.
- [Browser](ultron-x-browser.txt) · 11 passed, including the WebGL character and automatic travel.
- [Controlled comparisons](ultron-x-fixtures.txt) · 2 passed using recorded test inputs.

Additional checks covered the title and assistant at widths of 320, 390, 980, 1280 and 1920 pixels, local API titles, the deterministic assistant, PDF headings, report names and all five downloads against the ZIP contents. Native Windows, live Docker and Qwen were unavailable on this runner.

## Original integration measurements

The following measurements and logs predate the name change. Original package identifiers remain in those logs.

**19 December 2026 · Linux x86-64 · CPython 3.12.16 · Node 24.24.0 · Chromium 158 with SwiftShader**

The release candidate was extracted to a new path containing spaces. Setup used a fresh Python environment and the bundled wheels with the package index disabled. A separate locked frontend rebuild used the populated npm cache. Its dist files matched the included build byte for byte. Browser automation ran the production build using FastAPI on loopback with disposable history.

| Check | Observed | Evidence |
| --- | --- | --- |
| Baseline before integration | 187 passed, 9.45 s | [Original suite](baseline.txt) |
| Backend and integration | 199 passed, 9.63 s, warnings treated as errors | [Python suite](python.txt) |
| Package integrity | All 33 backend wheels and four demo wheels verified. Pip check passed. | [Installation](installation.txt) |
| Windows wheel resolution | Windows CPython 3.12 AMD64 offline dry run passed on Linux, including explicit colorama. | [Resolution only](windows-resolution.txt) |
| Frontend | Strict TypeScript, Vite and lint passed. Six current unit tests passed. Five isolated prototype tests passed separately. | [Frontend](frontend.txt) |
| Live FastAPI and Chromium | 11 passed, 51.9 s for the entire suite | [Browser](browser.txt) |
| Controlled Docker transcripts | Two UI checks passed for combined selection and regression rejection. No project tests ran in a container. | [Isolated fixtures](transcripts.txt) |
| Offline demo wheel resolution | Baseline, single changes and pair resolved in pip dry runs. Outcomes remain unverified. | [Wheel evidence](wheel-resolution.txt) |
| Static cache | Median cold 150.58 ms, repeated 2.96 ms and one edited scope 160.21 ms | [Cache benchmark](cache-benchmark.txt) |

## What the browser demonstrated

- ZIP and folder input, drag-and-drop, invalid archives, zero and one match, 45 matches in distinct scopes, pagination, search, event delivery and polling fallback.
- Sample 05 with all three classifications. The idna priority went medium → high → medium → high while the recorded advisory remained MEDIUM. Same-root source changes removed the previous call path without changing the manifest fingerprint.
- Saved answers, cancellation, history, demo reset, mismatched resubmission refusal, comparison linkage, stale comparison rejection and deterministic explanations.
- All five backend downloads plus the ZIP. JSON verification evidence agreed with the API result. VEX retained in_triage.
- Manual navigation, camera queue, map, Escape, reduced motion, compact view, desktop fallback, persistent WebGL canvas, character click and automatic archive travel without duplicate submissions.

## Timing boundary

The compact browser script ran 05 followed by 07 with staff access and external content. It reached a completed first review in **567 ms** and finished the fallback path in **2,918 ms**. The preceding tests had warmed the caches. Source worker durations were 13 ms and 8 ms. The verification job took 9 ms to report unavailability. The script waited zero seconds for human input. The browser log records this as UI_TIMING.

A separate [backend run](backend-timing.json) measured a first completed scan in 266 ms and a fallback run in 712 ms. Neither run loaded a model. Both explanations were deterministic. Docker was unavailable, no candidates were tested and no verified recommendation was issued. The original stayed unchanged.

**The full 40-second demo target remains unverified.** The two controlled transcript tests exercise the real selection and presentation code with synthetic container output. They cannot establish the actual results for samples 07 or 08. Native Windows execution, Docker Desktop, the real local Qwen model, optional Semgrep and OR-Tools were unavailable for this integrated run. The prior Windows backend observations in the handoff are historical. Repeat the live checks in [TESTING.md](../TESTING.md) on the demonstration laptop.
