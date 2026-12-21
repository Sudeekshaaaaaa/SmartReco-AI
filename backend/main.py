"""FastAPI application entrypoint for SmartReco AI."""

from pathlib import Path
import re
import secrets
import time

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from backend.api.router import build_api_router
from backend.api.routes import health
from backend.core.config import settings
from backend.core.exceptions import register_exception_handlers
from backend.core.logging import configure_logging, reset_request_id, set_request_id
from backend.database.base import Base
from backend.database.connection import engine
import backend.models  # noqa: F401  Ensure ORM tables are registered

logger = configure_logging(
    level=settings.LOG_LEVEL,
    log_format=settings.LOG_FORMAT,
    log_dir=settings.LOG_DIR,
)

# Ensure tables exist when booting against an uninitialized DB (e.g. tests)
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title=settings.APP_NAME,
    description="Intelligent E-Commerce Product Recommendation System",
    version="2.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
)

_SAFE_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")


@app.middleware("http")
async def request_context_and_security_headers(request: Request, call_next):
    """Attach correlation ID, log request timing, and enforce security headers."""
    incoming_id = request.headers.get("X-Request-ID", "").strip()
    request_id = (
        incoming_id
        if _SAFE_REQUEST_ID_RE.match(incoming_id)
        else secrets.token_hex(8)
    )
    token = set_request_id(request_id)
    started = time.perf_counter()
    try:
        response = await call_next(request)
        duration_ms = round((time.perf_counter() - started) * 1000, 2)

        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = (
            "camera=(), microphone=(), geolocation=()"
        )
        if request.url.path.endswith(("/auth/login", "/auth/register", "/auth/me")):
            response.headers["Cache-Control"] = "no-store"

        logger.info(
            "HTTP request completed",
            extra={
                "method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "duration_ms": duration_ms,
                "client_ip": request.client.host if request.client else "unknown",
            },
        )
        return response
    finally:
        reset_request_id(token)


register_exception_handlers(app)

# Canonical versioned API (/api/v1) + backward-compatible unversioned alias (/api)
api_router = build_api_router()
app.include_router(api_router, prefix="/api/v1")
app.include_router(api_router, prefix="/api", include_in_schema=False)
app.include_router(health.router)


def _mount_desktop_frontend(application: FastAPI, frontend_dir: Path) -> bool:
    """Serve the built React SPA when launched by the desktop shell."""
    resolved_root = frontend_dir.resolve()
    index_html = resolved_root / "index.html"
    if not resolved_root.is_dir() or not index_html.is_file():
        logger.warning(
            "SMARTRECO_FRONTEND_DIR is set (%s) but index.html was not found; using JSON root.",
            resolved_root,
        )
        return False

    @application.get("/", include_in_schema=False)
    def desktop_index():
        return FileResponse(index_html)

    @application.get("/{full_path:path}", include_in_schema=False)
    def desktop_spa_fallback(full_path: str):
        first_segment = full_path.split("/", 1)[0].lower()
        if first_segment in {"api", "health", "docs", "redoc", "openapi.json"}:
            raise HTTPException(status_code=404, detail="Not Found")

        candidate = (resolved_root / full_path).resolve()
        if candidate.is_relative_to(resolved_root) and candidate.is_file():
            return FileResponse(candidate)

        return FileResponse(index_html)

    logger.info("Desktop SPA static serving enabled from %s", resolved_root)
    return True


if not (settings.FRONTEND_DIR and _mount_desktop_frontend(app, settings.FRONTEND_DIR)):

    @app.get("/")
    def home():
        return {
            "message": "Welcome to SmartReco AI",
            "project": "E-Commerce Product Recommendation System",
            "status": "running",
            "api_version": "v1",
        }
