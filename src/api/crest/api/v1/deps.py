"""Request-scoped dependencies: one DB session per request, services built on it."""

from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from crest.models.auth_session import AuthSession
from crest.models.enums.user_role import UserRole
from crest.models.user import User
from crest.services.auth import AuthService
from crest.services.auth_providers import AuthProviderService
from crest.services.breaks import BreakService
from crest.services.check_backs import CheckBackService
from crest.services.config import ConfigService
from crest.services.errors import Forbidden, Unauthenticated
from crest.services.integrations import IntegrationService
from crest.services.notes import NoteService
from crest.services.oidc_login import OidcLoginService
from crest.services.plans import PlanService
from crest.services.push import PushService, contact_for
from crest.services.reports import ReportService
from crest.services.sessions import SessionService
from crest.services.stats import StatsService
from crest.services.support import SupportService
from crest.services.users import UserService
from crest.web.cookies import COOKIE


def get_db(request: Request) -> Iterator[Session]:
    session = request.app.state.session_factory()
    try:
        yield session  # services commit their own unit of work; anything else rolls back
    finally:
        session.close()


Db = Annotated[Session, Depends(get_db)]


def auth_service(db: Db, request: Request) -> AuthService:
    app = request.app
    return AuthService(
        db,
        app.state.clock,
        app.state.hasher,
        session_days=app.state.settings.session_days,
        throttle=app.state.throttle,
    )


def user_service(db: Db, request: Request) -> UserService:
    return UserService(db, request.app.state.clock, request.app.state.hasher)


def oidc_login_service(db: Db, request: Request, auth: "Auth", users: "Users") -> OidcLoginService:
    app = request.app
    return OidcLoginService(db, app.state.clock, app.state.oidc, auth, users)


def provider_service(db: Db, request: Request) -> AuthProviderService:
    return AuthProviderService(db, request.app.state.clock, request.app.state.oidc)


def base_url(request: Request) -> str:
    """Where this crest is reached from outside: the configured address, else this request's."""
    return request.app.state.settings.public_url or str(request.base_url).rstrip("/")


Auth = Annotated[AuthService, Depends(auth_service)]
Users = Annotated[UserService, Depends(user_service)]
OidcLogin = Annotated[OidcLoginService, Depends(oidc_login_service)]
Providers = Annotated[AuthProviderService, Depends(provider_service)]


def current_session(request: Request, auth: Auth) -> tuple[User, AuthSession]:
    """Who is asking, from the sign-in cookie. Every route outside `public` depends on this.

    This is the one place to teach about API tokens later (an `Authorization: Bearer` header).
    """
    found = auth.resolve(request.cookies.get(COOKIE))
    if found is None:
        raise Unauthenticated("sign in to continue")
    request.state.user = found[0]
    return found


def current_user(found: Annotated[tuple[User, AuthSession], Depends(current_session)]) -> User:
    return found[0]


def require_admin(user: Annotated[User, Depends(current_user)]) -> User:
    if user.role is not UserRole.ADMIN:
        raise Forbidden("only an admin can do that")
    return user


CurrentUser = Annotated[User, Depends(current_user)]
CurrentSession = Annotated[tuple[User, AuthSession], Depends(current_session)]
Admin = Annotated[User, Depends(require_admin)]


def config_service(db: Db, request: Request, user: CurrentUser) -> ConfigService:
    return ConfigService(db, request.app.state.clock, request.app.state.rng, user_id=user.id)


def support_service(db: Db, request: Request, user: CurrentUser) -> SupportService:
    return SupportService(db, request.app.state.clock, user_id=user.id)


def note_service(db: Db, request: Request, user: CurrentUser) -> NoteService:
    return NoteService(db, request.app.state.clock, user_id=user.id)


def session_service(db: Db, request: Request, user: CurrentUser) -> SessionService:
    return SessionService(db, request.app.state.clock, request.app.state.rng, user_id=user.id)


def break_service(db: Db, request: Request, user: CurrentUser) -> BreakService:
    return BreakService(db, request.app.state.clock, request.app.state.rng, user_id=user.id)


def check_back_service(db: Db, request: Request, user: CurrentUser) -> CheckBackService:
    return BreakService(db, request.app.state.clock, user_id=user.id).check_backs


def stats_service(db: Db, request: Request, user: CurrentUser) -> StatsService:
    return StatsService(db, request.app.state.clock, user=user)


def report_service(db: Db, request: Request, user: CurrentUser) -> ReportService:
    return ReportService(db, request.app.state.clock, user=user)


def plan_service(db: Db, request: Request, user: CurrentUser) -> PlanService:
    return PlanService(db, request.app.state.clock, request.app.state.rng, user=user)


def integration_service(db: Db, request: Request, user: CurrentUser) -> IntegrationService:
    return IntegrationService(db, request.app.state.clock, user_id=user.id)


def push_service(db: Db, request: Request, user: CurrentUser) -> PushService:
    cfg = request.app.state.settings
    return PushService(
        db,
        request.app.state.clock,
        subject=contact_for(cfg.public_url, cfg.vapid_subject),
        private_key=cfg.vapid_private_key,
        user_id=user.id,
    )


Config = Annotated[ConfigService, Depends(config_service)]
Support = Annotated[SupportService, Depends(support_service)]
Notes = Annotated[NoteService, Depends(note_service)]
Sessions = Annotated[SessionService, Depends(session_service)]
Breaks = Annotated[BreakService, Depends(break_service)]
CheckBacks = Annotated[CheckBackService, Depends(check_back_service)]
Stats = Annotated[StatsService, Depends(stats_service)]
Reports = Annotated[ReportService, Depends(report_service)]
Plans = Annotated[PlanService, Depends(plan_service)]
Integrations = Annotated[IntegrationService, Depends(integration_service)]
Push = Annotated[PushService, Depends(push_service)]
