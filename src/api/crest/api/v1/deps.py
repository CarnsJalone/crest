"""Request-scoped dependencies: one DB session per request, services built on it."""

from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from api.crest.services.config import ConfigService
from api.crest.services.sessions import SessionService
from api.crest.services.stats import StatsService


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


def stats_service(db: Db, request: Request) -> StatsService:
    return StatsService(db, request.app.state.clock)


Config = Annotated[ConfigService, Depends(config_service)]
Sessions = Annotated[SessionService, Depends(session_service)]
Stats = Annotated[StatsService, Depends(stats_service)]
