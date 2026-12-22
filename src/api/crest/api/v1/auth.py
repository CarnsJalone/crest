"""Signing in and out, and the signed-in account. Public routes first, then member routes."""

from typing import Annotated
from urllib.parse import urlencode

from fastapi import APIRouter, Query, Request, Response, status
from fastapi.responses import RedirectResponse

from crest.api.v1.deps import (
    Admin,
    Auth,
    CurrentSession,
    CurrentUser,
    Db,
    OidcLogin,
    Providers,
    Users,
    base_url,
)
from crest.models.enums.auth_method import AuthMethod
from crest.models.enums.user_role import UserRole
from crest.models.user import User
from crest.repositories.users import UserRepo
from crest.schemas.auth import (
    AuthSettingsOut,
    AuthSettingsUpdate,
    AuthStatusOut,
    DeviceOut,
    IdentityOut,
    LoginIn,
    LogoutOut,
    MeOut,
    MeUpdate,
    PasswordChange,
    ProviderButton,
    SetupIn,
)
from crest.schemas.integrations import TestOut
from crest.schemas.providers import (
    DiscoverIn,
    DiscoverOut,
    ProviderCreate,
    ProviderOut,
    ProviderUpdate,
)
from crest.services.auth_providers import redirect_uri
from crest.services.errors import ServiceError
from crest.web import cookies

# Open to anyone: how to sign in, and signing in.
public = APIRouter(tags=["auth"])
# Open to anyone signed in.
router = APIRouter(tags=["auth"])
# Open to admins only.
admin_router = APIRouter(tags=["auth"])


def me_out(user: User, db: Db) -> MeOut:
    views = UserRepo(db).identity_views(user.id)
    return MeOut(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        email=user.email,
        role=UserRole(user.role),
        timezone=user.timezone,
        has_password=user.password_hash is not None,
        identities=[
            IdentityOut(
                id=i.id,
                provider_id=i.provider_id,
                provider_name=name,
                email=i.email,
                last_login_at=i.last_login_at,
            )
            for i, name in views
        ],
    )


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@public.get("/auth/status", response_model=AuthStatusOut)
def auth_status(auth: Auth, users: Users, db: Db) -> AuthStatusOut:
    """What the sign-in page shows: first-run setup, password sign-in, provider buttons."""
    providers = [
        ProviderButton(
            id=p.id,
            name=p.name,
            button_label=(p.config.get("button_label") or f"Sign in with {p.name}"),
        )
        for p in UserRepo(db).enabled_providers()
    ]
    return AuthStatusOut(
        setup_required=users.setup_required(), local_login=auth.local_login(), providers=providers
    )


@public.post("/auth/setup", response_model=MeOut, status_code=status.HTTP_201_CREATED)
def setup(data: SetupIn, request: Request, response: Response, users: Users, auth: Auth, db: Db):
    """First run only: make the admin account, and sign in as it."""
    user = users.create_first_admin(data.username, data.password, data.display_name, data.timezone)
    token = auth.start_session(
        user,
        AuthMethod.PASSWORD,
        user_agent=request.headers.get("user-agent"),
    )
    cookies.set_session(response, token, request, request.app.state.settings)
    return me_out(user, db)


@public.post("/auth/login", response_model=MeOut)
def login(data: LoginIn, request: Request, response: Response, auth: Auth, db: Db) -> MeOut:
    user, token = auth.login(
        data.username, data.password, _ip(request), request.headers.get("user-agent")
    )
    cookies.set_session(response, token, request, request.app.state.settings)
    return me_out(user, db)


# ---- signed in -------------------------------------------------------------------------------


@router.get("/auth/me", response_model=MeOut)
def me(user: CurrentUser, db: Db) -> MeOut:
    return me_out(user, db)


@router.patch("/auth/me", response_model=MeOut)
def update_me(data: MeUpdate, user: CurrentUser, users: Users, db: Db) -> MeOut:
    return me_out(
        users.update_me(user.id, display_name=data.display_name, timezone=data.timezone), db
    )


@router.post("/auth/me/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(data: PasswordChange, found: CurrentSession, users: Users) -> Response:
    user, session = found
    users.change_password(user.id, data.current, data.new, keep_session_id=session.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/auth/me/sessions", response_model=list[DeviceOut])
def devices(found: CurrentSession, auth: Auth) -> list[DeviceOut]:
    user, current = found
    return [
        DeviceOut(
            id=s.id,
            label=s.label,
            method=s.method,
            created_at=s.created_at,
            last_seen_at=s.last_seen_at,
            current=s.id == current.id,
        )
        for s in auth.list_sessions(user.id)
    ]


@router.post("/auth/me/sessions/sign-out-others", status_code=status.HTTP_204_NO_CONTENT)
def sign_out_others(found: CurrentSession, auth: Auth) -> Response:
    user, current = found
    auth.revoke_others(user.id, current.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/auth/me/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_device(session_id: str, user: CurrentUser, auth: Auth) -> Response:
    auth.revoke(user.id, session_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/auth/me/identities/{identity_id}", status_code=status.HTTP_204_NO_CONTENT)
def disconnect(identity_id: str, user: CurrentUser, users: Users) -> Response:
    users.unlink_identity(user.id, identity_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/auth/logout", response_model=LogoutOut)
def logout(
    request: Request, response: Response, auth: Auth, providers: Providers, _: CurrentUser
) -> LogoutOut:
    """Ends this browser's sign-in. `redirect` is set when the provider should be told too."""
    ended = auth.logout(request.cookies.get(cookies.COOKIE))
    cookies.clear_session(response)
    return LogoutOut(redirect=providers.end_session_url(ended, base_url(request)))


# ---- sign-in providers ------------------------------------------------------------------------


def _redirect_uri(request: Request, provider_id: str) -> str:
    return redirect_uri(base_url(request), provider_id)


def _with_query(path: str, **params: str) -> str:
    return path + ("&" if "?" in path else "?") + urlencode(params)


def _reason(e: ServiceError) -> str:
    return str((e.extra or {}).get("reason") or e.code)


def _begin(
    request: Request,
    login: OidcLogin,
    provider_id: str,
    next_: str | None,
    link_user_id: str | None,
) -> RedirectResponse:
    target = cookies.safe_next(next_)
    try:
        url, state = login.start(
            provider_id,
            next_path=target,
            redirect_uri=_redirect_uri(request, provider_id),
            link_user_id=link_user_id,
        )
    except ServiceError as e:
        # A page navigation, so it answers with a page to land on, never a JSON error.
        where = _with_query(target, error=_reason(e)) if link_user_id else "/login"
        if not link_user_id:
            where = _with_query(where, error=_reason(e))
        return RedirectResponse(where, status.HTTP_302_FOUND)
    out = RedirectResponse(url, status.HTTP_302_FOUND)
    cookies.set_flow(out, state, request, request.app.state.settings)
    return out


@public.get("/auth/oidc/{provider_id}/start", include_in_schema=True)
def oidc_start(
    provider_id: str, request: Request, login: OidcLogin, next: str | None = None
) -> RedirectResponse:
    """Send the browser to the provider's sign-in page."""
    return _begin(request, login, provider_id, next, None)


@router.get("/auth/oidc/{provider_id}/link")
def oidc_link(
    provider_id: str, request: Request, login: OidcLogin, user: CurrentUser, next: str | None = None
) -> RedirectResponse:
    """Connect your signed-in account to a provider (the same trip, ending back where you were)."""
    return _begin(request, login, provider_id, next, user.id)


@public.get("/auth/oidc/{provider_id}/callback")
def oidc_callback(
    provider_id: str,
    request: Request,
    login: OidcLogin,
    auth: Auth,
    code: Annotated[str | None, Query(max_length=2048)] = None,
    state: Annotated[str | None, Query(max_length=256)] = None,
    error: Annotated[str | None, Query(max_length=200)] = None,
) -> RedirectResponse:
    """Where the provider sends the browser back. Always answers with a redirect to a page."""
    settings = request.app.state.settings
    try:
        result = login.callback(
            provider_id,
            code=code,
            state=state,
            cookie_state=request.cookies.get(cookies.FLOW_COOKIE),
            provider_error=error,
            redirect_uri=_redirect_uri(request, provider_id),
            user_agent=request.headers.get("user-agent"),
        )
    except ServiceError as e:
        signed_in = auth.resolve(request.cookies.get(cookies.COOKIE)) is not None
        where = "/settings/account" if signed_in else "/login"
        out = RedirectResponse(_with_query(where, error=_reason(e)), status.HTTP_302_FOUND)
        cookies.clear_flow(out)
        return out
    if result.linked:
        out = RedirectResponse(
            _with_query(result.next_path, connected=provider_id), status.HTTP_302_FOUND
        )
    else:
        out = RedirectResponse(cookies.safe_next(result.next_path), status.HTTP_302_FOUND)
        assert result.token is not None
        cookies.set_session(out, result.token, request, settings)
    cookies.clear_flow(out)
    return out


# ---- admin: sign-in settings and providers ---------------------------------------------------


@admin_router.get("/auth/settings", response_model=AuthSettingsOut)
def get_settings(auth: Auth) -> AuthSettingsOut:
    return AuthSettingsOut(local_login=auth.local_login())


@admin_router.patch("/auth/settings", response_model=AuthSettingsOut)
def update_settings(data: AuthSettingsUpdate, auth: Auth, admin: Admin) -> AuthSettingsOut:
    return AuthSettingsOut(local_login=auth.update_settings(admin, data.local_login).local_login)


@admin_router.get("/auth/providers", response_model=list[ProviderOut])
def list_providers(request: Request, providers: Providers) -> list[ProviderOut]:
    return providers.items(base_url(request))


@admin_router.post(
    "/auth/providers", response_model=ProviderOut, status_code=status.HTTP_201_CREATED
)
def create_provider(data: ProviderCreate, request: Request, providers: Providers) -> ProviderOut:
    return providers.create(data, base_url(request))


@admin_router.post("/auth/providers/discover", response_model=DiscoverOut)
def discover_provider(data: DiscoverIn, providers: Providers) -> DiscoverOut:
    """What a provider's setup document says, without saving anything."""
    return providers.discover(data.issuer)


@admin_router.get("/auth/providers/{provider_id}", response_model=ProviderOut)
def get_provider(provider_id: str, request: Request, providers: Providers) -> ProviderOut:
    return providers.get(provider_id, base_url(request))


@admin_router.patch("/auth/providers/{provider_id}", response_model=ProviderOut)
def update_provider(
    provider_id: str, data: ProviderUpdate, request: Request, providers: Providers
) -> ProviderOut:
    return providers.update(provider_id, data, base_url(request))


@admin_router.delete("/auth/providers/{provider_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_provider(provider_id: str, providers: Providers) -> Response:
    providers.delete(provider_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@admin_router.post("/auth/providers/{provider_id}/test", response_model=TestOut)
def test_provider(provider_id: str, providers: Providers) -> TestOut:
    return providers.test(provider_id)
