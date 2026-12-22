"""Ultron X local HTTP API. Start one process on loopback only."""

import asyncio
import json
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

Ranking = Literal["minimum","balanced","coverage"]

from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import knowledge, risk
from .review import VERSION
from .review.routes import add_routes
from .ingest import InputError, MiB, checked_path, restricted_folder, supported
from .service import Busy, Config, Service
from .remediation import docker
from .remediation.workflow import make_plan
from .store import TERMINAL
from .web import mount_ui


class Folder(BaseModel):
    folder: str = Field(min_length=1, max_length=512, examples=["01-pinned"])


class ContextAnswers(BaseModel):
    model_config = {"extra": "forbid"}
    answers: dict[str, str] = Field(
        min_length=1, max_length=3,
        examples=[{"exposure": "staff", "input_control": "external"}],
    )


class LocalOnly:
    def __init__(self, app, limit):
        self.app, self.limit = app, limit

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            req = Request(scope)
            origin = req.headers.get("origin")
            if origin and origin != "http://" + req.headers.get("host", ""):
                return await JSONResponse(
                    {"detail": "Use same-origin local requests."}, 403
                )(scope, receive, send)
            if scope["method"] == "POST":
                length = req.headers.get("content-length", "")
                if (
                    not length.isdecimal()
                    or len(length) > 12
                    or "transfer-encoding" in req.headers
                ):
                    return await JSONResponse(
                        {"detail": "Content-Length required."}, 411
                    )(scope, receive, send)
                if int(length) > self.limit:
                    return await JSONResponse(
                        {"detail": "Request size limit exceeded."}, 413
                    )(scope, receive, send)
        await self.app(scope, receive, send)


def create_app(config=None):
    config = config or Config.env()

    @asynccontextmanager
    async def lifespan(app):
        service = Service(config)
        app.state.service = service
        try:
            yield
        finally:
            service.close()

    app = FastAPI(
        title="Ultron X Python dependency review",
        version=VERSION,
        description="Submit a local project and use the returned id to read progress and results. "
        "Regular scans are static. Explicit verification runs project tests only in local Docker.",
        docs_url=None,
        redoc_url=None,
        lifespan=lifespan,
    )
    app.add_middleware(LocalOnly, limit=(config.upload_mb + 1) * MiB)
    app.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=["localhost", "127.0.0.1"],
        www_redirect=False,
    )
    app.mount(
        "/assets",
        StaticFiles(directory=Path(__file__).with_name("swagger")),
        name="assets",
    )

    @app.exception_handler(InputError)
    async def bad_input(request, exc):
        return JSONResponse({"detail": str(exc)}, 422)

    @app.exception_handler(Busy)
    async def busy(request, exc):
        return JSONResponse(
            {"detail": "The scan queue is full."}, 429, headers={"Retry-After": "2"}
        )

    mount_ui(app)

    @app.get("/docs", include_in_schema=False)
    def docs():
        return get_swagger_ui_html(
            openapi_url="/openapi.json",
            title="Ultron X API",
            swagger_js_url="/assets/swagger-ui-bundle.js",
            swagger_css_url="/assets/swagger-ui.css",
            swagger_favicon_url="data:,",
            swagger_ui_parameters={
                "validatorUrl": None,
                "defaultModelsExpandDepth": -1,
            },
        )

    def service():
        return app.state.service

    def read(scan_id, full=False):
        job = service().store.get(scan_id, full)
        if job is None:
            raise HTTPException(404, "Unknown scan ID.")
        return job

    @app.get("/api/v1/health", tags=["Local service"])
    def health():
        return {
            "version": VERSION,
            "status": "ready",
            "offline": True,
            "workers": config.workers,
            "sandbox_limits": {"cpu": docker.CPU_LIMIT, "memory": docker.MEMORY_MB,
                               "timeout": docker.TIMEOUT},
            **knowledge.status(service().info),
            "max_upload_mb": config.upload_mb,
            "folder_import": bool(config.projects),
            "catalog": service().info,
        }

    @app.post("/api/v1/scans", status_code=202, tags=["Submit"])
    def upload(
        file: UploadFile = File(
            ..., description="ZIP archive or single Python dependency file"
        ),
    ):
        """The upload is staged temporarily. Poll the returned scan ID before fetching /result."""
        name = checked_path((file.filename or "").replace(chr(92), "/").split("/")[-1])
        if len(name) > 240 or not (name.lower().endswith(".zip") or supported(name)):
            raise HTTPException(
                415, "Expected ZIP, requirements, project metadata or lockfile."
            )
        if (file.size or 0) > config.upload_mb * MiB:
            raise HTTPException(413, "Upload limit exceeded.")
        return service().submit(
            name, "archive" if name.lower().endswith(".zip") else "file", file.file
        )

    @app.post("/api/v1/scans/folder", status_code=202, tags=["Submit"])
    def folder(body: Folder):
        """A relative path under R5_PROJECT_ROOT. Defaults to the bundled samples directory."""
        try:
            path = restricted_folder(config.projects, body.folder)
        except OSError as exc:
            raise InputError("Cannot read the configured project root.") from exc
        return service().submit(path.name, "folder", path)

    @app.get("/api/v1/scans", tags=["Review"])
    def history(
        limit: int = Query(25, ge=1, le=100),
        offset: int = Query(0, ge=0, le=1000000000),
    ):
        return service().store.list(limit, offset)

    @app.get("/api/v1/scans/{scan_id}", tags=["Review"])
    def status(scan_id: str):
        return read(scan_id)

    def result(scan_id):
        scan = read(scan_id, True)
        if scan["status"] != "completed":
            raise HTTPException(409, scan["error"] or scan["status"])
        return scan["result"]

    @app.get("/api/v1/scans/{scan_id}/result", tags=["Review"])
    def report(scan_id: str):
        """Return inventory, dependency paths, version matches, warnings and snapshot metadata."""
        return result(scan_id)

    def original_scan(scan_id):
        data = result(scan_id)
        if "analysis" not in data:
            raise HTTPException(409, "Choose a completed Phase 2 or later source scan.")
        return data

    @app.get("/api/v1/sandbox", tags=["Remediation"])
    def sandbox():
        """Check for a local Linux image. Never pull or start a container here."""
        return docker.probe()

    @app.get("/api/v1/scans/{scan_id}/plan", tags=["Remediation"])
    def plan(scan_id: str):
        """Preview single, parent and combined dependency changes without executing tests."""
        return make_plan(original_scan(scan_id), config, lambda: None)

    @app.post("/api/v1/scans/{scan_id}/verify", status_code=202, tags=["Remediation"])
    def verify_archive(scan_id: str, file: UploadFile = File(...), strategy: Ranking = "minimum"):
        """Submit the same project ZIP. This explicitly requests Docker test execution."""
        original = original_scan(scan_id)
        name = checked_path((file.filename or "").replace(chr(92), "/").split("/")[-1])
        if len(name) > 240 or not name.lower().endswith(".zip"):
            raise HTTPException(415, "Supply the original ZIP including its pytest tests.")
        if (file.size or 0) > config.upload_mb * MiB:
            raise HTTPException(413, "Upload limit exceeded.")
        return service().submit(name, "archive", file.file, verification=(scan_id, original, strategy))

    @app.post("/api/v1/scans/{scan_id}/verify/folder", status_code=202, tags=["Remediation"])
    def verify_folder(scan_id: str, body: Folder, strategy: Ranking = "minimum"):
        """Request Docker tests for the same trusted local folder. Poll the NEW job ID."""
        original = original_scan(scan_id)
        try:
            path = restricted_folder(config.projects, body.folder)
        except OSError as exc:
            raise InputError("Cannot read the configured project root.") from exc
        return service().submit(path.name, "folder", path, verification=(scan_id, original, strategy))

    @app.get("/api/v1/scans/{scan_id}/questions", tags=["Context"])
    def questions(scan_id: str):
        """Return editable questions for supported paths, including any saved answers."""
        data = original_scan(scan_id)
        return [
            {
                "finding_id": row["finding_id"], "advisory_id": row["advisory_id"],
                "package": row["package"], "scope": row["scope"],
                **{key: row["assessment"][key] for key in ("priority", "questions", "answers")},
            }
            for row in data["findings"] if row["assessment"]["questions"]
        ]

    @app.post("/api/v1/scans/{scan_id}/findings/{finding_id}/context", tags=["Context"])
    def context(scan_id: str, finding_id: str, body: ContextAnswers):
        """Merge answers into this finding and return its previous and revised priority."""
        try:
            return service().store.answer(scan_id, finding_id, body.answers)
        except KeyError:
            raise HTTPException(404, "Unknown scan or finding ID.")
        except RuntimeError as exc:
            raise HTTPException(409, str(exc))
        except risk.InvalidAnswer as exc:
            raise HTTPException(422, str(exc))

    @app.get("/api/v1/scans/{scan_id}/sbom", tags=["Review"])
    def sbom(scan_id: str):
        """CycloneDX 1.5 component inventory. Unpinned entries have no version."""
        components = []
        data = result(scan_id)
        if data.get("kind") == "verification":
            raise HTTPException(409, "Use the original scan ID for a project SBOM.")
        for i, p in enumerate(data["packages"]):
            c = {
                "type": "library",
                "name": p["name"],
                "bom-ref": "p" + str(i),
                "properties": [
                    {"name": "r5:directory", "value": p["scope"]},
                    {"name": "r5:relationship", "value": p["relationship"]},
                ],
            }
            if p["version"]:
                c["version"] = p["version"]
                c["purl"] = (
                    "pkg:pypi/" + p["name"] + "@" + p["version"].replace("+", "%2B")
                )
            components.append(c)
        return {
            "bomFormat": "CycloneDX",
            "specVersion": "1.5",
            "version": 1,
            "components": components,
        }

    @app.get(
        "/api/v1/scans/{scan_id}/events",
        tags=["Review"],
        response_class=StreamingResponse,
    )
    async def events(
        scan_id: str,
        request: Request,
        after: int = Query(0, ge=0, le=9223372036854775807),
    ):
        """Replay then stream progress as text/event-stream. Stops after a terminal event."""
        await run_in_threadpool(read, scan_id)
        header = request.headers.get("last-event-id", "")
        cursor = (
            max(after, int(header)) if header.isdigit() and len(header) < 18 else after
        )
        store = service().store

        async def stream():
            pos = cursor
            while not await request.is_disconnected():
                batch = await run_in_threadpool(store.changes, scan_id, pos)
                for seq, payload in batch:
                    pos = seq
                    yield f"id: {seq}\nevent: scan\ndata: {json.dumps(payload)}\n\n"
                    if payload.get("status") in TERMINAL:
                        return
                if not batch:
                    item = await run_in_threadpool(store.get, scan_id)
                    if not item:
                        return
                    if item["status"] in TERMINAL:
                        if not await run_in_threadpool(store.changes, scan_id, pos):
                            return
                await asyncio.sleep(0.2)

        return StreamingResponse(
            stream(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
        )

    @app.post("/api/v1/scans/{scan_id}/cancel", tags=["Manage"])
    def cancel(scan_id: str):
        read(scan_id)
        if not service().cancel(scan_id):
            raise HTTPException(409, "Scan has already finished.")
        return {"cancel_requested": True}

    @app.delete("/api/v1/scans/{scan_id}", tags=["Manage"])
    def remove(scan_id: str):
        if read(scan_id)["status"] not in TERMINAL:
            raise HTTPException(409, "Wait for completion or cancel first.")
        service().store.delete(scan_id)
        return {"deleted": scan_id}

    @app.delete("/api/v1/cache", tags=["Manage"])
    def clear_cache():
        return {"removed": service().store.clear()}

    add_routes(app, service)
    return app


app = create_app()
