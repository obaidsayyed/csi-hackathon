# Ultron X Spatial | Offline Python supply-chain review

**Windows** · Extract the whole ZIP into a writable directory and open **START_ULTRON_X.bat**. Use CPython 3.12 x64. The browser opens in Studio. Select World for the animated islands. Use Studio beside the camera controls to return. Keep the console open and press Ctrl+C there to stop.

[Windows quick start](QUICK_START_WINDOWS.md) · [Test guide](TESTING.md) · [Run evidence](results/RESULTS.md) · [Architecture and changes](documentation/INTEGRATION.md) · [Original PRD](backend/docs/Ultron-X-PRD.pdf)

## Coverage upgrade

This build has not been tested. Historical acceptance records are separate. Use [the original catalogue ZIP](examples/catalogue/product-catalogue.zip) as an upload and **start a new scan** to populate the added fields. Open **Source coverage** for parsing, entry points, API rules and dependency evidence. Both views can filter unknowns by reason. See [the coverage guide](documentation/COVERAGE.md).

## Inspect an unknown finding

Upload a project ZIP with its Python files and pinned dependencies. If you already reviewed this project, submit it again to collect the new evidence. Existing history keeps the earlier scan.

In Studio, open **Details** and go to **Reachability** and select **Package called**, **Import only**, **No direct import seen** or **Usage unresolved** when present. Open a row to see which operation needs review. Expand the locations and compare the code references with the affected operation. In World, open **Findings** and use the same filters. See [the historical catalogue comparison](results/REACHABILITY.md) and the [coverage guide](backend/docs/PHASE2.md).

The original 26,695-advisory catalogue is unchanged. With its matching supplement the code defines 13 base mappings, 31 database rules and 24 additional positive-only rules. Those rules cover a small part of the catalogue. A package call can provide evidence for several findings without reaching the functions affected by those advisories.

## Two views, one project

Studio opens first. You can change appearance, use Ctrl+K, filter the findings table, compare fixes and preview reports. Switch to World at any point for the same scan, answers, test evidence and exports. Switching views keeps the current section and does not start a new scan. World has four islands. The compact layout takes over on small displays and when WebGL 2 is unavailable.

**Using the canvas.** Select a package to open its callout. For a package with multiple advisories, choose an advisory before opening **More**. **Details** opens the full table, deployment questions and project controls. The graph displays up to 38 distinct package nodes at a time. Use **More actions → Dependencies** to search all components. Selecting a plan inspects it. A Docker run evaluates eligible backend plans together. **Ask Ultron X** shows the source of each explanation.

**Graphics.** Studio uses the shared 3D scene on capable hardware. Software renderers may start in 2D. Use the Dashboard switch to try 3D when WebGL 2 and motion are enabled. Open **Settings → Display** for text and motion preferences. The sandbox dials display enforced backend limits. Select one to inspect Docker readiness.

## Studio walkthrough

1. Select **Try demo** and **05-context**. Open **Details** and choose a finding row. Open its evidence, including KEV, EPSS and the call path. Under **Deployment context**, try changing who has access and who controls the input. Priority can change while published severity stays fixed.
2. For a positive KEV example, upload the file in **examples/kev-metadata**. It is for static review only. Do not install the listed package. Use **KEV listed** in the intelligence filter.
3. For a tested comparison, use **Try demo** and **07-remediation**. Under **Fixes**, select **Run sandbox test**, choose a ranking and confirm **Verify in Docker**. Verify only trusted projects. No eligible Docker run means no verified recommendation. The original files stay unchanged.
4. Under **Reports → Details**, try the VEX, component and dependency previews. **Download all (ZIP)** generates five files on the backend. **Settings** shows the local feed dates, Docker availability and assistant diagnostics.

## Reading the numbers

- Studio health is the World hearts value multiplied by ten. Both display the same backend priority counts. This is a summary for review, not an estimate of exploitation.
- CISA KEV marks advisories known to have been exploited. A missing entry does not establish safety. FIRST EPSS estimates the global chance of exploitation activity over the next 30 days from its score date. A missing score stays unknown. See [data sources and refresh](backend/docs/DATA.md).
- **Balanced** is the default for both interfaces. **Minimum change** retains the previous ranking. **Maximum coverage** favours the most findings resolved. The ranking only considers verified plans. The [API notes](backend/docs/API.md) explain how ties and incomplete data are handled.
- Findings and VEX statements refer to the uploaded project. The baseline and alternative environments are separate. A passing test covers only what that test exercised. No package changes are applied.

## World walkthrough

1. Choose **Try demo → 05-context**. Inspect the reachable, unknown and no-path signs. Use the project house or **Upload ZIP** to review your own trusted Python project.
2. Answer the questions. Try public access, then staff access, then external content. Open **Evidence** to compare the advisory severity, call path and review priority. Click the character or **Ask Ultron X** for a local explanation.
3. Choose **Continue → Skip verification** for a source-only review. For a tested comparison use **Try demo → Full demo · 07 with Docker** on a prepared machine. This explicitly authorises the bundled project tests. Choose staff and external, then **Continue to Docker**.
4. In the archive, open **Review outcome** and **View test evidence** to inspect the baseline, candidates, blockers and comparison. **All five (ZIP)** downloads the reports. Return to the dashboard and use **Scan project** or **Scan history** to review another project.

FastAPI serves the precompiled React application, API and local Swagger assets from the same loopback origin. Normal startup needs neither Node nor a cloud service. The service uses the bundled dated PyPI advisory snapshot. Optional Docker testing needs the local Linux image and applicable project wheels. Optional Ollama inference needs the regular qwen2.5:3b tag. The built-in explanation fallback and all exports work independently of those services.

## Contents

| Location | Contents |
| --- | --- |
| frontend | TypeScript source, production dist, font licences, npm lockfile and browser tests |
| backend | Phase 4 service, original tests, scanner, reports, offline dependencies, data and CLI demos |
| backend/samples/zips | Eight original projects ready for review |
| examples/catalogue | Original catalogue ZIP for static review |
| examples/spatial-static | Two additional ZIPs for static evidence checks |
| integration-tests | Local HTTP tests and test-only browser server entry points |
| results | Current test status and previous release records |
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

Ultron X is a local single-user application. Keep it on loopback and handle exported evidence as private project metadata. The original project stays unchanged. A reachable path is a review lead. No match is limited to the versions, source coverage and dated advisory data available for that run.
