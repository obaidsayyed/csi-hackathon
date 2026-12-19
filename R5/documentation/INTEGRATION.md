# R5 integration notes

The uploaded Phase 4 archive and frontend matched the two SHA-256 values in [the handoff](R5-Integration-Handoff.md). The backend version remains 0.4.0. Both original archives were read only.

## What changed

- The existing FastAPI app mounts the compiled UI at five explicit GET locations and assets at /ui-assets. Swagger keeps /assets and /docs. Unknown API paths retain their JSON errors. The new GET /api/v1/samples/{name} endpoint serves only the eight named ZIPs. It never starts analysis. The frontend resubmits the selected file through the ordinary upload endpoint.
- The startup helper opens the browser after Uvicorn successfully binds 127.0.0.1. R5_NO_BROWSER=1 disables automatic opening. The batch entry points rerun the offline setup against the backend interpreter to repair incomplete environments. The main launcher checks both common Docker Desktop directories without editing the system PATH.
- The React client uses /api/v1. Zustand retains the active source, separate verification identifier, review, consent, staged file, conversation and navigation. TanStack Query handles status probes, report previews, review pages and history. Only small selection metadata goes into session storage. Reopening never authorises execution.
- Progress uses named scan events, event sequence deduplication, replay and a polling fallback. The presentation watches job state independently. Quickly completed stages can coalesce. A pending job does not count as a result. Switching review generations rejects late replies. Closing drawers, moving the camera and skipping animations cannot submit a job.
- The existing voxel geometry, textures, lighting, bridges, pixel styling and keyboard controls remain. The same avatar now waits on islands, moves around the site, walks to and from bridge endpoints and opens an evidence panel. The conveyor shows a window of up to three plans. The workshop lists the complete returned shortlist. Manual navigation pauses camera guidance. Compact controls cover the same workflow.
- Original evidence uses the full source result. The priority view uses the paged review API. Search and category filters operate across the source result, including duplicate packages in distinct scopes. They page in inventory order. Context answers merge on the backend and refresh review counts, questions, rationale and plan. Changing assumptions removes the active comparison, chat and old export references.
- Source verification reuses the file in memory, the same bundled archive or the approved relative folder. After reload, ordinary projects require reselection. The backend checks its existing source and manifest identities and catalog revision. Whole-tree digests cover the verification interval. No application files are edited.
- Reports and previews come from the official report routes. VEX remains in_triage. The JSON preview shows at most 100 KB while downloads include the full file. The archive requests a real bundle. A download asks the server again so stale verification links can be rejected.
- The former browser simulation is confined to tests/legacy. The original mock-specific browser specification is retained as non-executable text for reference. Test-only controlled transports live outside the application. No simulated service can be enabled from the UI.

## Display rules

Hearts use the complete backend priority counts. Start from 10 and deduct 2 per critical, 1 per high, 0.5 per medium and 0.25 per low. Quarter hearts are exact. The floor is zero. High volumes can reach that floor, so counts and priority changes remain visible. Manual review is reported separately. All-unresolved, empty and exclusively manual inventories remain unassessed. Warnings flag limited coverage. Full hearts cannot certify safety.

A separate projected value requires an unchanged original, a verified recommendation and an unambiguous match between original finding keys and the recommendation's resolved and remaining sets. It illustrates removal of original matches in that tested alternative. It never overwrites the original, creates a priority or affects plan selection.

## Limits

The static catalog covers more packages than the 13 reviewed function mappings across four packages. A supported path alone cannot prove exploitability. Absence of a path cannot prove safety. The current report retains the original advisory date. Optional Semgrep and OR-Tools are external. Existing selection limits, Linux/Python 3.12 compatibility, offline wheel availability and test coverage constrain verification. A real test outcome is available in the final result. The event stream exposes the current stage and candidate rather than a live pytest console.

This is a single-user review tool. Work in one tab when editing context. The server rejects mismatched comparison attachments. If another client changes a source-only review, reopen it to refresh visible evidence. The AI uses recorded facts and bounded topics. Session history is for display and does not add long-term conversational memory. No cloud fallback, auto-apply endpoint or arbitrary filesystem picker has been added.
