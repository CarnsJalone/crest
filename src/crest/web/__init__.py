"""HTML adapter: JinjaX components and pages, rendered in-process (no HTTP calls to /api)."""

import json
from functools import cache
from importlib.metadata import PackageNotFoundError, version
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


@cache
def _version() -> str:
    try:
        return version("crest")
    except PackageNotFoundError:
        return "dev"


@cache
def catalog() -> jinjax.Catalog:
    env = jinja2.Environment(extensions=["jinja2.ext.do"], autoescape=True)
    cat = jinjax.Catalog(jinja_env=env, globals={"icon_svg": icon_svg, "static": static_url})
    cat.add_folder(PKG / "components")
    cat.add_folder(PKG / "templates")
    return cat


def render(component: str, **kw: Any) -> str:
    return catalog().render(component, **kw)
