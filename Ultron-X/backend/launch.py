"""Open the locally served frontend only once Uvicorn has bound its socket."""
import asyncio
import os
import webbrowser
from pathlib import Path

import uvicorn


class DesktopServer(uvicorn.Server):
    async def startup(self, sockets=None):
        await super().startup(sockets=sockets)
        if self.started:
            url = f"http://127.0.0.1:{self.config.port}/dashboard"
            print("Open", url, "in a local browser. Press Ctrl+C here to stop.", flush=True)
            if os.getenv("R5_NO_BROWSER") != "1":
                asyncio.create_task(asyncio.to_thread(webbrowser.open, url))


if __name__ == "__main__":
    if not (Path(__file__).resolve().parents[1] / "frontend/dist/index.html").is_file():
        raise SystemExit("Compiled frontend missing. Extract the entire Ultron X ZIP.")
    port = int(os.getenv("R5_PORT", "8000"))
    if not 1 <= port <= 65535:
        raise SystemExit("R5_PORT must be between 1 and 65535.")
    config = uvicorn.Config("r5.api:app", host="127.0.0.1", port=port,
                                 proxy_headers=False, access_log=False,
                                 workers=1, limit_concurrency=16)
    try:
        DesktopServer(config).run()
    except KeyboardInterrupt:
        pass
