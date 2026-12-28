"""Design checks that do not need a browser: token contrast, the first-load budget, icons."""

import re
from pathlib import Path

import pytest

from tools import check_budget

CLIENT = Path(__file__).resolve().parents[2] / "src" / "client" / "src"
TOKENS = (CLIENT / "styles/tokens.css").read_text()
ICON_SET = "\n".join(
    (CLIENT / f"app/shared/ui/icon/{name}.ts").read_text() for name in ("icon-set", "choice-icons")
)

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
    ("on-coral-soft", "surface", 4.5),
    ("muted", "raised", 4.5),
    ("muted", "primary-soft", 4.5),
    ("ink", "primary-soft", 4.5),
    ("primary", "raised", 4.5),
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


@pytest.mark.skipif(
    not (check_budget.SPA / "index.html").exists(), reason="web app not built (npm run build)"
)
def test_first_load_budget() -> None:
    assert check_budget.main() == 0


def test_example_and_builtin_icons_are_all_in_the_icon_set() -> None:
    from api.conftest import EXAMPLE
    from crest.config.builtin import load_builtin
    from crest.config.validator import validate_dir

    b = validate_dir(EXAMPLE, load_builtin()).bundle
    shipped = load_builtin()
    used = {i.icon for i in (*b.swells, *b.breaks, *shipped.swells, *shipped.breaks) if i.icon}
    available = {
        a or b or c
        for a, b, c in re.findall(r"""^  (?:"([\w-]+)"|'([\w-]+)'|(\w+)):""", ICON_SET, re.M)
    }
    assert used and used <= available, used - available


def _mix(a: str, b: str, share: float) -> str:
    """`color-mix(in srgb, a share, b)`."""
    parts = (
        round(int(a[i : i + 2], 16) * share + int(b[i : i + 2], 16) * (1 - share))
        for i in (1, 3, 5)
    )
    return "#" + "".join(f"{p:02x}" for p in parts)


@pytest.mark.parametrize("theme", ["light", "dark"])
def test_slip_dots_show_on_every_day_square(theme: str) -> None:
    """A dot (WCAG non-text, 3:1) is `ink` on the light fills, `on-primary` from 3 up."""
    component = (CLIENT / "app/features/reports/ui/day-map.component.ts").read_text()
    for share in (25, 50, 75):  # the fills this checks are the ones the map draws
        assert f"color-mix(in_srgb,var(--primary)_{share}%,var(--surface))" in component
    assert "level(cell.ridden) >= 3 ? 'border-on-primary' : 'border-ink'" in component
    t = _tokens(theme)
    fills = [t["raised"], *(_mix(t["primary"], t["surface"], s) for s in (0.25, 0.5, 0.75, 1.0))]
    ratios = [_ratio(t["on-primary" if i >= 3 else "ink"], fill) for i, fill in enumerate(fills)]
    assert all(r >= 3 for r in ratios), [round(r, 2) for r in ratios]
