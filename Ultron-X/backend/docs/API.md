# Ultron X 0.4.0 API contract

The interactive documentation is served from local assets at /docs. The OpenAPI document is at /openapi.json. The base path for the following routes is /api/v1.

| Method and route | Use |
| --- | --- |
| GET /health | Status, limits, advisory dates, record count, revision and read-only sandbox_limits (cpu in cores, memory in MiB and timeout in seconds) |
| POST /scans | Multipart form with one field named file. Accepts a ZIP or supported standalone manifest. |
| POST /scans/folder | JSON body such as {"folder":"02-transitive"} under the configured project root |
| GET /scans | Recent jobs, newest first. Optional limit from 1 to 100 and offset. |
| GET /scans/{id} | Status, stage, percent, available counts, duration_ms or error |
| GET /scans/{id}/events | Server-sent progress events named scan. Supports after or Last-Event-ID. Replays recorded events and stops at the terminal state. |
| GET /scans/{id}/result | Full JSON report |
| GET /scans/{id}/questions | Editable questions and current answers for reachable findings. |
| POST /scans/{id}/findings/{finding_id}/context | Merge validated answers and recalculate this finding's priority. |
| GET /sandbox | Inspect the local Docker image without running a project or downloading anything. |
| GET /scans/{id}/plan | Generate version projections with the active cache and original review priorities. |
| POST /scans/{id}/verify | Multipart field file containing the same ZIP as the source scan. Requests Docker testing. |
| POST /scans/{id}/verify/folder | JSON with the original relative folder path. Requests Docker testing. |
| GET /scans/{id}/sbom | CycloneDX 1.5 component inventory. Parent edges are in the full report. |
| POST /scans/{id}/cancel | Request cooperative cancellation. Large parse operations may finish before cancellation. |
| DELETE /scans/{id} | Delete a finished scan and its events |
| DELETE /cache | Clear manifest, advisory and source analysis caches |

A successful submission returns HTTP 202 with an id. Poll for queued, running, completed, failed or cancelled. Only completed scans have a result. Percentages reflect milestones rather than time remaining. The eight-job capacity includes running work. Workers select supported manifests and bounded Python sources. New progress stages are source_analysis and contextual_risk. It reuses parsed records for unchanged manifest content, rebuilds relationships and checks the loaded data snapshot each time. Interrupted jobs are marked failed when the application restarts.

## Reading a result

- summary counts package-version entries by directory and groups duplicate advisory aliases for a given package version. The same advisory affecting two packages or projects can count twice.
- packages includes evidence paths, requirement line numbers when available, declared version constraints, available parent paths and relationship labels.
- edges describes package declarations and missing child entries. It does not describe calls between application functions.
- findings includes matching aliases, source URLs, available severity labels, optional context and published_fixes. Published versions are advisory range boundaries. They are neither compatibility recommendations nor test results.
- input reports the files considered, selected manifests, bytes read and cache hits. The existing bytes_read and manifest_fingerprint remain specific to manifests. The python_files, source_bytes, omitted_sources and source_fingerprint fields cover the selected Python input separately.
- catalog identifies the dataset used. warnings returns up to 250 messages.
- matched means at least one advisory entry matched a version. unresolved means the version is missing or insufficiently constrained. unknown means an advisory could not be evaluated. no_match_in_snapshot means the checked records yielded no version match. None of these statuses establishes overall safety.

## Dual interface additions

- Source findings include a threat object. The KEV state is listed, not_listed or unknown. The listed field identifies matching CVEs. EPSS and percentile are fractions from 0 to 1 or null. For multiple aliases the summary uses the largest observed score and the corresponding percentile. Context retains all available per-CVE data. Feed dates are recorded separately. Older results may lack these fields.
- The existing KEV rule keeps review priority at least high for a listed finding. Under policy 2.1, a reachable finding with EPSS at least 0.10 and no reported platform exclusion also receives at least high priority when the score is 0 to 29 days old at scan time. The threshold is a local triage choice. Future, stale, undated or absent scores cannot trigger this rule. Low scores do not reduce priority. The original assessment remains bound to its scan date when answers change.
- The archive and folder verification POST routes accept an optional strategy query parameter. Existing API calls default to minimum. Both user interfaces send balanced by default. The verification stores strategy and ranking_policy. An unsupported strategy returns HTTP 422. The source and verification IDs and all export routes stay unchanged.
- Compatibility checks run first. Only verified candidates participate. Urgent means high or critical review priority. Minimum maximises urgent fixes then reduces changed packages and version distance. If there are no urgent fixes it maximises total fixes first. Balanced maximises urgent fixes then twice the total resolved minus the number of changed packages. Coverage maximises total resolved then urgent fixes. Balanced and coverage prefer fewer changes then smaller version steps on ties. The final tie break is stable candidate order. Results cover tested candidates only.
- Settings reads catalog.feeds from health. The review export keeps full evidence in original.findings and comparison details in verification. VEX and SARIF include finding-level evidence. The SBOM identifies the source inventory and feed metadata. PDF summaries are abbreviated.

## Phase 2 additions

Use `findings[].assessment.classification` for every new scan. Allowed values are `reachable`, `no_path_found` and `unknown`. The older `findings[].reachability` mirrors this for projects containing Python and retains `not_assessed` for manifest-only input. The field `exploitability` remains `not_assessed`. Phase 1 reports stored before the upgrade remain unchanged.

- `finding_id` derives from scope, package, version and advisory. Always use it with the correct scan ID.
- `assessment.mapping` holds the package, CVE, supported versions, symbols, conditions and source URL, or null. The matched OSV record still controls version applicability.
- `assessment.call_path` contains the entry, supported local calls and the mapped call, with positions. `input_origin` is one possible source or null. `observations` counts visits to the representative symbol. It is neither a runtime count nor a count of unique paths.
- `assessment.reason_code` and `reason` explain the classification. `priority`, `rationale`, `questions`, `answers` and `history` describe review priority separately. The existing finding-level `context` remains reserved for advisory feed enrichment.
- `analysis` provides coverage, limits encountered, rule versions, worker status and optional Semgrep status. Its scopes use the same directory identifiers as findings. The worker considers scopes with source and either known package import names or function mappings.
- `summary.reachability` and `summary.priorities` are counts of findings. Each total equals `summary.version_matches`.

For a completed scan, GET questions returns a list, possibly empty. The keys of each question object name the allowed answers. POST a nonempty subset, for example

```json
{"answers":{"exposure":"staff","input_control":"external"}}
```

The response contains finding_id, previous_priority, priority and the revised assessment. A subsequent GET result includes the update. Writes are serialized in SQLite. Different keys merge, and the last committed answer for a given key wins. Set a key to `unknown` to remove its effect. Up to 20 changed answer sets are recorded per finding. Context edits do not rescan the project or append new worker events. Historical events reflect the original job. GET status shows the latest totals.

A missing scan or finding returns HTTP 404, an incomplete or pre-upgrade scan returns 409, and unsupported answers return 422. Questions are offered only when a supported path exists. The [example result](example-phase2.json) comes from a real scan of the 05-context ZIP.

## Phase 3 workflow

Use the **source scan ID** for questions, answers, SBOM and plan. Both verify endpoints explicitly request execution of the project's tests in isolated Linux containers. They return HTTP 202 with a **new verification job ID**. Poll that new ID using the existing scan status, events and result routes. Cancel and delete verification jobs independently. Verification history entries start with Verify. The result includes `kind=verification` and `source_scan_id`. A verification result cannot be used as a source scan. Deleting one job does not remove related jobs, which may have their own snapshots of project metadata.

For example, on the original scan use POST /api/v1/scans/{id}/verify/folder with the body below after scanning the folder through /scans/folder.

```json
{"folder":"07-remediation"}
```

Verification snapshots the source scan's answers at submission. Later answers do not alter prior verification reports. Use the same source form and relative filenames as the original scan. Verification refuses changed source, manifests or advisory revisions. Limited or ambiguous inventories can produce HTTP 422 during planning or a failed job after submission. The report preserves the initial plan and marks missing test and Docker evidence as unverified.

| Result field | Meaning |
| --- | --- |
| baseline | Original pins, actual installed packages, tests and rescan when available. Existing failures are listed separately. |
| candidates | Proposed changes, version projections, status, actual evidence if run, differences and selection reasons. |
| priorities and context_at_submission | The Phase 2 finding IDs, priorities and reported answers used for this run. |
| blockers | Reasons a reliable comparison could not proceed. Check per-candidate reasons as well. |
| tree_before and tree_after | Digests of all included project files at verification start and finish. For a ZIP these cover the uploaded copy. |
| summary.decision | verified only when there is a qualifying tested recommendation. Job completion alone does not imply this. |
| recommendation | Selected environment changes and reason, or null. No patch is applied. |

The additional stages include checking_revision, planning, checking_sandbox, baseline, testing_candidate, checking_original and selecting. See [Phase 3 limits and selection policy](PHASE3.md).

## Phase 4 review and export

All paths below start with **/api/v1**. Only completed Phase 2 or newer source results support the new review routes. Historical Phase 1 results remain available from their existing result route.

| Method and route | Behavior |
| --- | --- |
| GET /assistant | Check the local tag listing, model name and fallback availability. No generation occurs. |
| POST /assistant/preload | Send an empty JSON object to request local model loading without a scan. Check loaded and reason. |
| GET /scans/{id}/review | Use offset and limit for a prioritized view. Default page size 30, maximum 200. Optional verification_id query parameter. |
| POST /scans/{id}/explain | Request a contextual explanation. Pass verification_id in the JSON body when comparing tests. |
| GET /scans/{id}/reports/{format} | Download json, sarif, sbom, vex, pdf or bundle. Optional verification_id query parameter. The bundle includes all five exports. |

**Provisional events.** Matching events may contain summary.version_preview with package, version, scope and advisory ID. The first 25 version matches can be streamed across the events. The worker also exposes cached_lookups and, on a reusable scope, a source_reuse event with cached_scopes. Source and context processing may be pending. Review prioritises critical, high, manual review, medium and low in that order. Reachable findings come first within a band. The original result retains its original inventory order.

**Explanation request** uses the following example for sample 07.

~~~json
{
  "question": "Why does idna have this priority?",
  "focus": "priority",
  "mode": "auto"
}
~~~

- Optional **finding_id** selects a specific record. Otherwise a matching advisory ID or unique package in the question is used, falling back to the first prioritized finding. Specify an ID for ambiguous matches. An empty scan returns a coverage summary.
- **question** is optional and limited to 400 characters. **focus** may be auto, overview, priority, path, input, verification or action. **mode** may be auto or deterministic.
- **engine** identifies ollama or deterministic. The returned evidence and questions are separate from the natural language text. The next_question field suggests the most useful outstanding context question, or is null. Changing context always uses the existing context API. The optional **verification_id** must come from the same source scan.
- A verification job used as the source, an unrelated comparison or changed context returns HTTP 409. Omit the verification ID or verify again after changing context. Unknown IDs return 404. Bad formats, explicit ambiguity and unrecognised explanation parameters return 422.
- Exports always represent the source project. **review.json** includes the independently recorded verification job when requested. VEX retains original-project uncertainty. The existing **/sbom** and **/result** contracts remain available.

See [Phase 4](PHASE4.md) for PowerShell examples, reason codes, limits and output files.

## Limits and errors

The API requires Content-Length. Up to 1 MiB extra is allowed for multipart framing. Inputs are bounded to 100,000 ZIP entries, 5 GiB declared expansion, 256 selected manifests, 8 MiB per manifest and 32 MiB combined. Highly compressed manifests over 1 MiB and 200:1 are rejected. Paths with traversal, links, encrypted files and ambiguous duplicate names are rejected in ZIPs. The ZIP central directory must fit in memory. Only selected entries have their CRC checked. The worker does not extract the project tree. Scan local trusted projects only.

Source selection has independent size and count limits. See [Phase 2 coverage](PHASE2.md).

The parser caps package declarations at 15,000, links at 80,000, alternative versions per name at 128 and matches at 20,000. Split larger repositories by project. Folder scans skip linked entries and common cache or virtual environment directories. Nested archive contents are ignored.

HTTP 403 indicates an unexpected browser origin. HTTP 404 means an unknown ID. HTTP 409 means a state conflict. HTTP 411 requires a request length. HTTP 413 indicates an upload over the configured limit. HTTP 415 is an unsupported file type. HTTP 422 indicates invalid input. HTTP 429 means the queue is full. Errors found after admission are recorded as failed jobs. Always check the job status even after a 202 response.

## Module map

- api.py defines the local endpoints, same-origin checks and local Swagger assets.
- service.py manages worker threads, cancellations and temporary uploads.
- store.py stores history, progress events and cached manifest records through SQLAlchemy.
- ingest.py selects dependency and source files. manifests.py parses them and builds a NetworkX graph.
- catalog.py checks PyPI records using PEP 440 versions. update.py rebuilds the snapshot separately.
- engine.py combines evidence and matches. local.py exposes the same analysis from the command line.
- mappings.py holds reviewed symbol references. triage.py joins source evidence to version matches.
- analysis_runner.py supervises source.py and the optional local Semgrep command. risk.py owns the question choices and priority policy.
- remediation/snapshot.py validates the submitted revision. plan.py builds candidates and rechecks advisories.
- remediation/docker.py supervises the Docker CLI and sandbox/worker.py runs only in the container.
- remediation/workflow.py compares runs and decision.py ranks qualified alternatives.

- reuse.py reuses bounded evidence across scans. review/routes.py exposes the Phase 4 API. review/evidence.py validates links and ranks the findings. review/assistant.py handles local inference. review/formats.py and review/pdf.py export the evidence.

## Extended source evidence

The changes are additive. Older saved findings may lack these properties. Rescan to generate them. No new endpoint or input field is required.

- Both health and scan analysis expose `knowledge` with the active status, counts and revision when available. `catalogued_mappings` counts base and direct-call rules, excluding context-only notes. `mapped_findings` counts findings that have an applicable function rule in that scan.
- `analysis.usage_counts` partitions all findings into `reachable`, `no_path_found`, `package_used`, `imported_only`, `no_usage_observed` and `unknown`. The final four sum to `summary.reachability.unknown`. Never add usage totals to reachability totals.
- `assessment.usage` contains `level`, `detail`, up to four distinct package calls and up to two imports. These observations carry symbol, file and line. An import location is a syntax observation. The call list is separate from `assessment.call_path`, which is reserved for mapped API paths.
- `assessment.knowledge` may contain OSV source facts, CWE IDs, an operation area, a review condition and a reference. Missing values remain absent or null. No imported narrative or source excerpt is needed.
- `assessment.mapping.positive_only` marks an additional rule. An unmatched direct call may return `partial_mapping`. A manifest without application files retains its existing reason code. For such inputs, `knowledge.rule_limit` can explain why the additional rule could not run.
- Saved review JSON retains the full result. SARIF includes usage and knowledge within `properties.r5`. VEX keeps `in_triage` with the source observations and relevant review guidance. A package call by itself never creates a SARIF code flow. The PDF includes a short summary. The dependency inventory stays independent of call evidence.

## Coverage upgrade

Existing scan and review routes keep their existing fields. Earlier saved results may lack all the additions below. Rescan to obtain the new analysis. No network request is needed to resolve a reference.

- analysis.coverage records source counts, scopes, entry points, graph edge count, finding and mapping totals, rule_kinds, unknown_reasons, limitation_sites, dependency and packages. Package rows group by scope, name and version. Missing numeric entries in counters are zero. The parsed, excluded_tests_or_setup, incomplete and not_processed buckets partition accepted Python files. Unassigned files are a subset of not_processed. Omitted sources are separate.
- assessment.review_detail contains code, gap, expected, rule_kind, observation, next_step, optional parents and related_calls. Its primary code accounts for a missing source or ambiguous import where a direct rule could not be activated. assessment.reason_code remains available for older clients. Optional receiver_evidence records a specific opening location. Optional usage.settings and calls[].options are limited static observations.
- packages[].parent_evidence distinguishes submitted, annotation and release_metadata. These rows describe provenance. The original edges remain the source for graph and verification decisions.
- The review header exposes coverage. JSON retains the complete original scan. SARIF result properties carry reviewDetail and receiverEvidence. VEX retains in_triage. The PDF shows the first 200 findings by priority and the coverage summary shows up to ten package rows.
- The direct_rules count includes the additional_rules count. Matching requires the version engine and supplement fingerprint. See [scope and limitations](../../documentation/COVERAGE.md).
