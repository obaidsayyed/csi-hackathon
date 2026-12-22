# Ultron X | Frontend and backend integration handoff

## Instructions for the next chat

Read this brief and the two uploaded archives before making changes. Preserve the original archives. Check the actual routes and types against this brief. If I ask for discussion, explain the approach and wait for my explicit instruction to code. Once I authorise integration, implement it in a working copy, verify it and return a single, complete, runnable Windows-friendly ZIP containing both applications, built UI, sources, samples, launchers, documentation and actual test results. Do not stop at a plan or give me only a patch. Keep the final response concise and tell me exactly how to launch and verify it.

**Objective.** Turn the existing four-island voxel prototype into the interface for the working offline Ultron X Python supply-chain review engine. The experience should feel like following a reviewer around the project. Every technical claim should be traceable to evidence from this run. Preserve the distinctive visual design. Do not replace it with a generic dashboard or a separate chatbot.

### Exact baselines

| Upload | What it contains | SHA-256 |
| --- | --- | --- |
| R5-Frontend.zip | React and TypeScript under r5/ | aeff81eee470542f0e9e8d05b1b5537016489d6ee8873ca88f805094cec5dd27 |
| R5-Backend-Phase-4(1).zip | Cumulative backend 0.4.0 under R5-Backend/ | 09028a27cb7a8b4ea93ef231bb3ea55d81a8deb61a062b9348133c3e7914b52c |

Use the original Phase 4 ZIP above. The user confirmed it worked on Windows after running setup. A separate Windows launcher fix exists but is optional. Keep the similarly named frontend r5/ and backend Python r5/ in separate directories. Read both READMEs and the backend TESTING.md, docs/Ultron-X-PRD.pdf, docs/HANDOFF.md, docs/API.md, docs/PHASE2.md, docs/PHASE3.md, docs/PHASE4.md and docs/RESULTS.md. Use the running implementation as the authority on supported fields. The frontend README describes a proposed API.

**Current state.** Both ZIPs are independent. No integration has been done. The frontend uses demo data and local calculations. Backend Phases 1 through 4 are implemented. The user reported the backend tests passing on Windows. The baseline suite has 187 tests. No browser integration test has been claimed.

## What the user should experience

1. Launch Ultron X with one Windows command. Open the UI in the local browser. Show the character waiting at the project house with Upload ZIP, Choose folder and Try demo. Show real readiness for the backend, advisory catalog, Docker image and local Qwen. The idle state should show no invented project, scores or findings.
2. Pick a project. Selecting a ZIP starts a real static scan. Offer a clear choice to include isolated Docker verification for a trusted project at the beginning, or request it later. A prepared full-demo action can explicitly include Docker. Never run submitted tests as a side effect of an ordinary static scan.
3. On Island 1 the character visits the project, dependencies and source evidence as actual processing advances. Show the active stage, progress and provisional matches. Upon completion, load the real findings and summary. Update category signs and hearts. Opening a sign must show the matching findings and evidence.
4. Pause the guided journey for applicable context questions. Show a speech panel beside the character or along the bottom in the existing pixel style. Offer the backend's allowed choices and an explicit skip or unknown option. Record answers per finding, show the reason for any priority change and animate the updated health indicator. Continue without questions if none apply.
5. When verification is appropriate and authorised, travel to Island 2. Show plan projections, baseline testing, each candidate, observed failures, skipped tests, rescans and the selected recommendation or blockers. Display a projected improvement separately from current health. The original project remains untouched.
6. Travel to Island 3 and prepare the real reports. Summarise what was found, what actually ran, the best tested option if any, remaining uncertainty and the next action. Offer individual downloads and a complete bundle. If no comparison was possible, still offer source reports and explain the limitation.
7. Island 4 is available on demand for genuine settings and diagnostics. Offer to visit it for missing prerequisites. Do not force a settings visit on each scan.
8. Support exploration throughout. The user can click the character, inspect signs, open evidence, revisit islands, review saved scans, edit context, request verification or ask follow-up questions. Manual navigation pauses automatic camera travel. Provide Resume guided review, Skip animation and a separate Cancel job action. None of these should accidentally start duplicate jobs.

## Preserve the world and extend movement

Keep the voxel islands, routes, bridges, world map, avatar appearance, camera transitions, pixel fonts, colours, signs, hearts, drawers, keyboard shortcuts, reduced motion, small-screen layout and non-WebGL parchment view. Preserve drag and drop. Provide equivalent controls, status and dialogue in the fallback UI. Do not require WebGL to finish a review.

Inspect src/world/World.tsx, useBridgeNavigation.ts, islands.ts, scenery.ts, blocks.ts, src/ui/signs.tsx, shared.tsx and src/main.tsx. The existing travel avatar in World.tsx is visible during bridge travel. Reuse its appearance and the existing route and camera logic. Add a persistent clickable character at rest, island waypoints, short walks, idle and question states, and automatic travel. These additions are real work. Avoid duplicate avatars or snapping at the ends of bridges.

Drive the journey from backend state. Keep the live job status independent of the presentation queue. Coalesce rapid stages, avoid replaying missed animations after refresh, and prioritise errors and questions. Never wait for a walk to finish before processing a result. Avoid stealing focus or closing an open answer panel when navigation occurs. Keep the final result immediately accessible. Animations must never supply invented progress or test outcomes.

| Evidence or state | Presentation |
| --- | --- |
| Reading, dependency progress, version preview | Project house, library and provisional signs |
| source_analysis, contextual_risk | Source investigation and risk indicators |
| Completed source job plus questions | Finding evidence and interactive dialogue |
| checking_revision, planning, checking_sandbox | Move to the fixes island and show readiness |
| baseline, testing_candidate | Present genuine progress for each environment |
| checking_original, selecting | Original integrity, comparison and recommendation |
| Completed verification or explicit skip | Travel to archive and request applicable reports |
| Failed, cancelled, unavailable or unverified | Explain the exact state and offer a relevant recovery |

**Dynamic signs.** Current signs assume numbered findings and interpret missing IDs as fixes. Replace these with stable physical locations for categories such as reachable, no path found, unknown, dependency issues and urgent priorities. Populate counts and drill-down lists dynamically. Category counts can overlap. Show all findings through filters and pagination. Handle zero findings, incomplete inputs, duplicate package names across scopes and large projects. Neither a missing ID nor a limited negative result proves a fix.

## Hearts and the same-vulnerability demonstration

Keep the ten-heart visual and animated partial hearts. Use backend review priorities and complete counts, including findings beyond the current page. Hearts are a presentation aid. They never feed back into the risk or recommendation engines. Expose the derivation in a tooltip. Show unassessed, manual-review and incomplete coverage explicitly. Do not equate full hearts with guaranteed safety.

**Open design choice.** No final formula has been agreed. Illustrative deductions discussed were critical 2, high 1, medium 0.5 and low 0.25 hearts. If used, specify rounding, minimum, treatment of review, and the effect of large projects. Never silently convert review to low. Discuss the formula first if still in planning. If implementation is authorised without a formula, document the chosen policy and test it. Show priority changes even when rounding or a floor hides the heart difference. Only calculate projected health if the tested comparison contains sufficient evidence. Never overwrite original health with a projected result.

**Required demonstration.** Use 05-context or 07-remediation and idna 3.10, CVE-2026-45409. Original advisory severity stays Medium. With a supported path and no conflicting prior answers the observed sequence was initial Medium, public High, staff Medium, staff plus external content High. Show the explanation, evidence and before/after priority. Keep the path unchanged. The API merges answers. Reset input_control to unknown when necessary before replaying the sequence. Ask the questions returned for that finding, including platform when applicable. Never hardcode the example as a rule. Reachability does not prove exploitability.

## Frontend changes

| Files | Required change |
| --- | --- |
| src/api/index.ts, mock.ts, sample.json | Replace the default blank-base mock flow with a same-origin API client. Remove mock fallbacks from the real workflow. Fixtures can remain for isolated tests. |
| src/types.ts, store.ts | Model real scan IDs, finding IDs, plan IDs, job states, paged reviews, source selection, answers, the linked verification job and report freshness. Replace fixed numeric IDs and the single global snapshot assumption. |
| src/logic.ts | Remove client-side combinations, fake pass lists, score-based recommendation selection and guessed VEX conclusions from real workflows. Render backend decisions directly. |
| src/pages/Dashboard.tsx | Real ingestion, progress, history, questions, source locations, input evidence, reachability, scoped findings, priority rationale and coverage. Remove the special case for finding 2. |
| src/pages/Fixes.tsx | Use backend plans and independently tested combinations. Label projected versus executed changes. Replace Apply tested fix with View verified changes or Export instructions. |
| src/api/reportsApi.ts, src/pages/Reports.tsx | Retrieve actual backend files and previews. Remove simulated jsPDF, local VEX decisions, demo ZIP generation and mock data from production exports. |
| src/pages/Settings.tsx | Show actual readiness, advisory dates, limits, current model and available controls. Replace simulated benchmarks. Hide or clearly disable unsupported settings. |
| src/ui and src/world | Dynamic signs, visible character, guided travel, dialogue and heart updates. Keep the existing style and manual controls. |
| vite.config.ts, startup and packaging | Same-origin production build, local asset paths and development proxy. Verify refresh on all four routes. |

The existing mock API assumes /project, /findings, /settings, /context, /scan, POST /sandbox, /apply, /sample/reset, /advisories and unscoped reports. Changing only the base URL will fail. The old client expects newline-delimited JSON ending with a snapshot. The actual server returns asynchronous job IDs and separate event streams.

## Actual backend contract

Use the prefix /api/v1. Read r5/api.py and r5/review/routes.py and validate request and response shapes. In the table, {s} is a source scan ID, {j} is either job ID, {v} is a verification job ID and {f} is a finding ID.

| Method and relative route | Use |
| --- | --- |
| GET /health, GET /sandbox, GET /assistant | Catalog, service limits, local Docker readiness and local model status. GET /sandbox never starts testing. |
| POST /assistant/preload | Send an empty JSON object. Show real load status and duration. |
| POST /scans | Multipart with one field named file. Accept a ZIP or supported manifest. HTTP 202 returns an id. |
| POST /scans/folder | JSON with folder relative to the configured project root. |
| GET /scans, GET /scans/{j} | Paginated history, status, stage, percent and errors. Distinguish source scans from verification jobs. |
| GET /scans/{j}/events | Server-sent events named scan. Listen for the named event. Support replay with after or Last-Event-ID and polling fallback. |
| GET /scans/{j}/result | Fetch the actual result only after completed. Handle failed and cancelled separately. |
| GET /scans/{s}/review | Prioritised findings, offset and limit up to 200. Optional verification_id. Read full summary separately. |
| GET /scans/{s}/questions | Dynamic eligible questions, answer keys and existing answers. |
| POST /scans/{s}/findings/{f}/context | Example body `{"answers":{"exposure":"staff","input_control":"external"}}`. Refresh assessment, review, counts and plan. |
| GET /scans/{s}/plan | Show candidate projections, constraints and limitations. |
| POST /scans/{s}/verify | Resubmit the identical ZIP in multipart file. Store the new job ID separately. |
| POST /scans/{s}/verify/folder | Resubmit the same original relative folder. |
| POST /scans/{s}/explain | Ask an evidence-based question with optional finding_id and verification_id. |
| GET /scans/{s}/reports/{format} | json, pdf, sarif, sbom, vex or bundle. Add ?verification_id={v} for a valid linked comparison. Use bundle for ZIP. |
| GET /scans/{s}/sbom | Preserve the existing inventory endpoint. |
| POST /scans/{j}/cancel, DELETE /scans/{j} | Cancel an active job or delete a finished record deliberately. Do not delete history on demo reset. |

**Job handling.** HTTP 202 means accepted. Poll or subscribe until a terminal state. Deduplicate replayed events, close subscriptions, handle reconnects and ignore results belonging to earlier selections. Handle 403, 404, 409, 411, 413, 415, 422, 429 and failed jobs with actionable messages. Preserve the original IDs on navigation and reload. Store small selection metadata only when needed. Do not put source code or uploaded ZIPs in browser local storage.

**Source handling.** Retain the original File in memory for verification. On reload, request reselection if needed. Backend identity checks still apply. Browser folder pickers do not expose arbitrary usable absolute server paths. Preserve folder selection by making a bounded ZIP locally with relative paths and reusing that exact ZIP, or allow an approved relative folder under R5_PROJECT_ROOT. Clearly label the distinction. Avoid uploading virtual environments, caches or unrelated secrets. Never expose arbitrary filesystem browsing or bypass ingestion limits. Use the backend's existing samples under its configured root or an allowlisted local sample route. Demo reset starts a clean run without touching user projects or unrelated scans.

**Truth and freshness.** Use assessment.classification, mapping, call_path, input_origin, reason, priority, rationale, answers and history. Keep severity separate. The classifications are reachable, no_path_found and unknown. The priorities are critical, high, review, medium and low. Preserve legacy reports with missing evidence. Show unresolved inventories and warnings. No matches means no matches in this snapshot within coverage.

**Verification.** A source job and a verification job have different IDs. Keep each comparison tied to its original source, revision and answers. Changing context invalidates the active comparison. Show old results as historical and offer reverification. If the server returns 409, avoid silently reusing stale evidence. Never infer combined test outcomes by adding individual results. Read baseline, candidates, blockers, actual test counts, failures, skips, resolved, remaining, introduced, original_unchanged, summary.decision and recommendation from the backend. A completed job can still be unverified. Do not promise arbitrary user-selected subsets when the backend controls which plans run.

## Ollama and the character

Use the existing regular qwen2.5:3b model through the backend. No direct browser calls to Ollama, no cloud dependency and no automatic downloads. Show three surfaces.

1. A compact character dialogue for scan highlights, questions, progress and final outcome. Use immediate deterministic status for routine events. Ask the local model only where an explanation helps.
2. A finding drawer with severity, priority, reachability, source path and lines, input evidence, assumptions, rationale and an explanation. Include shortcuts such as Why this priority, Where is it called, What was tested and What remains.
3. Clicking the character opens a contextual conversation panel. Keep the selected scan, finding and valid verification ID. Let users type supported questions and revisit previous answers. Show evidence and whether the engine was Ollama or deterministic. Keep the answer legible without covering navigation.

POST /scans/{s}/explain accepts question up to 400 characters, finding_id, verification_id, focus and mode. Focus values are auto, overview, priority, path, input, verification and action. Modes are auto and deterministic. Use engine, text, evidence and next_question from the response. Handle stale replies and ambiguous references. Use the separate context endpoint for edits.

The existing assistant is constrained to recorded facts. It supports contextual explanations, not unrestricted multi-turn reasoning. Keep conversation history in the UI and explicitly bind follow-ups to evidence. Ask for disambiguation when necessary. Heart calculations can be explained deterministically by the UI. Do not invent answers to unsupported questions. Any richer backend dialogue extension must remain read-only and grounded. The model never determines risk, selects fixes, starts execution or fabricates results.

## Minimal backend changes and offline packaging

- Preserve FastAPI, SQLite history, the bundled 26,695-record snapshot, cache, scanning, AST and mapping logic, context policy, Docker isolation, comparison, ranking, local Qwen, reports, existing endpoints and CLI demos. Avoid modifying proven analysis code to suit the mock data.
- Serve prebuilt frontend files from the same loopback origin as FastAPI or use an equivalent local arrangement. The middleware checks Origin against Host. Keep the loopback and same-origin protections. A permissive CORS change is insufficient. Handle the existing root redirect to /docs, Swagger assets at /assets and React route refreshes. Use a separate UI asset path. Preserve /docs, /openapi.json and API error responses. Never serve the working directory or database.
- Keep API additions narrow. Examples include an allowlisted demo catalog, read-only diagnostics or a genuine benchmark if existing routes are insufficient. Never add /apply, arbitrary shell commands or arbitrary host path access. Do not simulate successful imports, model switching, CPU controls, tests or settings changes. Keep unsupported configuration read-only with an explanation.
- Provide a one-command Windows startup path. Use the backend's .venv interpreter explicitly. Run offline setup for new or incomplete environments, including the bundled ReportLab 4.4.10, Pillow and charset-normalizer. The original launcher skipped an existing Phase 3 .venv, causing 14 missing-ReportLab failures. Bare pip can point to a different active venv.
- Support the user's per-user Docker location under `%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin` and the standard Program Files location without system-wide PATH changes. The server process must see Docker. Keep Linux containers, python:3.12-slim, the local wheel cache and existing isolation restrictions. No project tests on the host.
- Include compiled UI and local fonts/assets so users do not need Node or internet for ordinary startup. Include frontend source and lockfile for rebuilding with Node 22 or 24. Document CPython 3.12 x64, Docker Desktop with the preloaded image and Ollama with regular qwen2.5:3b as applicable. Scans and reports must work without optional local services. Never contact a cloud service automatically.
- Keep existing setup, tests and demos runnable. Include a short Windows guide for starting, stopping, troubleshooting, running the demo and checking results. Do not package .venv, node_modules, user scans, secrets, runtime databases or local model weights. Preserve the bundled advisory data and required offline wheels.

## Demonstration and acceptance

All results below are prior observations or explicit expectations. Run the integrated app to obtain fresh evidence. Never hardcode sample findings, elapsed times, labels, winners or test names.

| Sample | What to demonstrate |
| --- | --- |
| 05-context.zip | idna reachable, pyyaml no path found and requests unknown. Change context on idna while retaining original severity. |
| 06-source-change.zip | Same manifest, changed Python. Check that idna's path classification changes and stale source evidence is discarded. |
| 07-remediation.zip | Primary full demo. Staff access plus external input. Compare actual baseline, two single upgrades and combined candidate. |
| 08-regression.zip | A legacy directory key may break with newer idna. Expect the incompatible choices to be rejected if the relevant test really fails. This scenario still needs live verification. |

**Recorded Windows backend baseline for 07.** With Qwen preloaded, the earlier scripted flow including sample 05 took 438 ms to the first completed scan and 23.438 seconds overall, with 2.812 seconds of model loading separately. Both backend timing targets passed. The original and each candidate ran four tests with four passes and zero skips. Single upgrades each left one match. The selected plan-03 combined certifi 2026.5.20 to 2026.11.20 and idna 3.10 to 3.22. Both original matches were absent in the tested copy, no new matches were detected and the original files were unchanged. Two explanations used Ollama. These are historical backend results, not promises about the UI or arbitrary projects.

**Acceptance checks before delivery**

1. Run the original backend suite and new integration tests. Run frontend type checking, lint, production build, unit and browser tests. Preserve existing tests where applicable. Update mock-specific expectations explicitly and keep fixture tests separate from real end-to-end proof.
2. Start the packaged app from a clean extraction under a path with spaces. Test the actual served browser UI against FastAPI. Check ZIP upload, demo selection, folder handling, job progress, cancellation, refresh, history, context changes, verification linkage, explanation fallback and all five report downloads plus bundle.
3. Check visual fidelity with WebGL, on the small-screen fallback and with reduced motion. Test automatic walking, speech, manual exploration, skipping movement, stale events and repeated runs. Ensure signs work with zero, one and many findings. Check that a missing finding never displays as a successful fix.
4. Validate the unavailable-Docker, missing image, missing packages or tests, Ollama unavailable, invalid ZIP and changed-project cases. No fake passes or recommended fix without backend verification. Verify the original stays unchanged.
5. Where local services are available, run real Docker and Qwen through the UI. Compare the displayed recommendation and downloads with the API evidence. Keep the backend's original VEX in_triage treatment. Neither reachability nor no_path_found alone establishes affected or not_affected.
6. Benchmark first completed scan within 5 seconds and the full prepared demo within 40 seconds as targets. Report preload time, backend time, UI elapsed time and user waiting separately. Use a clearly labelled scripted demo with declared answers for repeatable timing. Preserve interactive mode. Do not claim the targets without a full integrated measurement.
7. Return the complete ZIP, concise launch instructions, a change summary, actual results and any remaining limitations. State which checks ran on Windows, Linux, with test doubles or with real services. If native Windows, WebGL, Docker or Ollama cannot be tested, say so and provide the precise remaining checks.

**Success criterion.** A judge can upload a real project, follow the character across islands, answer a context question, see priority change, inspect actual test outcomes, ask why a plan was chosen and download the matching evidence without opening Swagger or a terminal during the review. A missing prerequisite must remain visible and must never turn into simulated evidence.
