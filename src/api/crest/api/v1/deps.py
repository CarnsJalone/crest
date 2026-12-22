"""Request-scoped dependencies: one DB session per request, services built on it."""

from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from crest.services.breaks import BreakService
from crest.services.check_backs import CheckBackService
from crest.services.config import ConfigService
from crest.services.integrations import IntegrationService
from crest.services.push import PushService, contact_for
from crest.services.sessions import SessionService
from crest.services.stats import StatsService


def get_db(request: Request) -> Iterator[Session]:
    session = request.app.state.session_factory()
    try:
        yield session  # services commit their own unit of work; anything else rolls back
    finally:
        session.close()


Db = Annotated[Session, Depends(get_db)]


def config_service(db: Db, request: Request) -> ConfigService:
    return ConfigService(db, request.app.state.clock, request.app.state.rng)


def session_service(db: Db, request: Request) -> SessionService:
    return SessionService(db, request.app.state.clock)


def break_service(db: Db, request: Request) -> BreakService:
    return BreakService(db, request.app.state.clock, request.app.state.rng)


def check_back_service(db: Db, request: Request) -> CheckBackService:
    return BreakService(db, request.app.state.clock).check_backs


def stats_service(db: Db, request: Request) -> StatsService:
    return StatsService(db, request.app.state.clock)


def integration_service(db: Db, request: Request) -> IntegrationService:
    return IntegrationService(db, request.app.state.clock)


def push_service(db: Db, request: Request) -> PushService:
    cfg = request.app.state.settings
    return PushService(
        db,
        request.app.state.clock,
        subject=contact_for(cfg.public_url, cfg.vapid_subject),
        private_key=cfg.vapid_private_key,
    )


Config = Annotated[ConfigService, Depends(config_service)]
Sessions = Annotated[SessionService, Depends(session_service)]
Breaks = Annotated[BreakService, Depends(break_service)]
CheckBacks = Annotated[CheckBackService, Depends(check_back_service)]
Stats = Annotated[StatsService, Depends(stats_service)]
Integrations = Annotated[IntegrationService, Depends(integration_service)]
Push = Annotated[PushService, Depends(push_service)]
