# R5 voxel interface

The compiled UI is in dist. For normal use, launch the parent application. Browser routes are /dashboard, /fixes, /reports and /settings. The production app requires the local FastAPI server. Opening a local HTML file or using the former standalone simulation does not run a review.

For development, use Node 22 or 24 with npm. Run `npm ci` with registry access or a populated cache and `npm run build` to rebuild dist. Start the backend and use `npm run dev` to work with Vite. Use 127.0.0.1 consistently. The development proxy passes /api through to the loopback backend with the original local host. Set R5_PORT in both shells when using another port.

See [testing](../TESTING.md) for live-service browser checks and isolated fixture tests. The original mock model, export helpers and retired prototype assertions live under tests/legacy only. Production code in src never imports them.
