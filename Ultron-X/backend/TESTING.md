# Ultron X Phase 4 testing guide

Use only the setup in README.md. Test projects contain metadata for comparison. Never run pip install on a sample requirements file.

## 1. Check the installation

Run **test_windows.bat** or use the activated environment.

    python -m pip check
    python -m pytest -q tests

The supplied snapshot should pass 187 tests. These exercise the backend itself, including offline use, cache invalidation, cancellation, input handling, advisory matching, database imports and update rollback. They do not execute an uploaded application's tests.

The original 42 tests remain unchanged. Run them separately with `python -m pytest -q tests/test_api.py tests/test_catalog.py tests/test_files.py`. The next 55 checks cover path evidence, input tracking, context changes and uncertainty.

### Windows retest after the Phase 2.1 correction

The previous test fixture intercepted the loopback connection used to start the Windows event loop. It caused three assertions and could trigger a secondary missing `_ssock` warning during cleanup. Run the updated batch file from the backend folder. No firewall, Python installation or dependency changes are required for this correction.

To check the three original failures and two additional guard checks in isolation, use PowerShell from the project root after setup.

```powershell
.\.venv\Scripts\python.exe -m pytest -q -W error tests\test_phase2.py -k "acceptance_context or simultaneous_answers or legacy_history or offline_guard"
```

Expected results are five passes for this subset and 187 passes for the complete suite. The async fixture lets AnyIO start its loop, then blocks both connect and connect_ex during the test. The guard does not permit application connections to localhost. It checks these Python methods in the pytest process. It is not a network sandbox for child processes.

### Phase 4 acceptance

Run **python -m pytest -q tests/test_phase4.py** to isolate the new checks. The model contract tests use a local test double. The Docker decision tests use controlled records. Neither replaces a live run. Follow [the setup guide](docs/PHASE4.md) for the separate local services.

1. With Docker and Ollama running, execute the first command below. Check the printed source and candidate results. The second command tests the legacy directory example. Keep each run's generated directory.
2. Inspect **timing.json** for the actual engine, time spent preloading, total elapsed time including preloading, first completed scan, tested candidates and target status. A null target means the complete automated comparison was not demonstrated.
3. Open both PDFs. Compare the per-finding details in the JSON, the advisory and path records in SARIF, the inventory in the SBOM and the original-project status in VEX. The original remains under review even after a verified alternative.
4. In the interactive demo choose staff access and external input. Ask “Where does idna get called?” and “Which tests ran?” Check the returned path and the evidence recorded for each run. Try different answers in a new session.
5. With Ollama disabled, confirm that **--deterministic** still produces the five reports for each sample. With missing Docker, there must be zero tested candidates and no verified recommendation. The strict acceptance command must return a failure.
6. For a timed cache comparison, use **python tools/benchmark_phase4.py**. An identical repeat should reuse two scopes. Editing one must invalidate that scope and change the count of reachable findings.

~~~powershell
.\demo_phase4_windows.bat --preload --require-ollama --require-verified --check-timing
.\demo_phase4_windows.bat --regression --require-verified
.\demo_phase4_windows.bat --interactive
.\demo_phase4_windows.bat --deterministic
~~~

The same flags work on Linux with **python tools/demo_phase4.py**. Tests and sample acceptance have different purposes. See [recorded observations](docs/RESULTS.md).

### Phase 3 verification

The 50 Phase 3 backend checks include decision tests using synthetic container responses. These exercise failure handling and scoring. They cannot establish a real application's test counts. To rerun only the original 97 use `python -m pytest -q tests/test_api.py tests/test_catalog.py tests/test_files.py tests/test_phase2.py tests/test_source.py`.

1. For an offline package check, run `.\.venv\Scripts\python.exe tools\check_phase3_cache.py`. This uses pip dry runs on the bundled demo wheels and checks each resolved set against the local snapshot. The four expected match counts are 2, 1, 1 and 0. This step does not run the application.
2. For Docker verification, follow [the setup guide](docs/PHASE3.md) and run `.\demo_phase3_windows.bat`. The result must show the status and concrete test evidence for each executed environment. If the sandbox is unavailable it must give no verified recommendation.
3. For a strict acceptance test, use the following command with a fresh report filename. It requires all four expected tests to pass on the baseline, both individual changes and the combined change. Each individual change must leave one match and the combined change must leave none and be selected.

```powershell
.\.venv\Scripts\python.exe tools\demo_phase3.py --require-verified --output phase3-run.json
```

On Linux, use `python tools/demo_phase3.py --require-verified --output phase3-run.json` after activation. Verify the full run on the presentation machine. The performance targets are still open. Do not run pytest inside a sample directory or run a submitted project's tests on the host.

### Check the API with the Phase 3 sample

1. Submit 07-remediation.zip through POST /api/v1/scans. Fetch the completed scan's questions. For idna submit staff access and external input using the context endpoint. This makes both advisory matches high or critical in the demonstration scenario.
2. Request GET /api/v1/scans/{scan_id}/plan and inspect the two individual proposals and one combination. Every preview must be unverified.
3. Request POST /api/v1/scans/{scan_id}/verify with the same ZIP. Poll the returned verification job ID. Open its result, check blockers, installed versions, the individual test outcomes and the two tree fingerprints. A completed API job can legitimately produce an unverified decision.
4. Change only a Python file in a private copy, then submit that copy for verification against the prior scan. It must refuse the mismatched revision. Rescan before testing a different revision.

## 2. Run the Phase 2 demonstration

Use `demo_windows.bat` or `python tools/demo_phase2.py` in the active environment. It calls the real FastAPI handlers in process using a temporary database. It creates two ZIPs in memory with identical paths and manifests. Only formatting.py differs. The app is never executed.

Check the first result for a supported path from app.py to formatting.py, a possible input on line 7 and all three classifications. Watch the priority change when the deployment answers change. On the next scan, verify that the manifest fingerprint is identical, the source fingerprint changes, the manifest cache is hit and the former call path disappears. Run the script again for a fresh history.

## 3. Check the API manually

Start the server, open http://127.0.0.1:8000/docs and run GET /api/v1/health. Confirm the database has records. For each ZIP below, use POST /api/v1/scans, then GET /api/v1/scans/{scan_id} and GET /api/v1/scans/{scan_id}/result. Substitute the returned id each time. Inspect the input, summary, packages and findings fields.

| ZIP in samples/zips | Packages | Unresolved | Version matches | What to verify |
| --- | ---: | ---: | ---: | --- |
| 01-pinned.zip | 1 | 0 | 3 | The requirements file has an exact requests version. Each match has an advisory ID and source link. |
| 02-transitive.zip | 5 | 0 | 15 | The sample project declares one direct package. The lock contains four children. Inspect the dependency path for urllib3. |
| 03-unresolved.zip | 3 | 3 | 0 | All versions remain unresolved. The warning tells you what evidence is missing. |
| 04-alternate.zip | 1 | 0 | 1 | Compare with the first ZIP. The version changed and fewer records match. This does not verify a fix. |
| 05-context.zip | 3 | 0 | 3 | One reachable, one no path found and one unknown. |
| 06-source-change.zip | 3 | 0 | 3 | Zero reachable, two no path found and one unknown. |
| 07-remediation.zip | 2 | 0 | 2 | A project with existing tests for Docker verification. |
| 08-regression.zip | 2 | 0 | 2 | A directory lookup with an existing key contract. |

Counts use the original database and may change after an update. The ZIPs contain the same eight small folders under samples. The lock in the second sample is a hand-authored metadata fixture. All results are computed by the same backend used for your own projects.

### Edit a context answer in Swagger

1. Choose the completed 05-context scan. Under Context request `GET /api/v1/scans/{scan_id}/questions` and copy its finding_id.
2. Use `POST /api/v1/scans/{scan_id}/findings/{finding_id}/context` with each of these bodies in order. Only supplied answers change.

| JSON body | Expected priority | Reason |
| --- | --- | --- |
| `{"answers":{"exposure":"public"}}` | high | Public access is reported. |
| `{"answers":{"exposure":"staff"}}` | medium | Restricting access alone gives no assurance about the input. |
| `{"answers":{"input_control":"external"}}` | high | Staff may process content created by outsiders. |
| `{"answers":{"exposure":"unknown","input_control":"unknown"}}` | medium | The reported context is reset. |

3. Fetch the result again. The advisory severity stays MEDIUM, and the code evidence is unchanged. The assessment history records the transitions. A wrong choice returns HTTP 422.
4. Upload just the 05-context requirements.txt. All three assessments must be unknown. Check that the legacy reachability field still reads not_assessed.

The two prebuilt ZIPs have distinct top-level folders, so both path-sensitive fingerprints differ. Use the demo script, scan the two folders directly, or edit only formatting.py in a private copy and rescan that same folder to isolate a source change.

## 4. Test the entire HTTP route

Leave the server running. In a second terminal from this directory run the command below. It submits the eight archives, checks progress streams, downloads results and component inventories, then deletes only the jobs it created.

    .\.venv\Scripts\python.exe tools\smoke.py

Linux users can run python tools/smoke.py with the environment active. Expect OK on the final line. For a custom port set R5_PORT in both terminals.

## 5. Check repeat runs and incomplete inputs

- Clear the cache from DELETE /api/v1/cache, then scan 02-transitive.zip twice. The second report should show two cached manifests. Version matches should stay the same.
- Submit the folder request {"folder":"02-transitive"} with the default project root. Expect four transitive dependencies. The ZIP includes one more directory level, so paths differ.
- Upload a text file renamed broken.zip. Expect the job to fail with a readable archive error. The API must remain responsive.
- Disconnect external networking and repeat the Swagger and sample scans. Localhost remains available.
- Stop and restart the server. Completed API results should remain listed until deleted.

## 6. Optional size check

    python tools/benchmark.py --entries 100000

This generates a temporary ZIP containing one manifest plus tiny placeholder files. It runs three scans and prints timings. The test includes bounded source selection. The synthetic manifest has no reviewed mappings, so the AST worker does not run. Archive creation, HTTP upload and remediation are excluded. The first run has a cold manifest cache. The next two reuse parsed metadata. For the earlier size measurements see docs/RESULTS-PHASE2.md.
