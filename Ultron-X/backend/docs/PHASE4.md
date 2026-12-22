# Phase 4 | Local review, reporting and demonstration

Ultron X 0.4.0 keeps the existing scanner, context policy, advisory data and Docker comparison. The new layer uses saved evidence. It never writes a patch to the application, changes a dependency pin or lets a language model choose the winner.

## Run the release on Windows

1. Extract the whole ZIP into a new writable folder. Do not copy a virtual environment from the previous release. Use 64-bit Python 3.12.
2. In the extracted backend folder run **test_windows.bat**. It installs the backend and PDF dependencies from bundled wheels. For an existing environment, run **setup_windows.bat** once to install the new packages.
3. Start Docker Desktop in Linux container mode. The previous Phase 3 image can be reused. Only if the image is absent, preload it with the instructions in [Phase 3](PHASE3.md). The Phase 4 launcher checks both common Windows Docker Desktop folders when the Docker command is missing. This change applies only to the launcher's process.
4. Start Ollama. Use **ollama list** to check for the regular **qwen2.5:3b** tag. Reuse it if it is already present. A different tag, including a coder variant, does not qualify. If needed, use **ollama pull qwen2.5:3b** once while online. Ultron X never downloads a model. Docker, Ollama and their large images are separate local prerequisites for the full demo.
5. With the local resources prepared, disconnect external networking and keep loopback enabled. Launch the normal demo.

~~~powershell
.\demo_phase4_windows.bat --preload
~~~

The demo runs without a separate Ultron X server. It creates temporary history and calls the FastAPI handlers in process. Each run writes a new dated directory under **demo-runs**. Open **07-remediation/summary.pdf** first. The **coverage** directory shows all three reachability classifications. The other directory holds the comparison. The initial explanation is generated concurrently with Docker and covers priority before testing finishes. The comparison reports and a second explanation use the completed verification result. The two model responses are stored in **explanation.json** and **comparison-explanation.json** with their evidence and engine status.

| Command suffix | Purpose |
| --- | --- |
| --preload | Load the local model with an empty request. Report setup time separately and include it in including_preload_ms. No downloading occurs. |
| --interactive | Choose the deployment answers and ask follow-up questions after export. Press Enter for a default answer or to leave the question loop. |
| --deterministic | Do not contact Ollama. Keep the same evidence, priority and verification rules. |
| --regression | Substitute sample 08 for sample 07. |
| --require-verified | Fail unless the selected sample's Docker acceptance conditions hold. |
| --require-ollama | Fail on fallback. |
| --check-timing | Require scripted answers, real local inference, the Docker acceptance result and both time targets. |
| --output DIR | Use a new folder outside samples. Existing folders are refused. |

For the full check, run the following in PowerShell.

~~~powershell
.\demo_phase4_windows.bat --preload --require-verified --require-ollama --check-timing
~~~

On Linux, after [installing from the offline wheels](../README.md), use **python tools/demo_phase4.py** with the same options. The normal demo can finish successfully with missing services. Inspect the engine, test counts and blockers before interpreting its output.

## What to demonstrate

**Coverage.** Sample 05 shows a supported call path, a search that found no path and insufficient mapping evidence. Open the finding pages in the PDF to compare the reasons. A missing path cannot establish safety.

**Context.** The default answers report staff access and external content. They are scenario assumptions. The backend updates idna's priority while retaining the original severity. Use interactive mode to compare internal and external input. Different answers can legitimately change the selected candidate.

**Combination.** Sample 07 requests a baseline, two separate upgrades and a combined upgrade. Strict acceptance requires all four named tests to pass in every environment. The two singles must each leave one match, the selected combined change must leave none, and the original must remain unchanged.

**Regression.** Sample 08 models a directory with existing keys produced using transitional name processing. A test requires the key for the example domain containing the German sharp s to match its historical entry. The bundled newer idna implementation ignores the transitional flag. This creates a compatibility question even when an upgrade removes advisory matches. The test exercises the application's result and never checks the installed version. Run the following to measure it.

~~~powershell
.\demo_phase4_windows.bat --regression --require-verified
~~~

The acceptance check expects both changes that include idna to introduce a failure of **test_existing_directory_key** and expects the certifi-only option to qualify with one remaining issue. This is an expectation to test. Only actual Docker evidence can establish the outcome. Neither the ranking code nor the report generator reads sample expectations. Never install sample pins in the backend or run sample tests on the host.

**Missing evidence.** With no usable sandbox the decision remains unverified. The PDF contains the reason. The JSON separates planned version projections from observations. Tests that did not run never count as passes.

## Ask about your own project

Open the API with **start_windows.bat**. The [API guide](API.md) describes the upload, questions, context and verification routes. Use the original scan ID for review and export. A verification job is optional and must belong to that exact source scan and its current answers.

Example with both IDs populated in PowerShell, after the scan and verification jobs have completed.

~~~powershell
$base = 'http://127.0.0.1:8000/api/v1'
$scan = 'YOUR_SOURCE_SCAN_ID'
$job = 'YOUR_VERIFICATION_JOB_ID'
$review = Invoke-RestMethod "$base/scans/$scan/review?verification_id=$job"
$review.findings | Select-Object package,advisory_id,priority,classification,finding_id
$body = @{
    finding_id = $review.findings[0].finding_id
    verification_id = $job
    question = 'Which changes were tested and what remains?'
    focus = 'verification'
} | ConvertTo-Json
$reply = Invoke-RestMethod -Method Post -Uri "$base/scans/$scan/explain" -ContentType 'application/json' -Body $body
$reply.engine
$reply.text
Invoke-WebRequest -UseBasicParsing -Uri "$base/scans/$scan/reports/bundle?verification_id=$job" -OutFile "review-$scan-$job.zip"
~~~

If there are no findings, there is nothing to index. Call explain with an empty JSON object for a coverage summary. For a scan without verification, omit the verification ID from both the URL and JSON. Avoid sharing exported reports or pasting sensitive source in free-text questions. They can identify project paths and test names.

## Local explanations

The backend sends a bounded JSON question, the classification, priority, input and path indicators, reason codes, reported answers and summary test status to the fixed service at 127.0.0.1 port 11434. For a linked comparison it sends the baseline, selected candidate ID, blockers and counts for up to four candidates with the selected one first. It reports the number omitted. Full details remain available in the linked reports. It does not automatically send source files, file paths, names of tests, raw reports, uploads or logs. A question is user-provided text and is included verbatim apart from surrounding spaces. Ultron X does not keep a chat transcript. Context answers persist through the existing SQLite workflow.

The assistant nominates the next unanswered deployment question when one is available. The model interprets the question, organises two topics and chooses an applicable review point from the supplied schema. Ultron X validates the entire response and renders the explanation using recorded evidence. This is controlled language. Open-ended model prose, tool calls and model-supplied counts, verdicts or fixes have no authority. To ask about a specific finding across several requests, keep its ID. To change a context answer, use the context route. Questions cannot change answers.

An explicit explanation is the only operation that requests generation. The assistant status endpoint checks the locally listed tag without loading the model. Ultron X refuses a tag marked as remote, ignores HTTP proxy environment variables, does not follow redirects and limits response size. Use a trusted local Ollama installation with cloud features disabled for an offline demonstration. The backend does not administer the external Ollama service. Set **R5_OLLAMA=off** before launching to skip model access entirely. A malformed reply, missing tag, timeout, unavailable server or failed validation yields a deterministic answer and reason code. Preloading sends a separate empty request, also capped at 60 seconds. The status check budget is 2 seconds. The complete generation request has a 60 second budget, including a cold model load.

## Report contract

| File | Purpose |
| --- | --- |
| summary.pdf | Local PDF with a ranked overview, baseline and candidate comparison when attached, and a source coverage page for new scans and evidence for up to 200 findings. Long text is abbreviated. Unsupported font characters use escaped text. |
| review.json | Full original result, ordered finding IDs, catalog revision, dates, context history, limits and optional complete verification report. Use this for all paths, identifiers and individual test outcomes. |
| findings.sarif | SARIF 2.1.0 rules and results. A call site is the primary location when supported. Otherwise use declaration evidence. The full supported path is emitted as a code flow. |
| inventory.cdx.json | CycloneDX 1.5 components with unambiguous parent edges, local scope and version metadata. Unresolved versions have no invented package URL or version. |
| triage.vex.json | CycloneDX 1.5 vulnerability analysis for the original components with priority, call evidence, declared context and the basis for further investigation. |

A version match identifies an affected release in the snapshot. No Ultron X static classification proves runtime exploitability. Every current VEX statement stays **in_triage**. Testing another environment cannot mark the original resolved. Review the specific detail and action on each record. The SBOM reflects declared and locked inventory with the original uncertainty. It cannot guarantee every runtime dependency was inventoried. The archived results keep the advisory build date. An absent verification job never triggers a search for a similarly named project.

## Performance and reproducibility

The matching progress stream includes up to 25 early advisory identities. These are provisional version matches. Wait for completion to display priority or reachability. Each store has a thread-safe 8 MiB cache of at most 1,024 entries for advisory lookups and successful source analysis results. No raw source is retained in that cache. The existing SQLite manifest cache remains separate. Clearing the cache clears both. Process restart clears in-memory entries.

The source key covers file contents and paths, target APIs, mapping revision, rule bytes, Python version and the worker implementation. A changed file causes its entire manifest scope to be reanalysed because imports and call paths can cross files. Unchanged independent scopes can be reused. Context and risk are recomputed every time. The optional Semgrep adapter still executes when configured. Advisory keys include the snapshot revision, package and version. Docker comparisons and local model responses are never replayed from this cache.

Use **python tools/benchmark_phase4.py** for cold, repeated and single-scope edit measurements. It checks that the changed call path disappears. It measures static processing on two tiny directories. The demo's **timing.json** separately records the preload response and duration when requested, overall time including setup, first completed scan, verification time, total time, model use and acceptance. The measured demo interval runs from the first submission through writing both report sets and both explanations. It excludes installation, program startup and subsequent questions. Human choices are timed only in interactive mode, which cannot certify the performance targets. A missing service leaves full timing acceptance null.

See [measured results](RESULTS.md). Format references include [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs), [Ollama chat](https://docs.ollama.com/api/chat), [CycloneDX schema](https://github.com/CycloneDX/specification/blob/1.5/schema/bom-1.5.schema.json) and [OASIS SARIF](https://github.com/oasis-tcs/sarif-spec/blob/main/sarif-2.1/schema/sarif-schema-2.1.0.json).
