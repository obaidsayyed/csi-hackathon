# R5 | Offline Python supply-chain review

**Windows** · Extract the whole ZIP into a writable directory and open **START_R5.bat**. Use CPython 3.12 x64. The browser opens on the project island. Keep the console open and press Ctrl+C there to stop.

[Windows quick start](QUICK_START_WINDOWS.md) · [Test guide](TESTING.md) · [Run evidence](results/RESULTS.md) · [Architecture and changes](documentation/INTEGRATION.md) · [Original PRD](backend/docs/R5-PRD.pdf)

## Take a tour

1. Choose **Try demo → 05-context**. Inspect the reachable, unknown and no-path signs. Use the project house or **Upload ZIP** to review your own trusted Python project.
2. Answer the questions. Try public access, then staff access, then external content. Open **Evidence** to compare the advisory severity, call path and review priority. Click the character or **Ask R5** for a local explanation.
3. Choose **Continue → Skip verification** for a source-only review. For a tested comparison use **Try demo → Full demo · 07 with Docker** on a prepared machine. This explicitly authorises the bundled project tests. Choose staff and external, then **Continue to Docker**.
4. In the archive, open **Review outcome** and **View test evidence** to inspect the baseline, candidates, blockers and comparison. **All five (ZIP)** downloads the reports. Return to the dashboard and use **Scan project** or **Scan history** to review another project.

FastAPI serves the precompiled React application, API and local Swagger assets from the same loopback origin. Normal startup needs neither Node nor a cloud service. The service uses the bundled dated PyPI advisory snapshot. Optional Docker testing needs the local Linux image and applicable project wheels. Optional Ollama inference needs the regular qwen2.5:3b tag. The built-in explanation fallback and all exports work independently of those services.

## Contents

| Location | Contents |
| --- | --- |
| frontend | TypeScript source, production dist, font licences, npm lockfile and browser tests |
| backend | Phase 4 service, original tests, scanner, reports, offline dependencies, data and CLI demos |
| backend/samples/zips | Eight original projects ready for review |
| integration-tests | Local HTTP tests and test-only browser server entry points |
| results | Measured test output and verification limits |
| documentation | Integration notes and original handoff |

Use the root guides for the integrated application. The original backend documentation and historical results refer to earlier standalone releases. For the web API, see [API reference](backend/docs/API.md) or visit [Swagger](http://127.0.0.1:8000/docs) after startup.

## Linux x64

From a fresh extraction with CPython 3.12 and venv, run the following commands.

```sh
cd backend
python3.12 -m venv .venv
.venv/bin/python -m pip --isolated --disable-pip-version-check install --no-index --only-binary=:all: --find-links=wheels/cp312 -r requirements.txt
.venv/bin/python -m pip check
.venv/bin/python launch.py
```

R5 is a local single-user application. Keep it on loopback and handle exported evidence as private project metadata. The original project stays unchanged. A reachable path is a review lead. No match is limited to the versions, source coverage and dated advisory data available for that run.
