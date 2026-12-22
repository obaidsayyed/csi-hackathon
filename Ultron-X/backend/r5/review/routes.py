"""Read-only review routes, with explicit verification linkage."""

from typing import Literal

from fastapi import APIRouter, Query
from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool

from . import assistant
from .evidence import Review
from .formats import TYPES, render

Format = Literal["json", "sarif", "sbom", "vex", "pdf", "bundle"]


def add_routes(app, service):
    router = APIRouter(prefix="/api/v1", tags=["Review and export"])

    def load(sid, vid):
        return Review.load(service().store, sid, vid)

    @router.get("/assistant")
    async def assistant_status():
        """Check for local qwen2.5:3b without loading, pulling or running the model."""
        return await assistant.health()

    @router.post("/assistant/preload")
    async def preload():
        """Request local model loading once. No downloads, scan data or questions."""
        return await assistant.preload()

    @router.get("/scans/{scan_id}/review")
    def review(scan_id: str, verification_id: str | None = None,
               limit: int = Query(30, ge=1, le=200), offset: int = Query(0, ge=0)):
        """Page through findings by review priority with file evidence and context."""
        report = load(scan_id, verification_id)
        return {**report.header(), "total": len(report.findings), "offset": offset,
                "findings": [report.brief(f) for f in report.findings[offset:offset+limit]]}

    @router.post("/scans/{scan_id}/explain")
    async def explain(scan_id: str, body: assistant.Ask):
        """Ask about a finding and optionally include a related verification job."""
        report = await run_in_threadpool(load, scan_id, body.verification_id)
        return await assistant.explain(report, body)

    @router.get("/scans/{scan_id}/reports/{format}", response_class=Response,
                responses={200: {"content": {kind: {"schema": {"type": "string", "format": "binary"}}
                                              for _, kind in TYPES.values()}}})
    def export(scan_id: str, format: Format, verification_id: str | None = None):
        """Download one export or a ZIP of all five. Use the original scan ID in the path."""
        report = load(scan_id, verification_id)
        filename, content_type = TYPES[format]
        return Response(content=render(report, format), media_type=content_type, headers={
            "Content-Disposition": f'attachment; filename="Ultron-X-{filename}"',
            "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
        })

    app.include_router(router)
