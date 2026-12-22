"""Serve only compiled assets, fixed browser routes and the shipped sample ZIPs."""
from pathlib import Path

from fastapi import HTTPException
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parents[1]
UI = ROOT.parent / "frontend" / "dist"
SAMPLES = ("01-pinned", "02-transitive", "03-unresolved", "04-alternate",
           "05-context", "06-source-change", "07-remediation", "08-regression")


def mount_ui(app):
    @app.get("/api/v1/samples/{name}", tags=["Review"])
    def sample(name: str):
        if name not in SAMPLES:
            raise HTTPException(404, "Unknown sample.")
        path = ROOT / "samples" / "zips" / (name + ".zip")
        if not path.is_file() or path.is_symlink():
            raise HTTPException(404, "Bundled sample missing.")
        return FileResponse(path, media_type="application/zip", filename=path.name)

    if not (UI / "index.html").is_file() or not (UI / "ui-assets").is_dir():
        @app.get("/", include_in_schema=False)
        def docs_fallback():
            return RedirectResponse("/docs")
        return

    app.mount("/ui-assets", StaticFiles(directory=UI / "ui-assets"), name="ui-assets")

    def index():
        return FileResponse(UI / "index.html", headers={"Cache-Control": "no-cache",
                            "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer"})

    for path in ("/", "/dashboard", "/fixes", "/reports", "/settings",
                 "/world", "/world/dashboard", "/world/fixes", "/world/reports", "/world/settings"):
        app.add_api_route(path, index, methods=["GET", "HEAD"], include_in_schema=False)
