"""PWA plumbing served from the site root: the manifest and the service worker (scope /)."""

from fastapi import APIRouter
from fastapi.responses import JSONResponse, Response

from crest.web import STATIC, _version

router = APIRouter(include_in_schema=False)

# Neutral name and copy on purpose: this shows on the home screen and in the app switcher.
MANIFEST = {
    "name": "crest",
    "short_name": "crest",
    "description": "A calm place to check in.",
    "start_url": "/",
    "scope": "/",
    "display": "standalone",
    "background_color": "#f4f9fa",
    "theme_color": "#0e7490",
    "icons": [
        {"src": "/static/icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
        {"src": "/static/icons/icon-512.png", "sizes": "512x512", "type": "image/png"},
        {"src": "/static/icons/icon.svg", "sizes": "any", "type": "image/svg+xml"},
    ],
}


@router.get("/manifest.webmanifest")
def manifest() -> JSONResponse:
    return JSONResponse(MANIFEST, media_type="application/manifest+json")


@router.get("/sw.js")
def service_worker() -> Response:
    body = (STATIC / "js/sw.js").read_text().replace("__VERSION__", _version())
    return Response(
        body,
        media_type="text/javascript",
        headers={"Cache-Control": "no-cache", "Service-Worker-Allowed": "/"},
    )
