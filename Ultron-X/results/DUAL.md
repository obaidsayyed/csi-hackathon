# Ultron X dual interface verification

20 December 2026 IST. Linux x86-64, Python 3.12.16, Node 24.24.0 and Chromium 158.0.8127.0. The build and all five suites passed. Counts include test doubles and the legacy test suite, detailed below. Repeated checks on the extracted copy are counted once.

| Suite | Passed | Evidence |
| --- | ---: | --- |
| Python backend, integration and policy | 212 | [pytest output](dual-python.txt) |
| Frontend including island motion | 7 | [Lint, formatting, tests and production build](dual-frontend.txt) |
| Retired prototype model, isolated from the app | 5 | [Legacy unit tests](dual-frontend.txt) |
| Playwright with the local service | 16 | [Browser checks](dual-browser.txt) |
| Playwright with controlled sandbox responses | 3 | [Controlled comparisons](dual-controlled.txt) |

## What ran

- The 187 original backend tests are unchanged. Earlier HTTP checks still run. New coverage includes alias resolution, missing scores, score age, platform exclusions, feed refresh rollback, three ranking policies and the KEV sample. The Python suite includes controlled service responses.
- Browser tests used the compiled frontend and a real local FastAPI server. They exercised upload, context changes across views, shared scan IDs, saved answers, the keyboard palette, theme, KEV filter, downloads, original evidence, motion and compact controls. The Docker-unavailable path returned an unverified outcome.
- The comparison suite used the separate test server. With the controlled 07-remediation transcript and default context, Balanced chose plan-03, Minimum change chose plan-01 and Maximum coverage chose plan-03. These are regression expectations for that transcript. Actual recommendations depend on the submitted project, assumptions, installed packages, tests and rescans.
- The [clean installation log](dual-install.txt) covers the application archive before these result files were included. The test extracted to a path containing spaces, used a new Python environment, installed from the bundled wheels offline, checked wheel hashes, ran all 212 Python checks again, launched the application and matched all served UI assets byte for byte. The final package was rechecked after adding this evidence.
- The [Windows dependency dry run](dual-win-resolution.txt) checked CPython 3.12 win_amd64 wheel resolution on Linux with the Windows-only colorama dependency included. A native Windows launch was not performed here.
- SQLite integrity and both source feed hashes matched. The snapshot includes 26,695 OSV records, 1,861 KEV entries and 430,779 EPSS scores. The original test, sample, sandbox, rule and wheel files matched the earlier Ultron-X package byte for byte.

## Limits and reproducibility

Docker and Ollama were unavailable. No live container test or live Qwen inference is claimed. The real [CLI run](dual-demo.txt) used deterministic explanations. The [timing record](local-run/timing.json) shows zero tested candidates and an unverified decision. The first completed source scan took 188 ms on this host. The full Docker and model benchmark remains open. Follow [the test guide](../TESTING.md) for the prepared Windows machine.

The CLI uses the original API default of Minimum change. [Source findings](local-run/coverage/review.json), the [07 review](local-run/07-remediation/review.json) and their sibling exports are actual generated evidence. The live interface never reads this directory. The [earlier release results](PREVIOUS.md) are historical.
