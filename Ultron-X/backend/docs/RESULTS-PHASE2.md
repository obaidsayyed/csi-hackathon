# Phase 2.1 verification

The Phase 2.1 package updates the tests and documentation. The runtime remains at 0.2.0.

| Run | Result |
| --- | --- |
| Original Phase 2 on Windows, reported by the developer | 92 passed and 3 failed. All failed at the same socket guard during asynchronous startup. |
| Original tests on Linux with CPython 3.12's TCP socket pair fallback | Reproduced the same three assertions and the secondary missing _ssock warning. |
| Same three tests after the fixture correction | 3 passed. |
| Complete corrected suite on Linux with the TCP fallback | 97 passed in 5.71 seconds with warnings treated as errors. |
| Complete corrected suite on standard Linux | 97 passed in 7.19 seconds with warnings treated as errors. |
| Original Windows demo, reported by the developer | Workers took 344 ms and 328 ms. The three expected classes, context changes and source-only comparison were present. |

The original fixture replaced socket.connect before the AnyIO test runner created its internal wakeup sockets. The [async fixture](https://anyio.readthedocs.io/en/stable/testing.html#asynchronous-fixtures) now installs the guard after loop creation and removes it before teardown. Two new regression tests verify both synchronous and asynchronous coverage. They exercise connect and connect_ex against loopback and a documentation address on a closed socket. No tests were skipped or marked as expected failures.

A Linux run with CPython's TCP fallback exercises the relevant setup behavior. Native Windows verification of the corrected test suite is still pending. The pairing check can be repeated on Linux CPython 3.12 in the activated environment.

```bash
python -c "import socket, pytest; socket.socketpair = socket._fallback_socketpair; raise SystemExit(pytest.main(['-q', '-W', 'error', 'tests']))"
```

# Previous Phase 2 verification

Checked on 19 December 2026 under Linux x86-64, CPython 3.12.16, with advisory revision 7a12332fc4c6. These measurements describe this build machine. They do not predict performance on a presentation laptop.

## Offline release checks

| Check | Observed result |
| --- | --- |
| Phase 1.1 baseline before edits | 42 passed in 1.30 seconds |
| Clean extracted candidate, folder containing spaces | 95 passed in 6.95 seconds, including all 42 original tests |
| Offline installation | A fresh virtual environment installed with --no-index. pip check found no broken requirements. |
| Original files | Original test files, wheel files, dependency pins, advisory data, Swagger assets, Windows scripts and four sample projects compared byte for byte with the upload. |
| Wheel validation | All 29 SHA-256 checks passed. Windows x64 CPython 3.12 offline resolution passed a pip dry run including colorama. |
| Live HTTP API | Local health, OpenAPI, Swagger route, six uploads, completion, event streams, result JSON, SBOMs, context update and job deletion passed. |
| Static evidence | Tests covered imports, aliases, call sites, input arguments, simple returns, relative imports, common web routes, dead branches, unsupported calls, shadowing and unparsed sources. |
| Context | Answer validation, changes to priority, simultaneous edits, restart persistence, retained severity and removal of results passed. |
| Demo | The two demo scans kept the same manifest fingerprint and changed the Python fingerprint. The second scan used one cached manifest and recomputed the call evidence. |
| Reporting | The fresh 05-context CLI report matched [example-phase2.json](example-phase2.json) byte for byte. |
| Optional Semgrep | Tested the adapter with simulated output and a missing executable. Native Semgrep was unavailable. |

## Live sample runs

One live HTTP run using the bundled snapshot produced the following values. Worker timing excludes HTTP upload, queue delay, final database write and report transfer. The 05-context row describes the initial scan before editing answers.

| Sample | Worker ms | Packages | Matches | Reachable | No path found | Unknown |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 01-pinned | 54 | 1 | 3 | 0 | 0 | 3 |
| 02-transitive | 280 | 5 | 15 | 0 | 0 | 15 |
| 03-unresolved | 20 | 3 | 0 | 0 | 0 | 0 |
| 04-alternate | 26 | 1 | 1 | 0 | 0 | 1 |
| 05-context | 278 | 3 | 3 | 1 | 1 | 1 |
| 06-source-change | 231 | 3 | 3 | 0 | 2 | 1 |

The second sample retained four transitive dependencies. The third sample had three unresolved versions. In the fifth, reporting public access raised the idna review priority from medium to high. A separate two-revision demo recorded medium for staff access and high again when staff processed external content. The catalog label stayed MEDIUM.

## Size check

The synthetic 100,000-entry ZIP held a single manifest and 99,999 tiny Python placeholders. Bounded selection retained 1,500 Python files and reported 98,499 omissions. Three local scans took 1,821.5, 1,339.0 and 1,713.8 ms, giving a median of 1,713.8 ms. The test package had no reviewed API mapping. These are measurements of selection and matching only. They do not measure full-repository AST analysis.

## Limits on these results

Native Windows execution, installation of a separate Semgrep binary and performance on the demo laptop remain unverified. The 13 reviewed mappings cover a small subset of the snapshot. Tests of Ultron X do not demonstrate application exploitability, patch compatibility or a successful remediation. No submitted application's code or tests ran. Sandbox comparisons, final reports and AI explanations remain future phases.

[Previous Phase 1 checks](RESULTS-PHASE1.md) are retained for reference.
