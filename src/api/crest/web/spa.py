"""Serves the built Angular app (one image, one deployable).

Every non-API GET that is not a real file gets `index.html`, so deep links and reloads work.
Hashed build files are immutable; everything else revalidates (they carry an ETag).
"""

import re
from pathlib import Path

from fastapi import APIRouter, FastAPI
from fastapi.responses import FileResponse, PlainTextResponse, Response
from starlette.exceptions import HTTPException

HASHED = re.compile(r"-[A-Za-z0-9_-]{8}\.(?:js|css)$")  # main-KXKATQ24.js, styles-22WE7ZAW.css
IMMUTABLE = "public, max-age=31536000, immutable"
REVALIDATE = "no-cache"
NOT_BUILT = "The web app is not built. Run `npm run build` in client/, or `npm start` for dev."


class SpaNotBuilt(RuntimeError):
    pass


def is_built(spa_dir: Path) -> bool:
    return (spa_dir / "index.html").is_file()


def install(app: FastAPI, spa_dir: Path) -> None:
    """Register the catch-all. Call it LAST: it matches every GET the other routes did not."""
    router = APIRouter(include_in_schema=False)
    root = spa_dir.resolve()

    def file_response(path: Path) -> FileResponse:
        cache = IMMUTABLE if HASHED.search(path.name) else REVALIDATE
        return FileResponse(path, headers={"Cache-Control": cache})

    @router.get("/{path:path}")
    def serve(path: str) -> Response:
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "Not Found")  # unknown API routes stay JSON, never HTML
        if not is_built(root):
            return PlainTextResponse(NOT_BUILT, status_code=503)
        target = (root / path).resolve()
        if path and target.is_relative_to(root) and target.is_file():
            return file_response(target)
        if "." in path.rsplit("/", 1)[-1]:
            raise HTTPException(404, "Not Found")  # a missing asset is a 404, not the app shell
        return file_response(root / "index.html")

    app.include_router(router)
