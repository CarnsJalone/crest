"""The sign-in cookie, and what a `next` address is allowed to be."""

from urllib.parse import unquote, urlsplit

from fastapi import Request, Response

from crest.settings import Settings

COOKIE = "crest_session"
FLOW_COOKIE = "crest_oidc"
FLOW_PATH = "/api/v1/auth/oidc"
FLOW_SECONDS = 600


def is_secure(request: Request, settings: Settings) -> bool:
    """https from the request (a TLS proxy plus uvicorn --proxy-headers), or an https
    CREST_PUBLIC_URL when the request came in on that very host. A browser drops a Secure cookie
    set over plain http, so marking one for a LAN address would silently break signing in."""
    if request.url.scheme == "https":
        return True
    public = urlsplit(settings.public_url or "")
    return public.scheme == "https" and public.netloc.lower() == request.url.netloc.lower()


def set_session(response: Response, token: str, request: Request, settings: Settings) -> None:
    response.set_cookie(
        COOKIE,
        token,
        max_age=settings.session_days * 86400,
        httponly=True,
        samesite="lax",
        secure=is_secure(request, settings),
        path="/",
    )


def clear_session(response: Response) -> None:
    response.delete_cookie(COOKIE, path="/", httponly=True, samesite="lax")


def set_flow(response: Response, state: str, request: Request, settings: Settings) -> None:
    response.set_cookie(
        FLOW_COOKIE,
        state,
        max_age=FLOW_SECONDS,
        httponly=True,
        samesite="lax",
        secure=is_secure(request, settings),
        path=FLOW_PATH,
    )


def clear_flow(response: Response) -> None:
    response.delete_cookie(FLOW_COOKIE, path=FLOW_PATH, httponly=True, samesite="lax")


def safe_next(raw: str | None) -> str:
    """Where to go after signing in: a path on this site, or `/`. Never another site."""
    if not raw or not raw.startswith("/"):
        return "/"
    for text in (raw, unquote(raw)):
        if text.startswith(("//", "/\\")) or "\\" in text:
            return "/"
        if any(ord(c) < 32 or ord(c) == 127 for c in text):
            return "/"
    parts = urlsplit(raw)
    if parts.scheme or parts.netloc:
        return "/"
    if parts.path.rstrip("/") in ("/login", "/setup"):
        return "/"
    return raw
