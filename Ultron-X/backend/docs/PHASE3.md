# Phase 3 | Remediation and isolated verification

## Run a comparison

Start with **samples/07-remediation**. The project displays domain names and checks for a local certificate data file. It has four existing pytest tests. The demo deliberately uses old dependencies inside a disposable Linux environment. Keep them out of the backend and your normal application environments.

1. On Windows use Docker Desktop in Linux container mode. On Linux use a local Docker Engine. Check `docker version` from the same terminal as the backend.
2. Preload the official image with `docker pull python:3.12-slim` while connected. For an offline machine, run `docker save -o python312.tar python:3.12-slim` on a trusted machine of the same architecture, transfer it and run `docker load -i python312.tar`. The image is a separate resource. Ultron X never pulls it.
3. Extract the complete ZIP and run `test_windows.bat` in backend. On Linux follow the [installation instructions](../README.md). The demo wheel cache is already populated.
4. Disconnect from external networking and run `demo_phase3_windows.bat` or `python tools/demo_phase3.py`. It uses a temporary local history and the real in-process API. Rerunning starts a new comparison.
5. For a strict check use `python tools/demo_phase3.py --require-verified --output phase3-run.json` from the activated environment. This requires four passing tests in each of the four environments, the expected advisory counts and a verified combined choice. Use a new output name each time. A normal demo can complete with a truthful unverified result.

The demo reports staff access with outside content as a scenario assumption. This changes idna's review priority while preserving its catalog severity. It then proposes upgrading certifi, upgrading idna, and changing both. Inspect the original findings, per-candidate installed versions, tests, advisory changes and final rationale. Any unverified run has no verified recommendation. The [release evidence](RESULTS.md) distinguishes measured data from untested behavior.

## Your own project

Use only projects you own and trust. Remove credentials and private data before submission. A local container reduces exposure but cannot make arbitrary hostile code safe or guarantee trustworthy tests. A deliberately dishonest test suite can misrepresent behavior.

- Prepare a dedicated folder of trusted Python wheels for the original versions, proposed upgrades, transitive dependencies and required test helpers. Supply wheels compatible with the local Linux image and Python 3.12. No source distributions, remote package indexes or host installations are used for submitted projects. Project wheels are kept separate from the backend wheels.
- In PowerShell set `$env:R5_WHEELHOUSE = 'D:\R5Cache\wheels'` before starting the server. On Linux use `export R5_WHEELHOUSE=/path/to/wheels`. The demo script deliberately uses the bundled wheel folder. Custom caches are local trusted inputs. Independently review their provenance and integrity.
- Run `start_windows.bat` and open [local Swagger](http://127.0.0.1:8000/docs). Submit one self-contained project using a folder under R5_PROJECT_ROOT or a ZIP. Prefer exact pins in requirements.txt. Include the full tests, fixtures and application sources. Answer any context questions first.
- Inspect GET /api/v1/sandbox and the scan's plan route. To request tests, resubmit the same archive to the verify route or the same folder name to verify/folder. Use the new job ID with the normal status and result routes. See [API examples](API.md). Background verification can be cancelled. A completed job may be unverified.
- Review the environment changes in the selected candidate. Ultron X installs overrides in each separate container and preserves your original manifests. Apply any chosen version edits and regenerate locks yourself. Verify again in the real deployment stack.

## How proposals are chosen

A version boundary from an advisory is an upgrade lead. Ultron X prefers the closest newer stable wheel at or beyond the first published boundary and considers the newest cached stable alternative. When no usable newer wheel is present, a published boundary can be shown as unavailable. A cached older alternative can still leave a finding unresolved. Filenames establish availability for planning only. Pip determines installability.

Candidates include changes to affected packages and their immediate parents. A parent-only change releases locked transitive descendants from the exact pin list and lets pip resolve them again. Explicitly declared packages and targeted versions stay pinned. A flat requirements file alone gives no reliable parent graph. The planning projection compares only the explicit changes. The final comparison uses the full resolved installation, including added, removed and changed transitive packages.

Ultron X prioritises up to five targets by the number and priority of associated findings. It tries at most two versions per target and 16 candidate environments. Individual changes and coordinated alternatives are considered before further subsets. The search record lists omitted targets and counts. This is a bounded search. A selected plan is the best qualifying result within that search. A manual configuration or input-handling suggestion is always unverified.

## Conditions for a recommendation

1. Recheck the same manifest fingerprint, Python fingerprint and catalog revision. Accept one unambiguous pinned inventory of up to 200 package entries. Newly added non-Python assets outside the original scan selection are first captured when verification begins.
2. Hash all included files, including tests and fixtures. Build an in-memory transport with the snapshot, project wheels and pytest tooling. A new container receives the same immutable bytes for each run. The source directory is never mounted.
3. Check declared Python constraints against the actual container interpreter. Install exact pins with pip using only wheels. Check the installed distribution metadata against pip's report. Run the same existing tests with a pytest observer. The worker reports node IDs and outcomes. Standard output, tracebacks and application source are excluded from the history. Test identifiers can still reveal project details.
4. Record baseline failures separately. An empty, failed-to-collect or entirely non-passing baseline cannot support a recommendation. Missing packages, failed Docker runs, invalid output and timeouts leave evidence unverified. A candidate must retain all test IDs, have at least one pass, introduce no new failures or skips and preserve the tested environment. A pre-existing failure that remains is still visible. Skips and expected failures are tracked conservatively.
5. Recheck all installed versions with the original local catalog. Compare package and advisory IDs across versions. An unchanged issue on a newer version stays visible. A candidate must resolve at least one match, introduce none and have no unevaluated packages. A compatible version alone is insufficient.
6. Rehash the submitted tree. A change invalidates the recommendation. For local folders this compares file contents before and after. For ZIPs it covers the staged copy. Ultron X cannot observe later edits to a ZIP retained on a different device.
7. Prefer the most high or critical matches resolved. When none of the qualifying plans resolves an urgent alert, prefer total matches resolved. Break ties with fewer actual dependency differences, then lower disruption cost, greater total coverage and stable plan order. A major version change, addition or removal costs 100, a minor change 10 and a smaller version change 1. These are policy weights. They do not measure compatibility.

The ranking uses OR-Tools CP-SAT when available. With no solver installed or no optimal result, Python exhaustively compares the same eligible shortlist under the same ordering. The report names the method. OR-Tools and its dependencies are optional and not bundled. To enable them offline use a separate trusted wheel folder compatible with the backend virtual environment. Recheck `python -m pip check` after installation.

## Execution and privacy limits

- Static scans never submit tests to Docker. The verification route is an explicit request to run project code. Local-only daemon endpoints default to the Windows Docker named pipe or /var/run/docker.sock. R5_DOCKER_HOST can select a local Unix socket or local named pipe. Remote TCP and SSH contexts are unsupported. Keep the backend bound to localhost.
- The adapter resolves the Linux image ID and uses it for every run. It requests no network, no image pull, a read-only root, a non-root UID, no extra privileges or Linux capabilities, a temporary filesystem, one CPU, 1 GiB memory and 96 processes. No project directory, host credential folder or Docker socket is mounted. The container is removed on exit. On timeout or cancellation Ultron X also attempts to remove its own named container. Verify Docker is working before a demonstration.
- Each pip action has a 45 second limit. Pytest has 60 seconds and the outer process has 165 seconds per environment. A run can finish much sooner. The complete four-environment demo has not been timed on the presentation laptop.
- A verification tree is limited to 4,096 files, 8 MiB each and 32 MiB total. The normal source and manifest limits still apply. Common cache, environment and VCS directories are excluded. Linked files, encrypted archives, suspicious compression and common credential filenames are refused. A dedicated wheel folder is limited to 512 wheels and 128 MiB. It must contain only trusted wheels.
- The MVP targets simple Python projects that import directly from the root or src directory. It does not build or install the project itself. Complex packaging, optional groups, markers, included requirements, direct URL requirements, hash directives, some Poetry configurations and incompatible interpreter specifications need a simplified pinned environment before verification. Locks inform the environment pins. Ultron X does not reproduce every package manager's solver or verify a regenerated lock. Pytest plugin autoload is disabled. Tests needing special plugins, services, a database or Windows-specific behavior require separate validation.
- A verification job captures the original context and finding IDs. Later edits to a scan do not rewrite the job. Uploaded archives are deleted after processing. Reports remain in local history until deleted. The original and verification jobs are distinct.

## Troubleshooting

| Reason | Next check |
| --- | --- |
| docker_unavailable | Check whether Docker is installed, started and visible to the backend. |
| local_image_or_daemon_unavailable | Check docker version and docker image inspect python:3.12-slim. Load the local image before going offline. |
| missing_baseline_wheels or missing_candidate_wheels | Supply the named versions in R5_WHEELHOUSE. |
| pip_resolution_failed or dependency_conflict | Check Linux wheel tags, required transitive dependencies, interpreter versions and conflicting pins. |
| unsupported_python_requirement | Check the project and lock metadata against the exact Python patch version available in the image. |
| no_tests or incomplete_test_run | Include pytest files named test_*.py or *_test.py and all fixtures. Check collection and plugin requirements. |
| container_failed or container_limit | Inspect local Docker resource availability and runtime settings. No result was accepted. |
| Source, manifest or catalog mismatch | Use the original input form and path layout or perform a fresh scan. |
| original_changed | Repeat from a stable copy. All recommendations for the changed revision are withheld. |

Implementation references include the [Docker run options](https://docs.docker.com/reference/cli/docker/container/run/), [Docker network isolation](https://docs.docker.com/engine/network/drivers/none/), [pip installation report](https://pip.pypa.io/en/stable/cli/pip_install/), and [OR-Tools CP-SAT](https://developers.google.com/optimization/cp/cp_solver).
