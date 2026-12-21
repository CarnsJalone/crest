"""ASGI entry point: `uvicorn crest.main:create_app --factory`.

A factory (no module-level app) so importing this module has no side effects: tests and the CLI
build their own app with their own settings.
"""

import asyncio
import logging
import random
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest

from crest import scheduler
from crest.api import health, v1
from crest.bootstrap import ConfigNotFound, boot
from crest.config.validator import ConfigValidationError
from crest.db import make_engine, make_session_factory
from crest.models.base import utcnow
from crest.settings import Settings, get_settings
from crest.web import spa

log = logging.getLogger("crest")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    logging.basicConfig(
        level=settings.log_level.upper(), format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    engine = make_engine(settings)
    factory = make_session_factory(engine)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        # An invalid config raises here and uvicorn exits non-zero: fail fast, every error logged.
        try:
            app.state.boot = boot(settings, engine, factory)
        except ConfigValidationError as e:
            log.error("refusing to start: config has %d error(s)", len(e.issues))
            for issue in e.issues:
                log.error("  %s", issue)
            raise
        except ConfigNotFound as e:
            log.error("refusing to start: %s", e)
            raise
        if settings.env == "prod" and not spa.is_built(settings.spa_dir):
            log.error("refusing to start: no built web app in %s", settings.spa_dir)
            raise spa.SpaNotBuilt(str(settings.spa_dir))
        if not spa.is_built(settings.spa_dir):
            log.warning("web app not built: %s", spa.NOT_BUILT)
        app.state.ready = True
        worker = (
            asyncio.create_task(
                scheduler.run(factory, lambda: app.state.clock(), settings), name="check-backs"
            )
            if settings.scheduler_enabled
            else None
        )
        yield
        if worker is not None:
            await scheduler.stop(worker)
        engine.dispose()

    app = FastAPI(
        title="crest",
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )
    app.state.settings = settings
    app.state.session_factory = factory
    app.state.ready = False
    app.state.clock = utcnow  # tests swap these for deterministic time / random picks
    app.state.rng = random.Random()

    app.include_router(health.router)
    v1.install(app)

    # A plain route, not a Mount: a Mount only matches "/metrics/", so the SPA catch-all
    # would answer "/metrics" (what scrapers request) instead.
    @app.get("/metrics", include_in_schema=False)
    def metrics() -> Response:
        return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

    spa.install(app, settings.spa_dir)  # last: catches every other GET
    return app
