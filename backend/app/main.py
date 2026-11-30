import asyncio
import logging
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from . import auth
from .api import overview, projects, tasks, workspaces
from .core import engine, settings
from .services import deadline_reminders

logger = logging.getLogger("teamflow")


async def reminders():
    while True:
        try:
            await asyncio.to_thread(deadline_reminders)
        except SQLAlchemyError:
            logger.exception("deadline_reminder_failed")
        await asyncio.sleep(3600)


@asynccontextmanager
async def lifespan(app):
    worker = asyncio.create_task(reminders()) if settings.app_env != "test" else None
    try:
        yield
    finally:
        if worker:
            worker.cancel()
            with suppress(asyncio.CancelledError):
                await worker


app = FastAPI(title="TeamFlow API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.app_origin],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-TeamFlow-CSRF"],
)


@app.exception_handler(IntegrityError)
async def conflict(request: Request, exc: IntegrityError):
    logger.warning(
        "integrity_conflict method=%s route=%s",
        request.method,
        getattr(request.scope.get("route"), "path", None),
    )
    return JSONResponse(status_code=409, content={"detail": "This change conflicts with an existing record."})


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    errors = [{"loc": e["loc"], "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": errors})


@app.exception_handler(SQLAlchemyError)
async def database_error(request: Request, exc: SQLAlchemyError):
    logger.error("database_error kind=%s", type(exc).__name__)
    return JSONResponse(status_code=500, content={"detail": "A database error occurred."})


@app.exception_handler(Exception)
async def unexpected_error(request: Request, exc: Exception):
    logger.error(
        "unexpected_error kind=%s method=%s route=%s",
        type(exc).__name__,
        request.method,
        getattr(request.scope.get("route"), "path", None),
    )
    return JSONResponse(status_code=500, content={"detail": "An unexpected error occurred."})


@app.get("/api/v1/health")
def health():
    try:
        with engine.connect() as db:
            db.execute(text("SELECT 1"))
        return {"status": "ok"}
    except SQLAlchemyError:
        return JSONResponse(status_code=503, content={"status": "unavailable"})


for module, tag in [
    (auth, "Auth and users"),
    (workspaces, "Workspaces and labels"),
    (projects, "Projects"),
    (tasks, "Issues and comments"),
    (overview, "Analytics and notifications"),
]:
    app.include_router(module.router, prefix="/api/v1", tags=[tag])
