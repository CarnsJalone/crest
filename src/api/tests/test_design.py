import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import api.crest as crest
from api.crest.main import create_app
from api.crest.settings import Settings
from api.crest.web import STATIC, icon_svg
from api.tools import check_budget

SRC = Path(__file__).resolve().parent.parent
CSS = (STATIC / "src/app.css").read_text()  # legacy Jinja UI; removed in phase 5
TOKENS = (SRC.parent / "client/src/styles/tokens.css").read_text()
COMPONENTS = SRC / "crest/components"
GALLERY = (SRC / "crest/templates/dev/Gallery.jinja").read_text()

# (foreground, background, minimum ratio): text pairs need 4.5:1 (WCAG AA), focus ring 3:1.
PAIRS = [
    ("ink", "bg", 4.5),
    ("ink", "surface", 4.5),
    ("ink", "raised", 4.5),
    ("muted", "bg", 4.5),
    ("muted", "surface", 4.5),
    ("primary", "bg", 4.5),
    ("primary", "surface", 4.5),
    ("on-primary", "primary", 4.5),
    ("on-primary-soft", "primary-soft", 4.5),
    ("on-sand", "sand", 4.5),
    ("on-coral", "coral", 4.5),
    ("on-coral-soft", "coral-soft", 4.5),
    ("line-strong", "surface", 3.0),
    ("line-strong", "bg", 3.0),
    ("focus", "bg", 3.0),
    ("focus", "surface", 3.0),
]


def _tokens(theme: str) -> dict[str, str]:
    block = re.search(rf"/\* tokens:{theme} \*/\s*[^{{]+\{{([^}}]+)\}}", TOKENS)
    assert block, theme
    return dict(re.findall(r"--([a-z-]+):\s*(#[0-9a-f]{6})", block.group(1)))


def _luminance(hex_color: str) -> float:
    def channel(c: int) -> float:
        s = c / 255
        return s / 12.92 if s <= 0.04045 else ((s + 0.055) / 1.055) ** 2.4

    r, g, b = (int(hex_color[i : i + 2], 16) for i in (1, 3, 5))
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)


def _ratio(a: str, b: str) -> float:
    hi, lo = sorted((_luminance(a), _luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


@pytest.mark.parametrize("theme", ["light", "dark"])
def test_token_contrast(theme: str) -> None:
    t = _tokens(theme)
    failures = [
        f"{fg} on {bg}: {_ratio(t[fg], t[bg]):.2f} < {need}"
        for fg, bg, need in PAIRS
        if _ratio(t[fg], t[bg]) < need
    ]
    assert not failures, failures


def test_both_themes_define_the_same_tokens() -> None:
    assert _tokens("light").keys() == _tokens("dark").keys()


def test_every_component_is_in_the_gallery() -> None:
    missing = [
        p.stem
        for p in COMPONENTS.glob("*.jinja")
        if p.stem != "Layout" and f"<{p.stem}" not in GALLERY
    ]
    assert not missing


def test_gallery_is_dev_only(settings: Settings) -> None:
    client = TestClient(create_app(settings))  # env=test: dev pages on
    r = client.get("/dev/components")
    assert r.status_code == 200 and "<title>crest components</title>" in r.text
    assert 'name="viewport"' in r.text and "viewport-fit=cover" in r.text
    assert client.get("/static/js/app.js").status_code == 200
    prod = TestClient(create_app(settings.model_copy(update={"env": "prod"})))
    assert "crest components" not in prod.get("/dev/components").text  # the SPA answers instead


def test_unknown_icon_falls_back() -> None:
    assert icon_svg("not-an-icon") == icon_svg("circle")
    assert "path" in icon_svg("waves")


@pytest.mark.skipif(
    not (STATIC / "dist/app.css").exists(), reason="CSS not built (python tools/tailwind.py build)"
)
def test_first_load_budget() -> None:
    assert check_budget.main() == 0


def test_vendored_assets_match_recorded_hashes() -> None:
    import hashlib

    rows = re.findall(
        r"^\| ([\w./-]+) \|.*\| ([0-9a-f]{64}) \|$", (STATIC / "VENDORED.md").read_text(), re.M
    )
    assert len(rows) == 4
    for rel, digest in rows:
        assert hashlib.sha256((STATIC / rel).read_bytes()).hexdigest() == digest, rel


def test_font_preload_matches_the_css_url() -> None:
    from api.crest.web import static_url

    assert static_url("fonts/inter-latin-wght.woff2") == "/static/fonts/inter-latin-wght.woff2"
    assert "../fonts/inter-latin-wght.woff2" in CSS
    assert "?v=" in static_url("dist/app.css")


def test_component_tags_never_interpolate_attrs() -> None:
    """JinjaX passes plain attributes on component tags literally: `{{ }}` there is a bug."""
    tag = re.compile(r"<[A-Z][A-Za-z]*\b[^>]*?\{\{", re.S)
    root = Path(crest.__file__).parent
    bad = [str(p.relative_to(root)) for p in root.rglob("*.jinja") if tag.search(p.read_text())]
    assert not bad, f'use :attr="expr" on component tags: {bad}'


def test_example_config_icons_are_all_vendored() -> None:
    from api.crest.config.validator import validate_dir
    from api.crest.web import _icons
    from api.tests.conftest import EXAMPLE

    b = validate_dir(EXAMPLE).bundle
    used = {i.icon for i in (*b.swells, *b.breaks) if i.icon}
    assert used and used <= set(_icons()), used - set(_icons())
