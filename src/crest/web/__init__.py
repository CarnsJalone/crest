"""HTML adapter: JinjaX components and pages, rendered in-process (no HTTP calls to /api)."""

import hashlib
import json
from functools import cache
from pathlib import Path
from typing import Any

import jinja2
import jinjax
from markupsafe import Markup

PKG = Path(__file__).resolve().parent.parent
STATIC = PKG / "static"


@cache
def _icons() -> dict[str, str]:
    return json.loads((Path(__file__).parent / "icons.json").read_text())


def icon_svg(name: str) -> Markup:
    body = _icons().get(name) or _icons()["circle"]
    return Markup(body)  # vendored Lucide markup, not user input


def static_url(path: str) -> str:
    # Version query so a deploy never serves stale CSS/JS. Fonts are pinned files referenced
    # without a query by the built CSS; the preload must use that exact URL or it downloads twice.
    if path.endswith((".css", ".js")):
        return f"/static/{path}?v={_version()}"
    return f"/static/{path}"


_signature: tuple[tuple[str, int, int], ...] | None = None
_digest = "dev"


def _version() -> str:
    """Short content hash of everything under static/ (except sources), so any change busts caches.

    Memoised on (path, mtime, size) so a request costs one directory walk, not a re-hash.
    """
    global _signature, _digest
    files = sorted(
        p for p in STATIC.rglob("*") if p.is_file() and "src" not in p.relative_to(STATIC).parts[:1]
    )
    sig = tuple((str(p), p.stat().st_mtime_ns, p.stat().st_size) for p in files)
    if sig != _signature:
        h = hashlib.sha256()
        for p in files:
            h.update(str(p.relative_to(STATIC)).encode())
            h.update(p.read_bytes())
        _signature, _digest = sig, h.hexdigest()[:12]
    return _digest


@cache
def catalog() -> jinjax.Catalog:
    env = jinja2.Environment(extensions=["jinja2.ext.do"], autoescape=True)
    cat = jinjax.Catalog(jinja_env=env, globals={"icon_svg": icon_svg, "static": static_url})
    cat.add_folder(PKG / "components")
    cat.add_folder(PKG / "templates")
    return cat


def render(component: str, **kw: Any) -> str:
    return catalog().render(component, **kw)
