# Ultron X Backend 0.4.0 | Phase 4

Ultron X reviews a Python project against a dated local advisory catalog. It traces supported calls, asks about deployment, compares upgrades in Docker and exports the evidence. Phase 4 adds local Qwen explanations, a prioritized review, five export formats, early advisory previews, incremental analysis and a resettable demonstration. All previous backend workflows are included. The integrated distribution serves the compiled sibling frontend. See the root README for the Windows launcher.

## Start here on Windows

Extract the full ZIP into a new folder. Use 64-bit CPython 3.12. Open PowerShell inside **backend** and run the tests. The first run installs the Python dependencies from local wheels. Do not copy the previous virtual environment. If you are reusing one, run **setup_windows.bat** once to install the new PDF dependencies.

~~~powershell
.\test_windows.bat
~~~

For the full demo, start Docker Desktop in Linux container mode and start Ollama. Reuse the local **python:3.12-slim** image from Phase 3 and **qwen2.5:3b** from an existing Ollama installation. Check **ollama list** for the exact tag. See [Phase 4 setup](docs/PHASE4.md) for first-time preparation. Neither service is required to scan, review or export findings.

~~~powershell
.\demo_phase4_windows.bat --preload
~~~

Open the newest directory in **demo-runs**. Start with **07-remediation/summary.pdf** for the comparison and **coverage/summary.pdf** for the three path classifications. The **timing.json** file separates model loading, demo time and acceptance. The batch file checks common Docker Desktop installation locations for this session without editing your system PATH.

- Add **--interactive** to choose the answers and ask questions.
- Add **--regression** to test the directory compatibility example.
- Use **--deterministic** instead of **--preload** to skip local inference entirely.
- Use **--preload --require-verified --require-ollama --check-timing** for the full acceptance test.

A successful launcher exit alone cannot confirm a fix. Missing Docker leaves candidates unverified. A missing model produces a deterministic explanation. Original project files remain read-only. Project tests run only on copies in local Docker after an explicit verification request or demonstration.

## Use the backend

Run **start_windows.bat** for [local Swagger](http://127.0.0.1:8000/docs). Submit **samples/zips/07-remediation.zip**, wait for completion and use the scan ID with the Review and export routes. Answer context questions before requesting verification. Supply the same ZIP again to verify. Use the original scan ID and the new verification ID together when requesting reports.

The previous demos are still available through **demo_windows.bat** and **demo_phase3_windows.bat**. Linux users can run **python tools/demo_phase4.py --preload** from the activated environment after the installation steps below.

Read [the testing guide](TESTING.md), [release results](docs/RESULTS.md), [the API contract](docs/API.md) and [the Phase 4 guide](docs/PHASE4.md). The [original PRD](docs/Ultron-X-PRD.pdf) and [handoff](docs/HANDOFF.md) are included.

## Static scanning and access

Ultron X scans Python projects against an offline PyPI advisory snapshot and checks whether the application can call a reviewed API. Each finding retains its original severity, evidence, coverage limits and an editable review priority. The 26,695 bundled records support package matching. The original 13 mappings and 31 additional direct-call rules support static path analysis. The bundled evidence database also supplies import names and advisory review conditions. See [the coverage guide](docs/PHASE2.md) and [rebuild instructions](docs/DATA.md).

**Phase 2 demo.** Extract the whole ZIP. On Windows with 64-bit CPython 3.12, double-click **demo_windows.bat**. It sets up from local wheels and exercises the API in temporary storage. No running server is needed. To inspect scans and change answers yourself, run **start_windows.bat** and open [local Swagger](http://127.0.0.1:8000/docs). For the full test suite use **test_windows.bat**.

**Scope.** A path shows a possible application call. Ordinary scans and plan previews do not execute submitted code. A separate verification request runs tests only on disposable copies inside Docker. Ultron X never applies a recommendation to the original project. Verification covers the observed tests and the local catalog. It cannot establish exploitability or guarantee security. The API is for local use with your own projects. Review [Phase 2 coverage and policy](docs/PHASE2.md), [API details](docs/API.md), [testing steps](TESTING.md) and [actual results](docs/RESULTS.md).

## Explore Phase 2 on Windows

1. Extract the entire ZIP into a short, writable local path such as C:\Ultron-X. Use **64-bit CPython 3.12** with the Python launcher or Python on PATH.
2. Open **start_windows.bat**. On first use it creates .venv and installs from the bundled wheel files with pip's package index disabled. No Docker, Ollama, API key or database server is required for static scanning.
3. When the terminal shows that Uvicorn is running, open [local Swagger](http://127.0.0.1:8000/docs). Keep the terminal open. Press Ctrl+C there to stop.
4. Submit **samples/zips/05-context.zip** through **POST /api/v1/scans**. Copy the returned id, then check **GET /api/v1/scans/{scan_id}** until completed.
5. Fetch **GET /api/v1/scans/{scan_id}/result**. The supplied snapshot produces one reachable finding, one with no path found and one unknown. Open **GET /api/v1/scans/{scan_id}/questions** and copy the finding ID.
6. Under **Context**, use the POST route with both IDs and the example answer. Inspect the changed priority and rationale. The [testing guide](TESTING.md) includes three answers to try.

Keep old sample dependency versions out of the backend environment. The Docker runner installs sandbox dependencies separately.

## Linux x86-64 quick start

Use CPython 3.12 with venv on a compatible glibc system. From the extracted backend directory run the following.

    python3.12 -m venv .venv
    . .venv/bin/activate
    python -m pip --isolated --disable-pip-version-check install --no-index --only-binary=:all: --find-links=wheels/cp312 -r requirements.txt
    python -m pip check
    python -m r5

To run the two-revision demo on Linux, use `python tools/demo_phase2.py` in the activated environment. It can run independently of the server.

For other platforms with Python 3.12, create a clean environment and install requirements.txt using a compatible package mirror. The included native binaries target x64 Windows and x86-64 Linux. The application itself uses no network service outside localhost.

## One scan without running the web server

For the commands below use the virtual environment's Python. In Windows PowerShell replace python with .\.venv\Scripts\python.exe if you have not activated it. For Linux use the activation command above.

    python -m r5.local samples/02-transitive --output inventory.json
    python -m r5.local samples/zips/01-pinned.zip

The first command writes a new file outside the sample folder. The second prints JSON. Point either command at a project you own. The one-shot command uses temporary storage and bypasses the HTTP upload limit. It keeps the archive and manifest checks. It will refuse to replace an existing output file.

## What the scanner reads

| Input | Interpretation |
| --- | --- |
| requirements.txt, requirements-*.txt, requirements.in and files under requirements/ | Parses PEP 508 entries, exact pins, markers and hashed continuations. A flat list can mix top-level and indirect packages, so ordinary TXT entries are labelled declared. |
| pyproject.toml | Reads standard project dependencies, optional groups and common Poetry declarations. |
| uv.lock, poetry.lock and pylock*.toml | Reads package records and available parent relationships. Explicit project roots allow direct and transitive classification. |
| Pipfile.lock | Reads default and development versions. A flat lock alone supplies no edges. |
| pip-inspect.json | Reads existing environment metadata, including requested packages and requires_dist edges. Supply an export from an existing trusted environment if available. |

ZIP and folder submissions can also contain Python files. The scanner reads a bounded selection in memory. A supported mapping triggers source analysis within the matching manifest directory. A standalone manifest remains useful for version matching. Its Phase 2 classification is unknown. See [coverage and limits](docs/PHASE2.md).

Paths are grouped by containing directory to avoid merging unrelated applications. The graph shows potential package dependencies. Entries for different markers, groups or platforms are included together. Multiple versions appear separately. An edge is keyed by package name and may span alternatives. Graph paths show one route of up to 25 names. Ambiguous roots remain unknown.

The static scanner runs no pip commands. Explicit verification resolves pins in isolated containers. It does not fetch missing packages, follow remote references or infer installed versions from ranges. Requirement include directives produce warnings and recognised files are scanned separately. Constraints files alone do not prove installation. Projects using only setup.py or dynamically computed metadata need an accompanying supported manifest. A private package sharing a public PyPI name can produce a false match.

## API and configuration

See [docs/API.md](docs/API.md) for endpoint details and [docs/DATA.md](docs/DATA.md) for offline updates, attribution and the optional NVD, EPSS and KEV import formats.

| Environment variable | Default | Purpose |
| --- | --- | --- |
| R5_OLLAMA | auto | Set off to disable model calls, including preloading and the status probe. |
| R5_PORT | 8000 | Local port |
| R5_PROJECT_ROOT | bundled samples folder | Restricts folder submissions to a chosen trusted parent folder |
| R5_DATA_DIR | .r5 under the backend | Local job history, parsed metadata cache and temporary uploads |
| R5_CATALOG | data/advisories.sqlite3 | Read-only advisory snapshot |
| R5_UPLOAD_MB | 128 | Maximum upload size in MiB, configurable from 1 to 512 |
| R5_WHEELHOUSE | sandbox/wheels | Trusted offline wheel folder for the application |
| R5_DOCKER_HOST | Local Docker socket or named pipe | Optional local daemon endpoint |
| R5_WORKERS | 2 | Job threads, configurable from 1 to 4 |

For example, in PowerShell set $env:R5_PROJECT_ROOT = 'D:\Projects' before starting the backend. Submit a relative directory name such as MyProject. Use forward slashes for nested directories. Keep storage separate from the scanned project. Run one server process per data folder. This is a single-user development service on 127.0.0.1 with no login. Keep it on loopback and do not expose it through port forwarding or a public proxy.

**Local data.** API uploads are temporarily staged on disk. The worker removes its copy on completion or cancellation and clears stale staging files on startup. History stores names, relative paths, symbol names, line numbers, fingerprints, package evidence, context answers, warnings and results in SQLite until deleted. A separate cache retains up to 512 parsed manifests. Use the API to clear it. Protect the local directory as project metadata is sensitive. Opening an external advisory link in your browser is optional.

**Troubleshooting.** If setup fails, run setup_windows.bat from a terminal to see the error. Check the interpreter is CPython 3.12 x64 and the archive was fully extracted. If you moved an installed folder, create a fresh virtual environment in the new directory. Change R5_PORT if 8000 is busy. A 409 result means the job has no completed result yet. Inspect the status and error fields.

**Optional local analysis.** The bundled AST worker and NetworkX run with the existing wheels. A separate, trusted Semgrep installation can provide additional input locations when explicitly configured. Its executable is not included. See [setup and data handling](docs/PHASE2.md).

**Upgrading.** Extract to a new folder. Phase 1 and 2 scan reports remain readable if you select the old data directory using `R5_DATA_DIR` with the old server stopped. Back up that directory first. Phase 1 scans need a fresh submission for source analysis. Existing Phase 2 scans can be used with an identical resubmission and the same advisory revision. Do not copy a virtual environment between folders.
