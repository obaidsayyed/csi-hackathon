# Start Ultron X on Windows

1. Install **64-bit CPython 3.12** if absent. Check with `py -3.12 --version`. Use a writable folder, preferably a short path such as `C:\Ultron-X Demo`. Extract the entire archive before launching. Start with a clean folder so an old Python environment cannot interfere.
2. For the optional full demonstration, start Docker Desktop in Linux container mode and start Ollama. See the preparation section below. You can skip both for static review, deployment questions, deterministic explanations and exports.
3. Double-click **START_ULTRON_X.bat** inside **Ultron-X**. It calls the bundled offline setup, checks the environment, finds common Docker Desktop installations for this process and launches the browser. First launch takes longer.
4. If the browser does not open, visit [Ultron X](http://127.0.0.1:8000/dashboard). Leave the console open. Stop with Ctrl+C in that console. Closing a browser tab alone leaves the server running.

## First launch

Studio is the professional view. Try **Try demo → 05-context** for a static scan. Choose **Context**. In **Deployment context**, choose public, then staff and then external input. Watch priority change. Click **World** to visit the same project on the islands. Use **Studio** to return. The URL records the view and step.

To run the app from PowerShell, open the extracted Ultron-X folder and run

```powershell
.\START_ULTRON_X.bat
```

The launcher uses backend/.venv and installs from bundled wheels. It serves both interfaces and the API from one process. You can leave an existing installation in place. Stop its server before opening the new copy on the same port. There is no need to start Vite or move an old virtual environment.

## Navigate the workspace

- The header switches between Studio and World. Both share the same project. The four steps also have direct links under `/world/`.
- Open **Details** in the bottom bar for tables and full evidence. **Context** saves the backend questions for the selected finding. **Ask Ultron X** shows the reply and engine used. Press Escape to dismiss a panel.
- Use **Add project** for a new upload, or **More actions → Choose demo** to change samples. **Scan history** reopens a previous review. A browser refresh can require the same input again before verification.
- **Reports → Download all (ZIP)** downloads the five files. Changing answers invalidates the earlier comparison. Run verification again before using a recommendation.
- If graphics are slow, select **2D** or **Settings → Display → Reduce motion**. A phone or machine without WebGL uses a compact World layout.

## Prepare for the full demo

While online, install the optional services yourself and prepare the required resources once. Use these commands only when those resources are missing and you intend to download them.

```powershell
docker pull python:3.12-slim
ollama pull qwen2.5:3b
```

Before going offline, check `docker image inspect python:3.12-slim` and `ollama list`. Ultron X never pulls models or images. The normal Qwen tag is required. A coder variant has a different name. Keep cloud features disabled in the local Ollama installation.

Open **Settings → Local AI → Preload Qwen** for the optional warm-up. Select a sandbox dial to check the Linux image. Return to **Dashboard**. A ready image alone does not establish package or test availability for a given project.

## Run a comparison

In Studio choose **Try demo → 07-remediation**, then **Fixes → Run sandbox test**. Pick a ranking and click **Verify in Docker**. A rerun is needed to record another ranking. **Full demo · 07 with Docker** also requests test execution after the questions. If Docker is unavailable, the comparison stays unverified. Select **Reports → Details** to review the original evidence and any recorded comparison. Use **Settings** to check local readiness.

## World controls

- **Upload ZIP** starts static analysis. The project house opens additional options including a checkbox explicitly authorising Docker tests. Only test trusted projects. A standalone manifest supports inventory review.
- **Choose folder** packs relative paths locally. Common caches, virtual environments and credential filenames are omitted. Review your copy for secrets before selecting it. For large static reviews, use a suitable ZIP. For trusted relative paths, set `R5_PROJECT_ROOT` before launch and select the configured-folder option in Scan project.
- **World map** and the tabs let you explore. While answering questions, **Explore** restores the action bar. **Resume guided review** returns to the active stage. **Skip animation** or Escape ends camera travel. **Cancel job** separately requests cancellation. Escape closes an open drawer.
- **Unknown** resets a specific assumption. Skipping leaves existing answers intact. Review the evidence before changing context. Old verification records remain in history and are detached when assumptions change.
- **Ask Ultron X** and the character open the same panel. Choose a finding and ask about its paths, inputs, priority, tests or next step. Check the engine label. Questions cannot edit an assessment.
- **Scan history** opens completed reviews. A fresh page may require the original ZIP or folder again for verification. A reset runs the original sample afresh and preserves unrelated records.
- **Archive** always describes the original. The five files are summary.pdf, review.json, findings.sarif, inventory.cdx.json and triage.vex.json. The PDF is abbreviated. The JSON retains the detailed record.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Python setup error | Verify CPython 3.12 x64. Extract again into a new writable folder. Run SETUP_ULTRON_X.bat from PowerShell to inspect setup output. |
| Port already in use | Stop the previous process or run `$env:R5_PORT = '8010'` and then `.\START_ULTRON_X.bat` in the same PowerShell window. |
| No automatic browser | Use the URL printed in the console. Do not open dist/index.html as a local file. |
| Docker unavailable | Start Docker Desktop, select Linux containers and make sure the image is local. Restart Ultron X if Docker was just installed. The launcher checks both Program Files and the per-user DockerDesktop directory. |
| Missing wheels or tests | Prepare Linux Python 3.12 wheels for the trusted project and its dependencies under R5_WHEELHOUSE. Include pytest tests and fixtures. Bundled project wheels cover the prepared examples only. |
| Context conflict or changed input | Reopen the source review and resubmit the same revision, or perform a fresh scan after edits. |
| Local AI unavailable | Use deterministic explanations or restart local Ollama with the exact regular model. Set R5_OLLAMA to off before launch to disable all Ollama access. |
| Parchment view | Small displays, a short window or unavailable WebGL 2 trigger the accessible layout. All review actions remain available. |
| Interrupted job | Restart the service and submit the project again. Completed history is stored in backend/.r5 by default. |

The service is local and intended for one user. Do not share the working data directory or expose the port publicly. ZIP verification checks the staged copy. It cannot monitor later edits to a file on another machine.
