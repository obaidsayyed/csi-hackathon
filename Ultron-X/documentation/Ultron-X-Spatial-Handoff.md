# Ultron X | Spatial Studio and World integration handoff

**20 December 2026 · Ready for integration · Application code unchanged in this handoff**

## 1. Start here

Ultron X is an offline Python supply-chain triage application for a hackathon. It helps a developer answer four questions. Which dependency versions match published advisories? Can the project call the affected code? What should the team review first? Which proposed upgrade passed the project's tests in an isolated copy?

The next task is to connect a newly designed interface to the existing application. Keep the name **Ultron X**. R5 is the former name. The new interface is a separate prototype. The last working application already has a backend, a tested client and an older two-mode frontend.

| File inside this transfer | How to use it |
| --- | --- |
| `sources/Ultron-X-Reachability.zip` | Extract separately. Start with its `Ultron-X/` tree as the working application. Keep its backend, data, client behaviour, tests, launchers and supporting files. |
| `sources/R5-Spatial (1).zip` | Extract separately. Its `r5/` directory is the new React frontend. It sets the visual design and interactions for both Studio and World. |
| `regression/product-catalogue.zip` | Reference upload with multiple advisories per distribution. Use for static scanning only. |
| `regression/product-catalogue-core.zip` | Smaller reference upload with two findings. Use for static scanning only. |
| `NEXT-CHAT-PROMPT.txt` and `SHA256SUMS` | Copy the prompt into the new chat. The checksums identify the inputs and documents. |

**Do not extract the new `r5/` frontend over `Ultron-X/backend/r5/`.** One contains TypeScript and the other is the Python package. Work in a fresh copy. Keep the previous client available while adapting the new one. Older Phase 4, Integrated, Dual and Console releases have already been superseded.

Read `Ultron-X/README.md`, `QUICK_START_WINDOWS.md`, `TESTING.md`, `results/RESULTS.md`, `documentation/INTEGRATION.md` and `documentation/Ultron-X-Integration-Handoff.md`. In `backend/docs/` read the PRD, API, DATA and Phase 2–4 guides. Read the Spatial README and source alongside them. For conflicting behaviour use the current Python routes, client and tests. Earlier documents describe historical milestones.

**First implementation milestone.** Upload the supplied full catalogue from Studio, switch to World while keeping the same scan, inspect the two Brotli findings, then download the backend JSON. Confirm all 71 findings survive pagination. This single walkthrough exercises the new UI, real job lifecycle, data model, graph, evidence, shared state and exports before expanding the sandbox controls.

## 2. Preserve the product

- **Studio is the new default professional view.** Keep the full-screen spatial layout, shared 3D canvas, dependency graph, camera movement, dock, interactive tiles, report sheets, controls and Details panels. Preserve the keyboard palette, focus handling, light and dark themes, Reduce 3D, Reduce motion and flat fallback.
- **World is the animated view.** Keep the character, four islands, bridges, hearts, signs, movement, automatic navigation, guided review, camera controls, map and compact fallback. Retain the honeycomb transition and return to the matching step when switching modes. Keep Dashboard, Fixes, Reports and Settings in both views. No new islands.
- **Both views share one review.** Preserve the active upload, source scan ID, verification ID, answers, selected finding, strategy, history and exports across mode switches. A switch must never submit a new scan or start a second verification. Back, Forward, direct links and refresh should work.
- **Use local evidence.** The backend owns findings, reachability, priority, threat data, advice, testing, ranking, assistant responses and report content. The frontend may format these values, filter rows and animate state changes. Display unavailable, incomplete and empty states explicitly. Keep the original project unchanged. Automatic patch generation and Apply were dropped.
- **Keep operation offline.** Serve the compiled frontend, API and local documentation from one FastAPI process on loopback. Keep fonts and assets local. Avoid broad CORS changes, cloud inference, automatic online updates or project uploads to external services. The optional advisory links remain user-initiated.

## 3. What already works

| Layer | Existing implementation and behaviour |
| --- | --- |
| Intake and matching | `backend/r5/ingest.py`, `manifests.py`, `catalog.py` and `engine.py` handle ZIPs, supported manifests, scopes, inventory and version matching. Static scans parse uploaded application code without executing it. |
| Source evidence | `source.py`, `analysis_runner.py`, `triage.py`, `mappings.py`, `knowledge.py` and `reuse.py` handle bounded Python AST analysis, call paths, input origins, uncertainty and scoped evidence reuse. |
| Offline data | `backend/data/advisories.sqlite3` contains 26,695 OSV source records with KEV and EPSS enrichment. `evidence.sqlite3` adds metadata, import names for 119 packages and 80 review notes. The 13 original mappings plus 31 additional direct-call rules make 44 total. Keep both databases, `rules/`, their rebuild tools and attribution. |
| Priority and threat context | `risk.py` and `intelligence.py` keep severity, review priority, reachability, KEV history and EPSS estimates distinct. Missing information stays unknown. No package call alone changes priority. |
| Verification | `backend/r5/remediation/` plans bounded individual and combined upgrades, checks the revision, tests trusted projects in isolated Docker copies, compares with the baseline and rescans. The backend ranks eligible verified plans. |
| Review and explanation | `backend/r5/review/` builds the reports, checks that the verification belongs to the source scan and supports optional local Ollama `qwen2.5:3b` with deterministic fallback. AI explains existing evidence. |
| HTTP and persistence | `api.py`, `service.py`, `store.py`, `web.py` and `review/routes.py` provide local API routes, jobs, history, saved answers, cancellation, static assets and downloads. |

The old frontend's `src/api/index.ts`, `src/api/folder.ts`, `src/types.ts`, `src/store.ts`, `src/logic.ts`, `src/ui/Evidence.tsx` and `src/ui/Intel.tsx` are the main migration references. Preserve their tested behaviour. The old Console layout should give way to Spatial Studio.

## 4. Why changing the API URL will fail

Spatial defaults to `src/api/mock.ts` and `sample.json` when `VITE_R5_API` is unset. Its alternate adapter expects `/project`, `/scan`, `/sandbox`, `/apply` and newline-delimited snapshots. The real service uses `/api/v1`, asynchronous job IDs, named server-sent events and separate result requests. Its same-origin guard rejects a mismatched browser origin.

Retain the Spatial presentation tree and adapt it to the existing typed HTTP client and session lifecycle. Keep a single authoritative state store. Build selectors for Studio and World over that store. Do not maintain parallel mock and live snapshots.

1. Establish the previous application's baseline. Extract each archive separately and inspect the current client, API, samples and tests. Preserve the new scene dependencies when merging the package manifests and lockfile.
2. Keep Spatial `src/main.tsx`, `Honeycomb.tsx`, `console/Layout.tsx`, `scene/` and `world/` as the visual foundation. Adapt `store.ts`, `logic.ts`, `types.ts`, `api/` and `scene/model.ts` to real data. Handle the initial empty state before components dereference a project.
3. Use the previous Vite configuration for the same-origin `/api` development proxy and `build.assetsDir` of `ui-assets`. FastAPI already mounts `frontend/dist/ui-assets/` at `/ui-assets`. A plain Spatial build currently uses a different assets directory.
4. Preserve `/dashboard`, `/fixes`, `/reports` and `/settings`. Add narrowly scoped SPA responses in `backend/r5/web.py` for `/world/dashboard`, `/world/fixes`, `/world/reports` and `/world/settings`. Handle `/world` consistently. Keep unknown paths, API errors and `/docs` working. The hosted build is the deliverable. The prototype's portable HTML cannot supply the Python service.
5. Change visible R5 branding, including titles, recovery text, World signs and report headings. Preserve internal Python imports, environment names, API keys and saved-data identifiers where compatibility depends on them.

## 5. Real API and session workflow

All paths below are relative to `/api/v1`. Here `sid` is the original scan ID, `fid` a finding ID and `vid` a separate verification job ID.

| Action | Contract and required behaviour |
| --- | --- |
| Start or restore | `GET /health`, `GET /scans`, `GET /sandbox` and `GET /assistant`. Restore valid IDs from the previous session. Otherwise offer upload, history or an explicit sample choice. |
| Upload | `POST /scans` as multipart with one `file`. Accept a project ZIP or supported dependency file. For browser folders reuse the filtered ZIP packer. `POST /scans/folder` accepts a JSON `folder` relative to the configured project root. |
| Demonstration | `GET /samples/{name}` returns a bundled ZIP. Submit it through the same scan flow. Preserve the eight existing samples. |
| Watch either job | A submission returns HTTP 202 and a job. Use `GET /scans/{id}/events?after={seq}` with the named `scan` event. Merge partial updates and resume from the last sequence. Fall back to `GET /scans/{id}`. Cancel with `POST /scans/{id}/cancel`. A preview is provisional. Only a completed job authorises a result fetch. |
| Populate Dashboard | `GET /scans/{sid}/result`, `/scans/{sid}/questions`, `/scans/{sid}/review` and `/scans/{sid}/plan`. The review defaults to 30 rows. Use the full result or page with `limit` and `offset`. Handle plan errors independently so static findings remain available. |
| Edit context | `POST /scans/{sid}/findings/{fid}/context` with `{"answers":{"exposure":"staff","input_control":"external"}}` when offered. Render the exact questions and options returned for that finding, including platform where applicable. Refresh the assessment and invalidate stale verification, plans, assistant context and cached exports. |
| Verify | `POST /scans/{sid}/verify?strategy=balanced` with the same project ZIP in `file`, or `/scans/{sid}/verify/folder?strategy=balanced` for the same controlled folder. Use the returned `vid` to watch the new job. After reload, prompt for the original upload again when needed. |
| Link evidence | `GET /scans/{vid}/result` must identify a verification for this `sid`. Fetch `GET /scans/{sid}/review?verification_id={vid}`. Handle HTTP 409 by detaching stale evidence and recovering the original review. |
| Explain | `POST /scans/{sid}/explain` with the question and applicable finding and verification IDs. Reuse the existing focus, ambiguity and fallback handling. `POST /assistant/preload` explicitly loads the optional local model. |
| Export | `GET /scans/{sid}/reports/{format}` with the linked `verification_id` query parameter only when valid. Formats are `pdf`, `json`, `sarif`, `sbom`, `vex` and `bundle`. Map the Studio ZIP button to `bundle`. Use returned bytes and filenames. |

Reuse the working store's generation guards, error handling, cancellation, history restoration, verification linkage and stale-response protection. Persist identifiers and preferences only as needed. Keep uploaded bytes out of browser storage. Avoid the Spatial prototype's unconditional `getProject()` and sample reset on reload.

## 6. Screen-by-screen integration traps

### Dashboard and evidence

- Use backend string `finding_id` and candidate IDs. Keep package identity scoped by scope, normalized name and version. Use unique scene IDs for repeated nodes and call steps. Support missing versions, unrated severity, manual review and incomplete graphs.
- `src/scene/network.ts` currently matches by package name, assumes a corresponding component exists, adds a special offset for finding 5 and attaches an “External input” node to the first reachable path. Build the graph from the actual inventory and recorded edges. A missing edge is uncertain. Draw only an evidenced input origin and the selected finding's actual call path. The backend may know a path without knowing who controls the input.
- Handle multiple advisories on one package, repeated scopes, zero findings, no reachable paths and large projects. Group crowded nodes and allow drill-down without hiding rows or changing totals. In `scene/poses.ts` and `scene/model.ts`, give candidates their own stable identities. Several plans may resolve the same finding. Keep the five report sheets independent of finding count.
- Display severity and `assessment.priority` separately. The prototype invents numeric priorities, a health formula and a “Library error” category. Use the backend labels, including `review`. Reuse the previous hearts calculation from server priority counts, including the unassessed state. Health is a presentation summary.
- Keep `reachable`, `no_path_found` and `unknown` as the three reachability outcomes. Within unknown, display the four evidence groups from `analysis.usage_counts` and `assessment.usage.level`. They are `package_used`, `imported_only`, `no_usage_observed` and `unknown`. Show search, filters, observed files and lines, reviewed conditions, source IDs, CWE information when available, KEV, EPSS and feed dates in both views. Older results may lack these fields.
- The prototype's global upload and origin selectors cannot replace the finding-specific backend questions. A staff-only feature can still process externally created content. Static reachability cannot establish exploitability.

### Fixes and sandbox

- Remove the simulated `142` tests, `test_auth` failures, fabricated logs and client-side subset search. Audit `src/logic.ts`, `scene/model.ts`, both `scene/Studio.tsx` and `scene/Flat.tsx`, `console/Fixes.tsx`, `pages/Fixes.tsx` and `ui/signs.tsx`. Check for numeric IDs, fixed package names and invented outcomes throughout the UI.
- Keep tile selection and dragging useful for inspecting existing backend plans. Scope selection can filter what is shown. The current verification endpoint evaluates eligible backend plans. It does not accept arbitrary tile IDs or a custom subset. Label the action accordingly.
- Explicitly pass `balanced` as the current UI default. The API defaults to `minimum` if omitted. Preserve `minimum` and `coverage` as selectable strategies. Show returned projections, baseline, installed versions, actual test counts, new failures or skips, rescans, remaining and introduced matches, blockers and selection reasons.
- Verify only trusted projects through an explicit user action. Keep the offline Docker boundary, local Linux `python:3.12-slim` image, wheel constraints, revision checks and original-tree integrity. No host execution of submitted tests. Two successful single upgrades cannot prove a combined upgrade. A completed job can still be unverified.
- Replace **Apply** with **Review verified plan** or **View reports**. Keep tested copies and the original scan separate. Never claim that an upgrade was installed in the user's original files.

### Reports, Settings and World

- Remove runtime fixture imports, simulated report previews and client-generated evidence from `api/reportsApi.ts`. Use the backend review, inventory and exact downloads. The original VEX remains `in_triage`. A static path, a missing path or a tested alternative cannot independently assert affected or not affected.
- Retain the Settings visual design. Bind real diagnostics for the advisory database, reachability, Docker and assistant. Keep theme and motion preferences local. Remove or clearly disable unsupported sandbox resource edits, command edits, mock database imports, offline switches and fake benchmarks. Never imply a backend setting changed when only a browser value changed.
- Review `WorldApp.tsx`, `ui/signs.tsx`, `pages/` and the guided journey. Restore dynamic hotspots, real questions, current finding selection, evidence drawers, local explanations and verification progress. The previous app's World behaviour is a working reference. Keep the new World routes and honeycomb transition.

## 7. Regression targets and delivery

**These are historical checks from the Reachability release.** The Spatial integration has not been built or tested. The earlier package records 240 Python checks, 9 frontend unit tests, 5 isolated legacy tests, 17 browser tests with the local app and 3 controlled comparison tests. The total was 274 on Linux with Python 3.12.16, Node 24.24.0 and Chromium 158. Native Windows startup, live Docker, live Ollama and optional Semgrep were not verified for that release. Earlier Windows success does not validate a future build.

| Input or scenario | Acceptance check with the supplied snapshot |
| --- | --- |
| `05-context` | Three findings. idna reachable, PyYAML no path found and Requests unknown. Change context in one view and confirm both views show the same saved answer and revised priority. |
| `06-source-change` | Two no-path findings and one unknown. Check source changes invalidate prior call evidence. |
| `07-remediation` | Compare individual and combined plans. A controlled run with all three eligible and verified and default context previously selected plan-03 for Balanced and Coverage and plan-01 for Minimum change. Real selection must follow the returned evidence. |
| `08-regression` | Rejected plans must never win. Missing Docker must produce an honest blocker and leave static reports available. |
| Full catalogue | Nine packages, 38 Python files, 20 application files analysed and 18 tests or setup files excluded. Expect 71 findings, 22 with applicable function rules, 1 reachable and 70 unknown. Of those unknowns, 62 have package calls and 8 lack a direct import. Keep all 57 Pillow findings accessible. |
| Core catalogue | Two findings. One reachable idna path and one unknown certifi finding with a package call. |

The full catalogue calls `brotli.compress` in the application. A test calls the decoder. The test-only call must not create a reachable application path. A fast scan alone does not indicate a failure. Check the actual worker status, entry points, file counts and limits. These expectations are regression checks only. Never hardcode them into the UI.

**Run from the application root after integration.** Keep setup and tests compatible with CPython 3.12 x64 on Windows. Use a fresh writable directory, including a path containing spaces.

~~~powershell
.\SETUP_ULTRON_X.bat
.\TEST_ULTRON_X.bat
.\START_ULTRON_X.bat
~~~

The launcher serves the app at [the local dashboard](http://127.0.0.1:8000/dashboard), the API under `/api/v1` and local documentation at `/docs`. Normal use should require no separate Vite process, Node installation or new cloud account.

**Developer checks.** Use the locked frontend dependencies, a compatible Chromium and the existing local test harness. For a developer rebuild from `frontend/` run `npm ci`, `npm run lint`, `npm run format:check`, `npm test` and `npm run build`. Preserve the previous legacy and controlled checks and update the browser harness to serve the integrated FastAPI build. Spatial's original browser tests run against a mock Vite preview. Preserve prototype-only tests separately and port their useful interaction assertions to real backend runs. Document changed selectors and any retired fixture expectations. Never weaken backend tests to obtain a pass.

Verify empty startup, ZIP and folder uploads, error handling, scan cancellation, event fallback, history and re-selection, changed source rejection, per-finding context, ranking, downloads and stale verification handling. Check both themes, keyboard access, WebGL and flat fallback, narrow screens, four World deep links, mode switching during work and one scan ID throughout. Compare displayed evidence and exported files to the actual API response. Confirm the production bundle never imports the mock provider or sample JSON.

**Deliver one new runnable ZIP** such as `Ultron-X-Spatial.zip`, with a single `Ultron-X/` app root. Include the integrated frontend source, lockfile, production `dist/`, Python source, original and new tests, offline databases and rules, bundled wheels, eight sample projects, Windows scripts, licences, API and startup guides and measured test results. Keep historical logs clearly separate. Exclude virtual environments, node_modules, private history, secrets and temporary build files. Validate the final archive, extract it cleanly and test it. Report limitations honestly.

## 8. Prompt for the next chat

Continue Ultron X using the attached handoff ZIP. Extract it, read Ultron-X-Spatial-Handoff.md first and inspect both nested source archives separately. Use Ultron-X-Reachability.zip as the working application and R5-Spatial (1).zip as the visual source for Studio and World.

Briefly explain the contract gaps and your implementation plan, then proceed with the integration. Preserve the new UI, the existing backend and the offline Windows workflow. Reuse the working API client and session logic. Both views must share one real scan. Remove production simulations, keep original files untouched and label unsupported actions honestly.

Run the existing and new tests, including the two catalogue uploads. Return one complete runnable Ultron X ZIP with source, compiled frontend, offline data and wheels, Windows launchers, samples, guides and actual test results. State what changed and what you could not verify. This handoff describes a pending integration. Do not claim it is already complete.
