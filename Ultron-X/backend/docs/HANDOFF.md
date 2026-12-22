# Ultron X continuation after Phase 4

Start with the cumulative Ultron X Backend 0.4.0. Read [the original PRD](Ultron-X-PRD.pdf), [testing instructions](../TESTING.md), [API contract](API.md), [Phase 4 guide](PHASE4.md) and [release evidence](RESULTS.md). The four planned backend phases are implemented within the documented coverage. The native Windows Phase 4 acceptance run remains separate from implementation. Frontend development is still postponed.

## What to preserve

1. Offline ingestion and inventory, 26,695 bundled records, the optional explicit snapshot refresh, background processing, history, cancellation, event replay, JSON and the original SBOM endpoint.
2. Static reachability, the three distinct classifications, dated mappings, separate advisory severity and review priority, input origin, coverage limits and reported context history. See [Phase 2](PHASE2.md).
3. Upgrade planning and real baseline and candidate execution inside local Docker. Preserve original inputs, test IDs, prior failures, package evidence, blocker reasons and all rescans. Unavailable evidence must never be presented as a successful test. See [Phase 3](PHASE3.md).
4. Local bounded explanation requests with the regular qwen2.5:3b tag. The model organises recorded evidence. The backend controls all findings, decisions, counts and explanations of missing evidence. Keep report generation independent of model availability. The five exports describe the original and link test alternatives separately.

## Presentation checks

- The developer supplied a successful Windows Phase 3 run with four passes in each of four environments. The combined plan removed both matches in the sample. Its elapsed time of 16.734 seconds predates the Phase 4 workflow.
- Use a fresh extraction with the bundled dependencies, local Docker image and regular Ollama model. Run the strict automated Phase 4 command and retain timing.json. Test the optional directory regression scenario separately. Check the evidence in both report folders.
- The directory sample checks a legacy key contract. Do not modify test assertions to force a particular demonstration result. If platform or wheel behavior differs, report the observed result.
- Keep scans and verification jobs separate. A future UI should carry both identifiers, offer only supported context choices, distinguish provisional matches from completed results and surface unknowns, failures, snapshot age and fallback status. Never hide an alert merely because a static call path is missing.

## Scope that remains open

The project is a local single-user MVP. Dynamic dispatch, unreviewed affected functions, incomplete manifests, complex packaging and test environments outside the Linux/Python 3.12 sandbox still need manual review. Individual source changes invalidate the relevant manifest scope. No cross-project whole-program proof is implied. Optional Semgrep and OR-Tools are outside the bundled installation. Keep reports private. The planned interface has not been built.
