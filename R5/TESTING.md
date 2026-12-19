# Acceptance guide

Read [the actual results](results/RESULTS.md) before interpreting timing or claiming a live comparison.

## Windows quick checks

Extract the ZIP to a fresh writable folder whose path includes a space. Double-click **TEST_R5.bat**. It runs offline setup, the original 187 backend tests and 12 integration checks. The original suite includes controlled container and model responses. The HTTP checks exercise the shipped build and original samples.

Launch **START_R5.bat**. Open /dashboard, /fixes, /reports and /settings in turn, pressing F5 on each. Open /docs separately. Verify that the house initially has empty hearts and no invented findings. For offline acceptance, disconnect the external network and leave localhost enabled.

## Interactive demonstration

1. Load **05-context** via Try demo. Check idna reachable, PyYAML no path found and Requests unknown with the bundled snapshot. Open the evidence on idna 3.10, CVE-2026-45409. Verify that the advisory labels stay MEDIUM and the call ends at formatting.py line 5.
2. Start with fresh answers. Select public, then staff, then external content. Expected priority moves from medium to high, back to medium and then high. Check the visible rationale and priority history. Set input control back to unknown before repeating. Skip verification and open all five exports plus the bundle.
3. Run **06-source-change**. Expect two no-path findings and one unknown. The original 05 and 06 ZIP root names differ. The automated folder test replaces only formatting.py under the original root to verify a constant manifest fingerprint and changed source fingerprint.
4. Use **Full demo · 07 with Docker**. Set staff access and external input. Click Continue to Docker. On a prepared machine, check baseline, both singles and the combined result against the downloaded review.json. The example expects four passes in each environment and two, one, one and zero matches respectively. Confirm the original tree hashes agree. These are acceptance expectations. The application has no hardcoded winner.
5. Reopen the source context, change a choice and verify that the comparison detaches. Inspect historical evidence in Scan history. Open an uploaded project after a refresh and try a changed ZIP for verification. Confirm the backend refuses it.
6. Run **08-regression** with the same choices. On a prepared machine, the expected regression is test_existing_directory_key in both environments containing newer idna. Check that the rejected choices are explained. Accept only the observed results. Inspect the original VEX state in both cases.
7. Repeat without Docker, the image, required wheels, tests or a local model. Check the specific blocker where available. Docker cannot always distinguish a missing image from an unavailable daemon. An unverified result must have no verified recommendation. Check that source reports still work. Use Settings to see the Qwen fallback.
8. While reviewing, click the avatar, ask about a selected finding, travel manually, resume, skip a walk and independently cancel an active job. Resize to a phone width, then test reduced motion and the parchment fallback. Reset a demo and check that the other history entries remain.

## Browser automation for developers

Requires the Python environment from SETUP_R5.bat and Node 22 or 24. Use the locked dependencies and a local Chromium installation. Initial npm and Playwright preparation may need network access. These are developer steps only.

```powershell
cd frontend
npm ci
npm run lint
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
