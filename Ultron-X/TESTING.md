# Acceptance guide

**No tests have been run for this build.** [Earlier results](results/SPATIAL.md) belong to the prior build. All outcomes below are acceptance criteria to check locally.

## Coverage upgrade checks

1. Use a new extraction and run **TEST_ULTRON_X.bat**. The script includes the new integration-tests/test_coverage.py cases alongside the original tests. Record the output on your computer.
2. Launch **START_ULTRON_X.bat**. Upload examples/catalogue/product-catalogue.zip unchanged. Choose a fresh scan, then skip verification for this static example. Compare Studio and World for the same scan ID.
3. Open **Source coverage**. Compare the number parsed, excluded, incomplete and outside worker runs with the total Python files received. Omitted files are separate. Check the mapped and unknown counts per package. Each unknown should have one primary reason.
4. Filter by **Direct rule did not match** and then **No reviewed API rule** where present. Inspect the specific expected operation and observed calls. Compare compression with decompression and image creation with image input. A mapping count increase does not imply more reachable results.
5. Search for urllib3 and certifi. Inspect possible parents, recorded request options and the inventory. Release references must remain distinct from submitted edges. A possible parent must never become proof of a child call.
6. Download JSON, PDF, SARIF and VEX. Compare the counts and selected finding evidence. The PDF includes up to 200 finding entries. JSON retains the full list. Try asking why an unknown finding remains unresolved with and without the local model.
7. Use 05-context, 07-remediation and 08-regression for the original workflow checks below. Record live Docker or model results only when those services actually ran.

## Windows quick checks

Extract the ZIP to a fresh writable folder whose path includes a space. Double-click **TEST_ULTRON_X.bat**. It runs offline setup, the backend, integration and policy checks. The original suite includes controlled container and model responses. The HTTP checks exercise the shipped build and original samples.

Launch **START_ULTRON_X.bat**. Open /dashboard, /fixes, /reports and /settings in turn, pressing F5 on each. Open /docs separately. Choose World. Verify that the house initially has empty hearts and no invented findings. For offline acceptance, disconnect the external network and leave localhost enabled.

## Spatial release checks

1. Open a fresh tab. Confirm the initial Studio offers a ZIP, a folder or one of eight samples. A first visit starts without a scan. Test the 2D switch, the WebGL scene and the keyboard palette with Ctrl+K. Use Tab and Enter to inspect packages. Check that the dock fits at phone width.
2. Load `examples/spatial-static/spatial-multi.zip` through the ZIP picker. The pinned snapshot yields 71 findings across five packages. Open the Brotli node and use the advisory selector. Both findings are unknown with package call evidence. Open Details, choose Show more findings, search Pillow and check 57 rows. On desktop open World → All findings, search Brotli and return. Export JSON and compare original.findings with the full scan result.
3. Load `examples/spatial-static/spatial-core.zip` for the separate idna and certifi example. Check that **Add to scope** bookmarks the selected advisory in Details. These two examples are independent fixtures for static scanning only. The original catalogue is now included separately under examples/catalogue.
4. While a scan or verification is pending, switch views. Confirm that there is one submission per requested operation. Check Back, Forward and refresh at /world/dashboard, /world/fixes, /world/reports and /world/settings. The matching Studio view should return after the honeycomb transition. Refresh can require reselecting the exact source for tests.
5. Open the sandbox dials to inspect the fixed limits. With no Docker service, request a comparison of the trusted 07 sample. Expect a visible blocker and no verified recommendation. Confirm that static reports can still be downloaded.

## Checking source evidence

1. Open Settings and check **Reachability engine**. With the shipped databases it should show 68 mappings and 119 packages with known import names.
2. Load 05-context. Open **Details** and select **No direct import seen** and open Requests. Check the review note and the unchanged unknown status. The uncalled API must have no confirmed call path.
3. Load 07-remediation. The application imports certifi, but the main path in the supplied application does not call its bundle helper. Check **Import only**. Confirm the idna call is still reachable. Return to the original scan before deciding how a tested copy affects recommendations.
4. For the earlier comparison only, compare the supplied catalogue SHA-256 with [the reference input](results/after.json). Upload it and compare the [earlier interface capture](results/catalogue-overview.png). Select **Package called** and search for brotli.compress. Two rows should match. Inspect the [code location and advisory note](results/catalogue-detail.png). The decoder in a test file must never supply the application path.
5. In World, open Findings, change the evidence filter and inspect the same advisory. Export the review and compare the classification, usage and advisory source data to the original scan. The separate JSON, VEX, SARIF and PDF checks use inert source fixtures.

## Dual interface acceptance

1. In a fresh tab, confirm Studio is empty. Open 05-context from Try demo. Open **Details**, select idna and compare its EPSS with the saved JSON under original.findings. Select public in Deployment context. Close the panel. Switch to World, change access to staff and return. Both views should show medium priority. The scan ID should remain the same and no duplicate scan should appear in history.
2. In Studio try dark mode, Ctrl+K, report downloads and each report preview. Check version, priority, evidence and the dates in Settings. World close-up, pause and Escape should work with motion enabled.
3. Upload examples/kev-metadata/requirements.txt as inert text. Filter by KEV listed and open the Pillow entry for CVE-2023-4863. Check the feed date, listing, global estimate and source details. Do not install the sample.
4. On a prepared Docker machine use 07-remediation and leave the context unknown. Compare Balanced, Minimum change and Maximum coverage by verifying each separately. With all three plans verified and the bundled data, expect plan-03, plan-01 and plan-03 respectively. Raising idna to high priority can change the Minimum change result. Check the recorded policy, package changes, remaining matches and failures on each run. A preview alone cannot win.
5. Repeat without Docker. Confirm the blocker, zero verified recommendations and working original reports. In 08-regression, check that any rejected plans stay out of the ranking. Actual installed versions, tests and rescans govern the result.

## Interactive demonstration in World

1. Load **05-context** via Try demo. Check idna reachable, PyYAML no path found and Requests unknown with the bundled snapshot. Open the evidence on idna 3.10, CVE-2026-45409. Verify that the advisory labels stay MEDIUM and the call ends at formatting.py line 5.
2. Start with fresh answers. Select public, then staff, then external content. Expected priority moves from medium to high, back to medium and then high. Check the visible rationale and priority history. Set input control back to unknown before repeating. Skip verification and open all five exports plus the bundle.
3. Run **06-source-change**. Expect two no-path findings and one unknown. The original 05 and 06 ZIP root names differ. The automated folder test replaces only formatting.py under the original root to verify a constant manifest fingerprint and changed source fingerprint.
4. Use **Full demo · 07 with Docker**. Set staff access and external input. Click Continue to Docker. On a prepared machine, check baseline, both singles and the combined result against the downloaded review.json. The example expects four passes in each environment and two, one, one and zero matches respectively. Confirm the original tree hashes agree. These are acceptance expectations. The application has no hardcoded winner.
5. Reopen the source context, change a choice and verify that the comparison detaches. Inspect historical evidence in Scan history. Open an uploaded project after a refresh and try a changed ZIP for verification. Confirm the backend refuses it.
6. Run **08-regression** with the same choices. On a prepared machine, the expected regression is test_existing_directory_key in both environments containing newer idna. Check that the rejected choices are explained. Accept only the observed results. Inspect the original VEX state in both cases.
7. Repeat without Docker, the image, required wheels, tests or a local model. Check the specific blocker where available. Docker cannot always distinguish a missing image from an unavailable daemon. An unverified result must have no verified recommendation. Check that source reports still work. Use Settings to see the Qwen fallback.
8. While reviewing, click the avatar, ask about a selected finding, travel manually, resume, skip a walk and independently cancel an active job. Resize to a phone width, then test reduced motion and the parchment fallback. Reset a demo and check that the other history entries remain.

## Browser automation for developers

Requires the Python environment from SETUP_ULTRON_X.bat and Node 22 or 24. Use the locked dependencies and a local Chromium installation. Initial npm and Playwright preparation may need network access. These are developer steps only.

```powershell
cd frontend
npm ci
npm run lint
npm run format:check
npm test
npm run test:legacy
npm run build
npx playwright install chromium
npm run test:browser
npm run test:fixtures
```

Set CHROMIUM_PATH instead of installing another browser if a compatible executable is present. Use R5_TEST_PYTHON to override the backend virtual environment interpreter. Port 4199 must be free. The browser server uses temporary history and launches the actual application without opening another browser window. Browser tests explicitly request Docker for the supplied trusted samples if it is available. Run these only with the original samples and trusted wheelhouse. The separate fixtures command uses a test-only server with controlled responses, independent of production startup. Its tests assert the identity of the test double before continuing.

## Timing and full acceptance

The scripted browser test starts after opening the demo selector. It submits 05, prepares the source reports, submits 07, chooses staff and external, requests two explanations and prepares the linked bundle. It records UI time, source and verification worker times, optional model preload and the absence of manual waiting. It uses the compact layout for repeatability. A full timing verdict requires live model responses and qualifying Docker evidence. To require this explicitly on the prepared laptop, from frontend run

```powershell
$env:R5_STRICT='1'
npm run test:browser -- -g "scripted local UI"
Remove-Item Env:R5_STRICT
```

Separately time a normal WebGL walkthrough on the presentation hardware. Record loading and human waiting separately. Target a first completed review within 5 seconds and a prepared demonstration within 40 seconds. For the original strict backend laptop checks run the commands below from the backend directory.

```powershell
.\demo_phase4_windows.bat --preload --require-ollama --require-verified --check-timing
.\demo_phase4_windows.bat --regression --require-verified
```

Keep each generated timing.json with its reports. The original [backend guide](backend/TESTING.md) documents individual API checks, cache tests and optional dependencies. Never install sample requirements into the backend environment or run submitted tests on the host.
