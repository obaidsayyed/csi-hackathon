# Ultron X Studio and World

Studio is the default view. World uses the same store, routes, session and API. Both render the results of real local scans including the demo ZIPs. The original animated character, world map, guided travel, camera close-up and motion controls remain available on WebGL 2. The route identifies the active view. Studio also offers system, light and dark appearances.

The uploaded prototype's mock API, sample-driven apply controls, simulated benchmarks and standalone HTML workflow are excluded from the production app. Run the Python service for all review operations. API and internal environment names retain their existing identifiers.

The compiled UI is in dist. For normal use, launch the parent application. Studio routes are /dashboard, /fixes, /reports and /settings. For World add the /world prefix. /world opens /world/dashboard. The production app requires the local FastAPI server. Opening a local HTML file or using the former standalone simulation does not run a review.

For development, use Node 22 or 24 with npm. Run `npm ci` with registry access or a populated cache and `npm run build` to rebuild dist. Start the backend and use `npm run dev` to work with Vite. Use 127.0.0.1 consistently. The development proxy passes /api through to the loopback backend with the original local host. Set R5_PORT in both shells when using another port.

See [testing](../TESTING.md) for live-service browser checks and isolated fixture tests. The original mock model, export helpers and retired prototype assertions live under tests/legacy only. Production code in src never imports them.

The four Studio workspaces share the canvas and use the live client. The package graph groups findings by project scope, normalised name and version. Full evidence is in the Details sheet. The project and job state live in src/store.ts. Temporary canvas controls live in src/scene/model.ts. Both views share scan IDs, context, ranking and verified evidence.

The new prototype's retired tests are in documentation/prototype-tests at the release root. The production browser tests exercise the hosted application. See tests/spatial.spec.ts for canvas, mode switching, direct links, pagination and scope checks. Use tests/comparison.fixture.ts only with the isolated fixture server.
