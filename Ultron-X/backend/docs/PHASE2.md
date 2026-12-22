# How Ultron X investigates a finding

A dependency path explains why a package is present. A call path explains how an application might call an affected API. Ultron X keeps the two kinds of evidence separate. Both come from the supplied files. Ultron X neither imports the scanned package nor executes the application.

## Read the result

Start with `summary.reachability`. For the evidence behind a count, open a finding's `assessment` object.

| Classification | What Ultron X established | How to use it |
| --- | --- | --- |
| reachable | A supported application entry point can lead to an API covered by a reviewed mapping. | Read the path, the required conditions and the input origin. Confirm deployment context. |
| no_path_found | At least one supported entry was analysed and no supported path was identified within coverage. | Check omitted entry types, templates, plugins and library internals before lowering urgency. |
| unknown | Evidence is insufficient for a decision. | Start with reason_code and the scope's limitations. Obtain the missing source, version or mapping when possible. |

A reachable finding remains a review lead. Every finding retains its version evidence, advisory IDs, original severity labels, source references and published version boundaries. Phase 2 makes no exploitability or verified remediation claim.

## Evidence within unknown findings

Each finding has one reachability classification. Unknown findings also carry a level of evidence about package use. Counts describe findings, so 57 matches for one distribution may all refer to the same call site.

| Dashboard label | Evidence | Next check |
| --- | --- | --- |
| Package called | A supported entry reaches a package call. A specific affected operation remains unconfirmed. | Compare the symbol and file location to the operation and its conditions. |
| Import only | An import statement appears in application code. No supported call was traced. | Check whether the importing code executes and how it is reached. |
| No direct import seen | The parsed application files lack an observed direct import under the known names. | Check indirect dependencies, dynamic imports and other entry points. |
| Usage unresolved | There is insufficient evidence, for example a missing module mapping, a shadowed name or unavailable source. | Check the manifest, available application files and analysis limits. |

Package usage alone does not alter priority, change the VEX state or unlock deployment questions. A call, even to a mapped API, cannot establish the runtime values, deployed configuration or actual exploitability.

## Replay the example

In the supplied 05-context sample, app.py starts the script on line 11 and calls preview on line 12. The function collects a possible input at line 7 and passes it to display_name at line 8. That function calls the imported API on formatting.py line 5. The alias resolves to idna.encode. The catalog independently matches the pinned idna version. Input ownership still requires deployment evidence.

The PyYAML match has a reviewed mapping and no supported call in this application. The extended rule for Requests looks for direct archive resource handling. No such call appears in this example, so its status remains unknown. Both remain visible. In 06-source-change the display function only trims the text. The same version matches remain. This comparison demonstrates a source change and makes no claim that the change is a suitable fix.

## What the analysis covers

1. **Selection.** Read supported manifests and a separate selection of .py files in memory, using the ZIP and folder protections from Phase 1. The source limits are 1,500 files, 256 KiB each and 8 MiB total. A ZIP source over 64 KiB compressed by more than 200 to 1 is omitted. Source limits preserve the inventory, mark incomplete coverage and prevent an unsupported negative verdict. The first 20 omissions are recorded. The selection order follows ZIP entries or sorted folder traversal. Ignored environments and cache directories are outside scope.
2. **Identity.** Each source belongs to its nearest parent directory containing a supported manifest. Unassigned files are counted separately. Manifest and source fingerprints hash sorted relative paths and file bytes separately. The source fingerprint includes selected test and setup files even though they are excluded as runtime evidence. It changes if the enclosing ZIP directory changes. The service caches parsed manifests and can reuse bounded evidence in memory when the source, scope, targets, rules, evidence revision, worker and interpreter match. Deployment answers are separate.
3. **Mapping.** The bundled OSV snapshot provides the version match. A mapping must match the normalised package, one of the advisory identifiers and the reviewed range. Rules are maintained in the backend. Uploaded rules are never used. Multiple candidate versions, unsupported versions and missing mappings remain unknown. Updating OSV does not expand the set of reviewed APIs.
4. **Analysis.** For scopes with known module names or relevant mappings, the backend sends source bytes to a short-lived Python worker through a pipe. It parses UTF-8 and UTF-8 with BOM. No setup script or package resolution runs. The parent enforces a 25 second process timeout. Per scope the worker limits syntax nodes to 200,000, analysis steps to 160,000, graph edges to 5,000 and nested local calls to 16. This isolates parser failures from the API. The worker is not an operating system sandbox.
5. **Entry points.** Ultron X recognises standard main guards, module calls in a single application file or conventional main, app, cli, manage and __main__ modules, and selected Flask and FastAPI route decorators on recognised application or router objects. A route is a potential entry. The scanner cannot confirm a router was mounted or a feature deployed. The worker excludes setup.py, conftest.py, test_*.py, *_test.py and sources inside test, tests and testing directories.
6. **Tracing.** Static imports, simple aliases, common src layouts, relative imports, local functions and awaited calls are supported. The worker records separate graph nodes for individual call sites and uses NetworkX to recover an evidence path. Assignments, common expression forms, positional and keyword arguments, and simple returns carry possible input origins. Recognised origins include input(), standard input, sys.argv, selected Flask request data and possible route parameters. A path with an observed origin is preferred when more than one path is available. Each finding exposes a representative path. A null origin does not imply a trusted value.
7. **Uncertainty.** A supported positive path can coexist with limits elsewhere. Without a positive path, detected dynamic calls, ambiguous bindings, missing entry points, unsupported constructs and parsing failures can produce unknown. An unmatched transitive call path remains unknown if library internals would be needed. A direct call to a transitive package can still be supported.

Static coverage is incomplete. It does not fully model classes, decorators, runtime import hooks, module import side effects, generated code, branch feasibility, sanitisation, templates, background job registration or library internals. Results can miss real calls or include paths that a deployment never executes. In particular, calling a wrapper from another package does not automatically establish a path to an underlying API. Inspect `analysis.scopes` for recorded limitations. A clean list does not prove comprehensive coverage.

## Additional advisory coverage

The supplement includes 80 package and advisory review notes. The database defines 31 direct rules. The matching code supplement adds 24 further direct rules, leaving 25 review notes without a direct rule. See [coverage](../../documentation/COVERAGE.md). The source ID on each record links to the OSV entry for the package and the matched version. The review notes are local guidance. They do not come from a language model.

The expanded rules cover selected operations in Pillow, requests, Brotli, brotlicffi, orjson, PyJWT, python-multipart, Jinja2 and aiohttp. See [database rules](../rules/operations.json) and [additional rules](../r5/operation_rules.py) for IDs, APIs, parameters and gates. Limited receiver tracking covers Pillow image factories, Brotli decoder objects, Requests sessions and urllib3 pool managers. A matching method name on an unknown object is insufficient.

For example, a call to save an image with an explicit JPEG format may satisfy a JPEG writer rule. An unrestricted open, a filename extension or a different format cannot satisfy that same rule. A matching API still needs review of its runtime conditions. A miss on an additional rule leaves the status unknown because indirect library paths remain possible.

The original rules below retain their existing version restrictions and ability to return a bounded negative result.

## Mapping sources

The ranges below constrain Ultron X's supported API surface. A matching advisory record is also required. For Django, the snapshot checks each supported release branch separately. The reference URL for each mapping appears in the result and in r5/mappings.py.

| Package and supported API | Reviewed advisories | Coverage note |
| --- | --- | --- |
| idna, encode and core.encode | [CVE-2024-3651](https://github.com/kjd/idna/security/advisories/GHSA-jjg7-2v4v-x38h), [CVE-2026-45409](https://github.com/kjd/idna/security/advisories/GHSA-65pc-fj4g-8rjx) | From 2.0. The second mapping stops before 3.14 because some relevant API changes preceded the final patch boundary. |
| PyYAML, full_load, FullLoader and load with an explicit FullLoader | [CVE-2020-1747](https://github.com/advisories/GHSA-6757-jp84-gxfx), [CVE-2020-14343](https://github.com/advisories/GHSA-8q59-q68h-6hv4) | From 5.1. A safe loader does not satisfy the FullLoader condition. A loader the scanner cannot resolve leaves the target uncertain. |
| Werkzeug, [security.safe_join](https://werkzeug.palletsprojects.com/en/stable/utils/#werkzeug.security.safe_join) | [CVE-2024-49766](https://github.com/pallets/werkzeug/security/advisories/GHSA-f9vj-2wh5-fj8j), [CVE-2025-66221](https://github.com/pallets/werkzeug/security/advisories/GHSA-hgf8-39gv-g3f2), [CVE-2026-21860](https://github.com/pallets/werkzeug/security/advisories/GHSA-87hc-h4r5-73f7), [CVE-2026-27199](https://github.com/pallets/werkzeug/security/advisories/GHSA-29vq-49wr-vm6x), [CVE-2026-102598](https://github.com/pallets/werkzeug/security/advisories/GHSA-g6x2-hccm-hh4m) | From 2.1. Deployment platform questions distinguish Windows, older Python on Windows and NTFS where relevant. The scanner host does not determine the deployment. |
| Django, utils.html.strip_tags and utils.html.urlize | [CVE-2024-53907](https://www.djangoproject.com/weblog/2024/dec/04/security-releases/), [CVE-2024-38875](https://www.djangoproject.com/weblog/2024/jul/09/security-releases/), [CVE-2024-41990](https://www.djangoproject.com/weblog/2024/aug/06/security-releases/), [CVE-2024-45230](https://www.djangoproject.com/weblog/2024/sep/03/security-releases/) | 4.2 through 5.1 series. Only direct Python API calls are covered. |

## Priority policy 2.0

The review policy is an engineering choice for the demo. It is not a calibrated risk prediction. All priority changes carry reason codes. Users can edit answers without re-uploading source. Policy changes should be versioned and accompanied by updated tests.

- Start at the highest recognised severity label. Treat moderate as medium. Missing labels require manual review. Preserve the original labels in every case.
- A missing path or unknown result alone never lowers priority. A supported path generates questions about access and content origin. Some mappings add a deployment platform question.
- If a required platform condition is reported absent, lower a rated finding by one level, with a floor of low. Confirm this across all deployments.
- Otherwise, reported outside content or public access without fixed content sets a floor of high. Staff may forward content created by customers.
- Restricted or local access with fixed developer-controlled content may lower a rated finding by one level. A possible observed input blocks this reduction and generates a conflict reason. Staff-only access on its own does not lower the baseline.
- An optional local KEV listing keeps the priority at least high and at least the original severity. EPSS and NVD enrichment remain visible when imported. No missing score is treated as zero.

Questions and answers apply to the finding in that scan. Check all reachable uses before reporting fixed content or excluding a deployment condition. The last 20 changed answer sets are retained with timestamps and priorities. A new scan starts without answers. Context does not change source evidence.

## Optional Semgrep check

The default scanner uses the simple call patterns from rules/inputs.json directly in the AST worker. The file is also a local Semgrep ruleset. To run an independent check, set R5_SEMGREP to an absolute path to a trusted, locally installed Semgrep executable before starting the API. Do not point it at the submitted project. The executable and its dependencies are not in the ZIP.

The adapter uses a private temporary folder with generated file names, a local rule file, one job and disabled metrics and version checks. It discards output snippets and only reports recognised rules and positions, capped at 100 locations. It removes its temporary copies on normal exit. Check your installed version against the [Semgrep CLI reference](https://docs.semgrep.dev/cli-reference). Leave the variable unset to use only the bundled engine. The external command has a 30 second timeout. It is optional and does not override the static classification.

Read `analysis.semgrep.status` as disabled, not_needed, completed, partial or unavailable. Additional locations do not prove that the input reaches a mapped API. Native Semgrep execution was unavailable during release testing.

## Privacy and later verification

The backend deletes its temporary upload after processing. The history contains metadata, identifiers, path and line evidence, hashes, answers and summaries. It does not store the Python text. Protect the local data folder and remove old scans when finished. Do not point R5_DATA_DIR inside the source project.

For Phase 3, require the developer to select or resubmit the project. Recompute both fingerprints before reusing this analysis. Reanalyse changes or incomplete selections. These fingerprints cover selected files only. Capture a separate whole-tree revision of the disposable baseline including tests, fixtures and configuration before any sandbox comparison. Phase 2 makes no claims about files it did not read.
