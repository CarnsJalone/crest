"""Request-scoped dependencies: one DB session per request, services built on it."""

from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from crest.services.flow import FlowService
from crest.services.rules import RuleService
from crest.services.sessions import SessionService
from crest.services.stats import StatsService


def get_db(request: Request) -> Iterator[Session]:
    session = request.app.state.session_factory()
    try:
        yield session  # services commit their own unit of work; anything else rolls back
    finally:
        session.close()


Db = Annotated[Session, Depends(get_db)]


def flow_service(db: Db, request: Request) -> FlowService:
    return FlowService(db, request.app.state.clock, request.app.state.rng)


def session_service(db: Db, request: Request) -> SessionService:
    return SessionService(db, request.app.state.clock)


def rule_service(db: Db, request: Request) -> RuleService:
    return RuleService(db, request.app.state.clock)


def stats_service(db: Db, request: Request) -> StatsService:
    return StatsService(db, request.app.state.clock)


Flow = Annotated[FlowService, Depends(flow_service)]
Sessions = Annotated[SessionService, Depends(session_service)]
Rules = Annotated[RuleService, Depends(rule_service)]
Stats = Annotated[StatsService, Depends(stats_service)]
