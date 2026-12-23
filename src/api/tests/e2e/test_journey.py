"""Mobile test matrix (PLAN §5): the whole journey on real Chrome, per device, in both themes.

Runs against the built Angular app served by FastAPI (`npm run build` in src/client first).
Skips when Chrome is not installed or the app is not built.
Screenshots go to $CREST_E2E_SHOTS (default: pytest tmp dir).
"""

import os
import re
import socket
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
import requests
import uvicorn

from crest.main import create_app
from crest.settings import Settings
from tests.conftest import ADMIN, FIXTURE

sync_api = pytest.importorskip("playwright.sync_api")

DEVICES = [
    "iPhone SE (3rd gen)",
    "iPhone SE (3rd gen) landscape",
    "iPhone 15 Pro",
    "Pixel 7",
    "iPad Mini",
    "small-320",
    "desktop",
]
CUSTOM: dict[str, dict[str, Any]] = {
    "small-320": {"viewport": {"width": 320, "height": 568}, "is_mobile": True, "has_touch": True},
    "desktop": {"viewport": {"width": 1280, "height": 800}},
    "desktop-1366": {"viewport": {"width": 1366, "height": 768}},
    "desktop-1920": {"viewport": {"width": 1920, "height": 1080}},
    "ipad-landscape": {
        "viewport": {"width": 1024, "height": 768},
        "is_mobile": True,
        "has_touch": True,
    },
}
MIN_TAP = 44  # px; our controls aim for 48, the floor we assert is WCAG 2.5.5's 44

# Interactive elements on screen that are smaller than the floor. Inline text links inside
# a sentence (underlined) are exempt, as WCAG allows.
TAP_CHECK = """(min) => [...document.querySelectorAll('a, button, label.tap, summary')]
  .filter(e => e.offsetParent !== null && !e.closest('dialog:not([open])'))
  .filter(e => !e.classList.contains('underline') && !e.classList.contains('sr-only'))
  .map(e => [e, e.getBoundingClientRect()])
  .filter(([e, r]) => r.width > 0 && (r.height < min || r.width < min))
  .map(([e, r]) => `${e.tagName} "${e.textContent.trim().slice(0, 30)}" `
    + `${r.width.toFixed(0)}x${r.height.toFixed(0)}`)"""

# Wait out router view transitions so checks and screenshots see the new page, not a crossfade.
SETTLE = """() => Promise.all(document.getAnimations()
  .filter(a => (a.effect?.pseudoElement || '').startsWith('::view-transition'))
  .map(a => a.finished.catch(() => null)))"""


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


# The admin session of each running test server, by port. Every browser context carries it
# (see `_Signed`), so these tests start signed in; the sign-in pages have their own tests.
SESSIONS: dict[int, str] = {}


def _admin_session(url: str) -> str:
    """Make the first admin (or sign in if this database has one) and return the cookie."""
    body = {"username": ADMIN[0], "password": ADMIN[1]}
    r = requests.post(f"{url}/api/v1/auth/setup", json={**body, "display_name": "Test admin"})
    if r.status_code == 409:  # the same database was served before (a restart test)
        r = requests.post(f"{url}/api/v1/auth/login", json=body)
    r.raise_for_status()
    return r.cookies["crest_session"] or ""


def _serve(settings: Settings, *, admin: bool = True) -> Iterator[str]:
    port = _free_port()
    server = uvicorn.Server(uvicorn.Config(create_app(settings), port=port, log_level="warning"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.monotonic() + 15
    while not server.started:
        if time.monotonic() > deadline:
            pytest.fail("server did not start")
        time.sleep(0.05)
    url = f"http://127.0.0.1:{port}"
    if admin:
        SESSIONS[port] = _admin_session(url)
    yield url
    SESSIONS.pop(port, None)
    server.should_exit = True
    thread.join(timeout=5)


def _settings(tmp: Path, **extra: Any) -> Settings:
    if not (Settings().spa_dir / "index.html").is_file():
        pytest.skip("web app not built: run `npm run build` in src/client")
    return Settings(
        env="test",
        database_path=tmp / "crest.db",
        config_dir=tmp / "no-config-here",
        config_example_dir=FIXTURE,  # the files the tests run on; the built-ins sit underneath
        backup_dir=tmp / "backups",
        **extra,
    )


@pytest.fixture(scope="module")
def base_url(tmp_path_factory: pytest.TempPathFactory) -> Iterator[str]:
    """The example config (files mode)."""
    yield from _serve(_settings(tmp_path_factory.mktemp("e2e")))


@pytest.fixture(scope="module")
def app_url(tmp_path_factory: pytest.TempPathFactory) -> Iterator[str]:
    """No config files at all: everything is made in the app."""
    yield from _serve(_settings(tmp_path_factory.mktemp("e2e-app"), config_mode="app"))


@pytest.fixture(scope="module")
def browser() -> Iterator[Any]:
    with sync_api.sync_playwright() as p:
        try:
            b = p.chromium.launch(channel="chrome")
        except Exception as exc:
            pytest.skip(f"Chrome unavailable: {exc}")
        devices = {k: v for k, v in p.devices.items() if k in DEVICES}
        b.crest_devices = devices  # type: ignore[attr-defined]
        yield b
        b.close()


@pytest.fixture
def shots(tmp_path: Path) -> Path:
    root = Path(os.environ.get("CREST_E2E_SHOTS", tmp_path))
    root.mkdir(parents=True, exist_ok=True)
    return root


# Seeded so "I can't decide" lands on the same break every run (the suite must be repeatable).
SEED_RANDOM = """(() => { let s = 12345;
  Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; })();"""


def _context(browser: Any, device: str, theme: str) -> Any:
    opts = dict(CUSTOM.get(device) or browser.crest_devices[device])
    opts.pop("default_browser_type", None)
    ctx = browser.new_context(**opts, color_scheme=theme)
    ctx.add_init_script(SEED_RANDOM)
    return _Signed(ctx)


def _port(url: str) -> int:
    return int(url.split("//", 1)[1].split("/", 1)[0].rsplit(":", 1)[-1])


def _cookie_for(url: str, headers: dict[str, str] | None = None) -> dict[str, str]:
    token = SESSIONS.get(_port(url))
    return {**(headers or {}), **({"cookie": f"crest_session={token}"} if token else {})}


class _Requests:
    """`ctx.request` (the API client) does not go through `route`, so it adds the cookie itself."""

    def __init__(self, inner: Any):
        self._inner = inner

    def __getattr__(self, name: str) -> Any:
        method = getattr(self._inner, name)
        if name not in {"get", "post", "put", "patch", "delete", "fetch", "head"}:
            return method

        def call(url: str, **kw: Any) -> Any:
            return method(url, **{**kw, "headers": _cookie_for(url, kw.get("headers"))})

        return call


class _Signed:
    """A browser context that is signed in as the test server's admin, whichever server it visits.

    Servers share a cookie jar (cookies ignore ports), so the session for a server is put in just
    before the context first reaches it, and a context normally only visits one server.
    """

    def __init__(self, ctx: Any):
        self._ctx = ctx
        self.request = _Requests(ctx.request)

    def new_page(self) -> Any:
        page = self._ctx.new_page()
        goto = page.goto

        def go(url: str, **kw: Any) -> Any:
            self.sign_in(url)
            return goto(url, **kw)

        page.goto = go
        return page

    def sign_in(self, url: str) -> None:
        token = SESSIONS.get(_port(url))
        if token:
            host = url.split("//", 1)[1].split("/", 1)[0].rsplit(":", 1)[0]
            self._ctx.add_cookies(
                [{"name": "crest_session", "value": token, "domain": host, "path": "/"}]
            )

    def __getattr__(self, name: str) -> Any:
        return getattr(self._ctx, name)


def _check(page: Any, shots: Path, tag: str, step: str) -> None:
    page.wait_for_load_state("networkidle")
    page.evaluate(SETTLE)
    page.wait_for_timeout(350)  # the view transition starts after the route swap; let it finish
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 0, f"{tag} {step}: horizontal scroll of {overflow}px"
    small = page.evaluate(TAP_CHECK, MIN_TAP)
    assert not small, f"{tag} {step}: tap targets under {MIN_TAP}px: {small}"
    # Viewport shots, top and scrolled to the end (full-page shots misplace the sticky bar).
    page.evaluate("window.scrollTo(0, 0)")
    page.screenshot(path=shots / f"{tag}-{step}.png")
    if page.evaluate("document.documentElement.scrollHeight > window.innerHeight + 1"):
        page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
        page.screenshot(path=shots / f"{tag}-{step}-end.png")
        page.evaluate("window.scrollTo(0, 0)")


START_LABELS = ("Start", "Begin", "Open my messages", "Head out")
DONE_LABELS = ("Done", "I'm back", "I sent the text")
MAIN_BUTTON = re.compile(
    rf"^({'|'.join(re.escape(x) for x in (*START_LABELS, 'Next', *DONE_LABELS))})$"
)


def _main_button(page: Any) -> Any:
    """The big button at the bottom of a break page: Start, Next or Done, by the break's state."""
    return page.get_by_role("button", name=MAIN_BUTTON).first


def _finish_break(page: Any) -> None:
    """Start whichever kind of break this is, go through it, and press Done."""
    for _ in range(12):
        button = _main_button(page)
        sync_api.expect(button).to_be_visible()
        label = button.inner_text().strip()
        button.click()
        if label in DONE_LABELS:
            break
        if label in START_LABELS:  # the break runs: the extend chips appear
            sync_api.expect(page.get_by_role("button", name="Add 1 minute")).to_be_visible()
    sync_api.expect(page.get_by_role("heading", name="How's the wave now?")).to_be_visible()


@pytest.mark.e2e
@pytest.mark.parametrize("theme", ["light", "dark"])
@pytest.mark.parametrize("device", DEVICES)
def test_journey(browser: Any, base_url: str, shots: Path, device: str, theme: str) -> None:
    tag = f"{device.replace(' ', '_').replace('(', '').replace(')', '')}-{theme}"
    ctx = _context(browser, device, theme)
    page = ctx.new_page()
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    expect = sync_api.expect

    page.goto(base_url + "/")
    expect(page.get_by_role("button", name="I'm OK right now")).to_be_visible()
    _check(page, shots, tag, "1-home")

    page.get_by_role("button", name="Riding a wave").click()
    expect(page.get_by_role("heading", name="What's stirring it up?")).to_be_visible()
    _check(page, shots, tag, "2-swells")
    page.get_by_role("button", name="Bored and restless").click()

    expect(page.get_by_role("heading", name="How strong is it right now?")).to_be_visible()
    page.locator("label.tap", has_text="7").first.click()
    _check(page, shots, tag, "3-rate")
    page.get_by_role("button", name="Continue").click()

    expect(page.get_by_role("heading", name="Bored and restless")).to_be_visible()
    _check(page, shots, tag, "4-swell")
    page.get_by_role("button", name="I can't decide").click()
    page.wait_for_url("**/b/**", timeout=10_000)

    expect(_main_button(page)).to_be_visible()
    _check(page, shots, tag, "5-break")
    page.get_by_role("button", name="Remember why").click()
    sheet = page.locator("dialog[open]")
    expect(sheet).to_be_visible()
    _check(page, shots, tag, "5b-sheet")
    page.keyboard.press("Escape")
    expect(sheet).to_be_hidden()
    _finish_break(page)

    expect(page.get_by_role("heading", name="How's the wave now?")).to_be_visible()
    page.locator("label.tap", has_text="3").first.click()
    _check(page, shots, tag, "6-close")
    page.get_by_role("button", name="I rode it out").click()

    expect(page.get_by_role("heading", name="You rode it out.")).to_be_visible()
    expect(page.get_by_text("from 7 to 3")).to_be_visible()
    _check(page, shots, tag, "7-ridden")

    page.get_by_role("link", name="Back home").click()
    page.get_by_role("link", name="I slipped").click()
    expect(page.get_by_role("heading", name="Thank you for being honest.")).to_be_visible()
    page.get_by_text("Late and can't switch off").click()
    _check(page, shots, tag, "8-slip")
    page.get_by_role("button", name="Log it and move on").click()
    expect(page.get_by_role("heading", name="Logged.")).to_be_visible()
    _check(page, shots, tag, "9-slip-logged")

    assert not errors, errors
    ctx.close()


@pytest.mark.e2e
def test_check_in_and_the_theme_toggle(browser: Any, base_url: str, shots: Path) -> None:
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    page.goto(base_url + "/")
    page.get_by_role("button", name="Dark theme").click()
    assert page.evaluate("document.documentElement.dataset.theme") == "dark"
    page.reload()
    assert page.evaluate("document.documentElement.dataset.theme") == "dark"  # remembered
    page.get_by_role("button", name="I'm OK right now").click()
    sync_api.expect(page.get_by_role("heading", name="Nice. Logged.")).to_be_visible()
    _check(page, shots, "pixel-dark", "checked-in")
    ctx.close()


@pytest.mark.e2e
def test_deep_links_and_unknown_pages(browser: Any, base_url: str, shots: Path) -> None:
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    page.goto(base_url + "/s/00000000-0000-0000-0000-000000000000/w")  # no such wave: home
    sync_api.expect(page.get_by_role("button", name="I'm OK right now")).to_be_visible()
    page.goto(base_url + "/no/such/page")
    sync_api.expect(page.get_by_role("heading", name="We couldn't find that page.")).to_be_visible()
    page.goto(base_url + "/slip/logged")  # reachable directly, and reloadable
    page.reload()
    sync_api.expect(page.get_by_role("heading", name="Logged.")).to_be_visible()
    ctx.close()


@pytest.mark.e2e
def test_intensity_off_swell_skips_the_rating(browser: Any, base_url: str, shots: Path) -> None:
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    page.goto(base_url + "/")
    page.get_by_role("button", name="Riding a wave").click()
    page.get_by_role("button", name="Something caught you off guard").click()
    sync_api.expect(
        page.get_by_role("heading", name="Something caught you off guard")
    ).to_be_visible()
    page.get_by_role("link", name="Splash cold water").click()
    _finish_break(page)
    sync_api.expect(page.get_by_text("Rate it again")).to_have_count(0)
    page.get_by_role("button", name="I rode it out").click()
    sync_api.expect(page.get_by_role("heading", name="You rode it out.")).to_be_visible()
    ctx.close()


@pytest.mark.e2e
def test_principles_log_only_when_the_sheet_opens(browser: Any, base_url: str, shots: Path) -> None:
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    posted: list[str] = []
    page.on("request", lambda r: posted.append(r.url) if r.url.endswith("/events") else None)
    page.goto(base_url + "/")
    page.get_by_role("button", name="Riding a wave").click()
    page.get_by_role("button", name="Stressed or on edge").click()
    page.get_by_role("button", name="Skip rating").click()
    page.wait_for_load_state("networkidle")
    assert posted == [], "nothing is logged before the user acts"
    with page.expect_response(lambda r: r.url.endswith("/events")) as first:
        page.get_by_role("button", name="Remember why").click()
    assert first.value.ok, first.value.status  # principle_viewed reached the API
    dialog = page.locator("dialog[open]")
    seen = dialog.locator("p.font-serif").first.inner_text()
    with page.expect_response(lambda r: r.url.endswith("/events")):
        dialog.get_by_role("button", name="Next").click()
    assert dialog.locator("p.font-serif").first.inner_text() != seen
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Remember why").click()  # reopening must not log again
    page.wait_for_timeout(300)
    assert len(posted) == 2, posted
    ctx.close()


@pytest.mark.e2e
def test_every_break_page_fits_a_small_phone(browser: Any, base_url: str, shots: Path) -> None:
    ctx = _context(browser, "small-320", "dark")
    page = ctx.new_page()
    api = f"{base_url}/api/v1"
    for swell in ("bored", "late-night", "stressed", "caught-off-guard"):
        sid = ctx.request.post(f"{api}/sessions", data={"entry": "craving"}).json()["id"]
        ctx.request.patch(f"{api}/sessions/{sid}", data={"swell_id": swell})
        breaks = ctx.request.get(f"{api}/swells/{swell}").json()["breaks"]
        assert breaks, swell
        for b in breaks:
            page.goto(f"{base_url}/s/{sid}/b/{b['id']}")
            sync_api.expect(_main_button(page)).to_be_visible()
            _check(page, shots, f"sweep-{swell}", b["id"])
        ctx.request.patch(f"{api}/sessions/{sid}", data={"outcome": "rode_it_out"})
    ctx.close()


@pytest.mark.e2e
def test_every_break_ends_on_a_visible_re_rating(browser: Any, base_url: str, shots: Path) -> None:
    """After any break of a swell that rates, "How's the wave now?" shows the 1-10 chips.

    Regression: the second rating was missing after some breaks. Each break is finished through
    the real buttons, and the next one is reached through "I'm still riding", as a person would.
    """
    ctx = _context(browser, "Pixel 7", "dark")
    page = ctx.new_page()
    api = f"{base_url}/api/v1"
    for swell in ("bored", "late-night", "stressed", "caught-off-guard"):
        rates = ctx.request.get(f"{api}/swells/{swell}").json()["swell"]["intensity"]
        sid = ctx.request.post(f"{api}/sessions", data={"entry": "craving"}).json()["id"]
        ctx.request.patch(f"{api}/sessions/{sid}", data={"swell_id": swell})
        for b in ctx.request.get(f"{api}/swells/{swell}").json()["breaks"]:
            page.goto(f"{base_url}/s/{sid}/b/{b['id']}")
            print("DBG", swell, b["id"], b["type"], flush=True)
            _finish_break(page)
            chips = page.get_by_role("radio", name="7", exact=True)
            where = f"{swell} / {b['id']}"
            if rates:
                sync_api.expect(page.get_by_text("Rate it again (optional)")).to_be_visible()
                sync_api.expect(chips).to_have_count(1)
                assert page.locator("label.tap", has_text="7").first.is_visible(), where
            else:
                sync_api.expect(chips).to_have_count(0)
            page.get_by_role("button", name="I'm still riding").click()
            page.wait_for_url(f"**/s/{sid}/w")
        ctx.request.patch(f"{api}/sessions/{sid}", data={"outcome": "rode_it_out"})
    ctx.close()


@pytest.mark.e2e
def test_back_then_resubmit_is_not_a_dead_end(browser: Any, base_url: str, shots: Path) -> None:
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    page.goto(base_url + "/")
    page.get_by_role("button", name="Riding a wave").click()
    page.get_by_role("button", name="Stressed or on edge").click()
    page.get_by_role("button", name="Skip rating").click()
    page.get_by_role("link", name="Take a short walk").click()
    _finish_break(page)
    page.get_by_role("button", name="I rode it out").click()
    sync_api.expect(page.get_by_role("heading", name="You rode it out.")).to_be_visible()
    page.go_back()  # the close page: its wave is over, so the app sends you home
    sync_api.expect(page.get_by_role("button", name="Riding a wave")).to_be_visible()
    sync_api.expect(page.get_by_text("That step already happened")).to_have_count(0)
    ctx.close()


@pytest.mark.e2e
def test_double_tap_on_close_lands_on_ridden(browser: Any, base_url: str, shots: Path) -> None:
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    api = f"{base_url}/api/v1"
    sid = ctx.request.post(f"{api}/sessions", data={"entry": "craving"}).json()["id"]
    ctx.request.patch(f"{api}/sessions/{sid}", data={"swell_id": "bored"})
    page.goto(f"{base_url}/s/{sid}/close")
    button = page.get_by_role("button", name="I rode it out")
    expect = sync_api.expect
    expect(button).to_be_visible()
    # The wave is closed behind the page's back (another tab, a double tap): no dead end.
    ctx.request.patch(f"{api}/sessions/{sid}", data={"outcome": "rode_it_out"})
    button.click()
    expect(page.get_by_role("heading", name="You rode it out.")).to_be_visible()
    ctx.close()


def _seed(ctx: Any, base_url: str) -> None:
    """A few finished waves, a slip and a check-in, made through the API."""
    api = f"{base_url}/api/v1"
    for swell, start, end in [("bored", 7, 3), ("bored", 6, 2)]:
        sid = ctx.request.post(f"{api}/sessions", data={"entry": "craving"}).json()["id"]
        ctx.request.patch(
            f"{api}/sessions/{sid}", data={"swell_id": swell, "intensity_start": start}
        )
        done = {"outcome": "rode_it_out", "intensity_end": end}
        assert ctx.request.patch(f"{api}/sessions/{sid}", data=done).ok
    assert ctx.request.post(f"{api}/slips", data={"swell_id": "stressed"}).ok
    ctx.request.post(f"{api}/sessions", data={"entry": "ok_checkin"})


@pytest.mark.e2e
@pytest.mark.parametrize("theme", ["light", "dark"])
@pytest.mark.parametrize("device", DEVICES)
def test_reports(browser: Any, base_url: str, shots: Path, device: str, theme: str) -> None:
    tag = f"reports-{device.replace(' ', '_').replace('(', '').replace(')', '')}-{theme}"
    ctx = _context(browser, device, theme)
    _seed(ctx, base_url)
    page = ctx.new_page()
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    expect = sync_api.expect

    page.goto(base_url + "/reports")
    expect(page.get_by_role("heading", name="Your waves")).to_be_visible()
    expect(page.get_by_role("heading", name="Over time")).to_be_visible()
    assert page.url.endswith("/reports/overview")
    _check(page, shots, tag, "1-overview")

    # The chart has a table twin.
    page.get_by_role("button", name="View as table").first.click()
    expect(page.get_by_role("table").first).to_be_visible()
    _check(page, shots, tag, "1b-table")

    # The range sticks to the URL and survives a tab change.
    page.get_by_role("button", name="30 days").click()
    page.wait_for_url("**range=30d")
    page.get_by_role("link", name="Patterns").click()
    expect(page.get_by_role("heading", name="Day by day")).to_be_visible()
    assert "range=30d" in page.url
    _check(page, shots, tag, "2-patterns")
    page.locator("crest-heat-grid button").filter(has_text=re.compile(r"\d")).first.click()
    expect(page.locator("crest-heat-grid p[aria-live]").first).not_to_contain_text("Tap a square")

    page.get_by_role("link", name="The crest").click()
    expect(page.get_by_text("average drop")).to_be_visible()
    _check(page, shots, tag, "3-crest")

    page.get_by_role("link", name="What helps").click()
    expect(page.get_by_role("heading", name="What stirs it up")).to_be_visible()
    _check(page, shots, tag, "4-helps")

    page.get_by_role("link", name="History").click()
    expect(page.get_by_role("list").last.get_by_role("listitem").first).to_be_visible()
    page.get_by_role("button", name="Check-ins").click()
    expect(page.get_by_text("Check-in").first).to_be_visible()
    _check(page, shots, tag, "5-history")

    assert not errors, errors
    ctx.close()


@pytest.mark.e2e
def test_reports_from_the_nav_and_a_bad_range(browser: Any, base_url: str, shots: Path) -> None:
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    page.goto(base_url + "/reports/helps?range=garbage")  # unknown range: the default, no error
    sync_api.expect(page.get_by_role("button", name="90 days")).to_have_attribute(
        "aria-pressed", "true"
    )
    page.get_by_role("link", name="Home").last.click()
    sync_api.expect(page.get_by_role("button", name="I'm OK right now")).to_be_visible()
    ctx.close()


RAIL = 72  # px, the collapsed rail


def _box(page: Any, selector: str) -> dict[str, float]:
    return page.locator(selector).first.bounding_box()


@pytest.mark.e2e
@pytest.mark.parametrize("theme", ["light", "dark"])
@pytest.mark.parametrize("device", ["desktop-1366", "desktop-1920"])
def test_desktop_rail(browser: Any, base_url: str, shots: Path, device: str, theme: str) -> None:
    tag = f"rail-{device}-{theme}"
    ctx = _context(browser, device, theme)
    page = ctx.new_page()
    page.goto(base_url + "/")
    expect = sync_api.expect
    expect(page.get_by_role("button", name="I'm OK right now")).to_be_visible()
    expect(page.locator("crest-header")).to_be_hidden()  # the rail carries brand and theme
    _check(page, shots, tag, "1-collapsed")

    rail = _box(page, "crest-sidebar nav")
    assert rail["x"] == 0 and abs(rail["width"] - RAIL) <= 1, rail
    h1 = _box(page, "main h1")

    # Hovering widens the rail over the page; nothing moves.
    page.mouse.move(20, 300)
    page.wait_for_timeout(600)
    assert _box(page, "crest-sidebar nav")["width"] >= 200
    assert _box(page, "main h1")["x"] == h1["x"], "the page must not shift when the rail opens"
    page.screenshot(path=shots / f"{tag}-2-expanded.png")
    page.mouse.move(900, 300)
    page.wait_for_timeout(600)
    assert abs(_box(page, "crest-sidebar nav")["width"] - RAIL) <= 1

    # Keyboard focus opens it too.
    page.keyboard.press("Tab")  # skip link
    page.keyboard.press("Tab")  # first rail link
    page.wait_for_timeout(400)
    assert _box(page, "crest-sidebar nav")["width"] >= 200
    page.evaluate("document.activeElement.blur()")  # leave the rail
    page.mouse.move(900, 300)
    page.wait_for_timeout(400)

    # One centre axis: content and footer share the middle of the area right of the rail.
    vw = page.evaluate("window.innerWidth")
    axis = RAIL + (vw - RAIL) / 2
    for selector in ("main h1", "crest-safety-footer"):
        b = _box(page, selector)
        assert abs(b["x"] + b["width"] / 2 - axis) <= 2, (selector, b, axis)
    ctx.close()


@pytest.mark.e2e
def test_ipad_landscape_keeps_the_icon_rail(browser: Any, base_url: str, shots: Path) -> None:
    ctx = _context(browser, "ipad-landscape", "light")
    page = ctx.new_page()
    page.goto(base_url + "/")
    sync_api.expect(page.get_by_role("button", name="I'm OK right now")).to_be_visible()
    _check(page, shots, "ipad-landscape", "home")
    assert abs(_box(page, "crest-sidebar nav")["width"] - RAIL) <= 1
    page.get_by_role("link", name="Reports").click()  # icon taps still navigate
    sync_api.expect(page.get_by_role("heading", name="Your waves")).to_be_visible()
    ctx.close()


@pytest.mark.e2e
def test_open_wave_home_has_one_slip_link_and_a_sane_heading_order(
    browser: Any, base_url: str, shots: Path
) -> None:
    ctx = _context(browser, "desktop-1366", "light")
    ctx.request.post(f"{base_url}/api/v1/sessions", data={"entry": "craving"})
    page = ctx.new_page()
    page.goto(base_url + "/")
    sync_api.expect(page.get_by_role("heading", name="How did it go?", exact=False)).to_be_visible()
    assert page.get_by_role("link", name="I slipped").count() == 1
    order = page.evaluate("[...document.querySelectorAll('main h1, main h2')].map(e => e.tagName)")
    assert order[:2] == ["H1", "H2"], order
    # Tidy: a check-in abandons the open wave, so other tests start clean.
    ctx.request.post(f"{base_url}/api/v1/sessions", data={"entry": "ok_checkin"})
    ctx.close()


# ---- Shape (the editor) ----------------------------------------------------------------------


def _fill(page: Any, label: str, value: str) -> None:
    page.get_by_label(label, exact=True).fill(value)


def _add_break(page: Any, name: str, *, confirm: bool = False) -> None:
    page.get_by_role("link", name="Add a break").click()
    sync_api.expect(page.get_by_role("heading", name="New break")).to_be_visible()
    _fill(page, "Name", name)
    page.get_by_role("button", name="Save").click()
    if confirm:
        page.get_by_role("button", name="Save it").click()
    sync_api.expect(page.get_by_role("status")).to_contain_text(f"Saved {name}")


@pytest.mark.e2e
@pytest.mark.parametrize("theme", ["light", "dark"])
@pytest.mark.parametrize("device", DEVICES)
def test_shape_pages_fit_every_device(
    browser: Any, base_url: str, shots: Path, device: str, theme: str
) -> None:
    tag = f"shape-{device.replace(' ', '_').replace('(', '').replace(')', '')}-{theme}"
    ctx = _context(browser, device, theme)
    page = ctx.new_page()
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    expect = sync_api.expect

    page.goto(base_url + "/settings/shape")
    expect(page.get_by_role("heading", name="Shape", exact=True)).to_be_visible()
    expect(page.get_by_text("set up from config files")).to_be_visible()
    expect(page.get_by_text("From your config files").first).to_be_visible()
    _check(page, shots, tag, "1-overview")

    page.get_by_role("link", name="Add a swell").click()
    expect(page.get_by_role("heading", name="New swell")).to_be_visible()
    _check(page, shots, tag, "2-new-swell")

    # A file item opens read-only: locked, no Save, fields disabled.
    page.goto(base_url + "/settings/shape/swell/bored")
    expect(page.get_by_text("comes from your config files").first).to_be_visible()
    expect(page.get_by_role("button", name="Save")).to_have_count(0)
    expect(page.get_by_label("Name", exact=True)).to_be_disabled()
    _check(page, shots, tag, "3-locked")
    assert not errors, errors
    ctx.close()


@pytest.mark.e2e
def test_make_a_swell_and_ride_it(browser: Any, base_url: str, shots: Path) -> None:
    ctx = _context(browser, "desktop-1366", "light")
    page = ctx.new_page()
    expect = sync_api.expect
    page.goto(base_url + "/settings/shape")

    # The first save of a visit asks once; the id follows the name.
    page.get_by_role("link", name="Add a break").click()
    _fill(page, "Name", "Stretch it out")
    expect(page.get_by_label("Id", exact=True)).to_have_value("stretch-it-out")
    page.get_by_text("Show the YAML").click()
    expect(page.locator("pre")).to_contain_text("id: stretch-it-out")
    page.get_by_role("button", name="Save").click()
    expect(page.get_by_role("heading", name="Save to this app?")).to_be_visible()
    _check(page, shots, "shape-flow", "1-confirm")
    page.get_by_role("button", name="Save it").click()
    expect(page.get_by_role("status")).to_contain_text("Saved Stretch it out")

    # No second question. Build a swell from the new break and one from the files.
    page.get_by_role("link", name="Add a swell").click()
    _fill(page, "Name", "Restless legs")
    picker = page.get_by_label("Add a break…")
    picker.select_option(label="Stretch it out")
    page.get_by_role("button", name="Add", exact=True).click()
    picker.select_option(label="Take a short walk")
    page.get_by_role("button", name="Add", exact=True).click()
    page.get_by_role("button", name="Save").click()
    expect(page.get_by_role("status")).to_contain_text("Saved Restless legs")
    expect(page.get_by_role("link", name="Restless legs")).to_be_visible()
    _check(page, shots, "shape-flow", "2-overview")

    # It is live: the normal flow offers it.
    page.goto(base_url + "/")
    page.get_by_role("button", name="Riding a wave").click()
    expect(page.get_by_role("button", name="Restless legs")).to_be_visible()
    page.get_by_role("button", name="Restless legs").click()
    expect(page.get_by_role("heading", name="How strong is it right now?")).to_be_visible()
    api = f"{base_url}/api/v1"
    ctx.request.post(f"{api}/sessions", data={"entry": "ok_checkin"})  # abandons the open wave

    # It can't be deleted while a swell uses it; deleting the swell frees it.
    page.goto(base_url + "/settings/shape/break/stretch-it-out")
    page.get_by_role("button", name="Delete").click()
    page.get_by_role("dialog").get_by_role("button", name="Delete").click()
    expect(page.get_by_role("heading", name="Still in use")).to_be_visible()
    expect(page.get_by_role("dialog")).to_contain_text("swell:restless-legs")
    page.get_by_role("button", name="OK").click()
    page.goto(base_url + "/settings/shape/swell/restless-legs")
    page.get_by_role("button", name="Delete").click()
    page.get_by_role("dialog").get_by_role("button", name="Delete").click()
    expect(page.get_by_role("link", name="Restless legs")).to_have_count(0)
    page.goto(base_url + "/settings/shape/break/stretch-it-out")
    page.get_by_role("button", name="Delete").click()
    page.get_by_role("dialog").get_by_role("button", name="Delete").click()
    expect(page.get_by_role("link", name="Stretch it out")).to_have_count(0)
    ctx.close()


@pytest.mark.e2e
def test_bring_it_ashore(browser: Any, base_url: str, shots: Path) -> None:
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    expect = sync_api.expect
    page.goto(base_url + "/settings/shape")
    page.get_by_role("button", name="Bring it ashore").click()
    dialog = page.get_by_role("dialog")
    expect(dialog.get_by_text("Unzip crest-config.zip")).to_be_visible()
    expect(dialog.get_by_text("crest validate").first).to_be_visible()  # a command to copy
    link = dialog.get_by_role("link", name="Download crest-config.zip")
    expect(link).to_be_visible()
    _check(page, shots, "shape-download", "1-sheet")

    res = ctx.request.get(base_url + link.get_attribute("href").removeprefix(base_url))
    assert res.headers["content-type"] == "application/zip"
    ctx.close()


@pytest.mark.e2e
def test_shape_in_app_mode_builds_everything(browser: Any, app_url: str, shots: Path) -> None:
    ctx = _context(browser, "desktop-1366", "dark")
    page = ctx.new_page()
    expect = sync_api.expect
    page.goto(app_url + "/shape")
    expect(page.get_by_text("There are no config files")).to_be_visible()
    expect(page.get_by_text("From your config files")).to_have_count(0)
    # What ships with crest is there from the start, marked and locked.
    expect(page.get_by_text("Built into crest").first).to_be_visible()
    _check(page, shots, "shape-app", "1-empty")

    _add_break(page, "Hum a tune")  # no confirmation question in app mode
    page.get_by_role("link", name="Add a swell").click()
    _fill(page, "Name", "Winding down")
    page.get_by_label("Add a break…").select_option(label="Hum a tune")
    page.get_by_role("button", name="Add", exact=True).click()
    page.get_by_role("button", name="Save").click()
    expect(page.get_by_role("status")).to_contain_text("Saved Winding down")

    # A built-in opens read-only, with a way to change it.
    page.goto(app_url + "/settings/shape/swell/lonely")
    expect(page.get_by_text("Built into crest. To change it")).to_be_visible()
    expect(page.get_by_role("button", name="Save")).to_have_count(0)

    page.goto(app_url + "/shape")
    # The settings are editable here, and the greeting uses them.
    page.get_by_role("link", name="Name, greetings and check-ins").click()
    _fill(page, "Your name", "Sam")
    page.get_by_role("button", name="Save").click()
    expect(page.get_by_role("status")).to_contain_text("Saved settings")

    page.goto(app_url + "/")
    page.get_by_role("button", name="Riding a wave").click()
    expect(page.get_by_role("button", name="Winding down")).to_be_visible()
    expect(page.get_by_role("button", name="Riding a high")).to_be_visible()  # built in
    _check(page, shots, "shape-app", "2-flow")
    ctx.close()


@pytest.mark.e2e
@pytest.mark.parametrize("device", ["desktop-1366", "small-320", "iPad Mini"])
def test_shape_map(browser: Any, base_url: str, shots: Path, device: str) -> None:
    ctx = _context(browser, device, "light")
    page = ctx.new_page()
    expect = sync_api.expect
    page.goto(base_url + "/settings/shape")
    page.get_by_role("link", name="See the map").click()
    expect(page.get_by_role("heading", name="Map")).to_be_visible()
    tag = f"shape-map-{device}"
    if device == "small-320":  # phones: the same links as stacked groups, no drawing
        expect(page.locator("svg path[stroke]")).to_have_count(0)
        expect(page.get_by_role("link", name="Bored and restless").first).to_be_visible()
        _check(page, shots, tag, "1-stacked")
    else:
        page.wait_for_timeout(400)
        paths = page.locator("svg path[stroke]")
        assert paths.count() >= 8  # every swell -> break and break -> principle link
        page.get_by_role("link", name="Bored and restless").first.hover()
        assert page.locator("svg path[stroke='var(--primary)']").count() >= 1
        _check(page, shots, tag, "1-map")
        page.get_by_role("link", name="Bored and restless").first.click()
        expect(page.get_by_text("comes from your config files").first).to_be_visible()
    ctx.close()


@pytest.mark.e2e
def test_a_timed_break_counts_down_and_asks_how_it_went(
    browser: Any, base_url: str, shots: Path
) -> None:
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    expect = sync_api.expect
    api = f"{base_url}/api/v1"
    sid = ctx.request.post(f"{api}/sessions", data={"entry": "craving"}).json()["id"]
    ctx.request.patch(f"{api}/sessions/{sid}", data={"swell_id": "bored"})

    page.goto(f"{base_url}/s/{sid}/b/short-walk")
    expect(page.get_by_text("About 3 minutes")).to_be_visible()
    _check(page, shots, "timed-break", "1-before")
    page.get_by_role("button", name="Head out").click()
    expect(page.get_by_text("Time left")).to_be_visible()
    expect(page.get_by_text(re.compile(r"^[0-3]:\d\d$"))).to_be_visible()
    _check(page, shots, "timed-break", "2-counting")

    page.reload()  # the countdown is picked up again, not restarted
    expect(page.get_by_text("Time left")).to_be_visible()

    page.get_by_role("button", name="I'm back").click()
    expect(page.get_by_role("heading", name="How's the wave now?")).to_be_visible()
    ctx.close()


@pytest.mark.e2e
def test_a_wave_left_open_asks_how_it_went_wherever_you_are(
    browser: Any, base_url: str, shots: Path
) -> None:
    ctx = _context(browser, "desktop-1366", "light")
    page = ctx.new_page()
    expect = sync_api.expect
    api = f"{base_url}/api/v1"
    sid = ctx.request.post(f"{api}/sessions", data={"entry": "craving"}).json()["id"]
    ctx.request.patch(f"{api}/sessions/{sid}", data={"swell_id": "bored"})

    page.clock.install()  # time is ours: the check-back is due in 20 minutes
    page.goto(f"{base_url}/reports")
    asked: list[str] = []
    page.on("response", lambda r: asked.append(r.url) if r.url.endswith("/pending") else None)
    for _ in range(40):  # the prompt mounts itself shortly after the first paint
        if asked:
            break
        page.clock.run_for(500)
        page.wait_for_timeout(100)
    assert asked, "the check-back prompt never loaded"
    expect(page.get_by_role("region", name="How's the water?")).to_have_count(0)

    page.clock.fast_forward(21 * 60 * 1000)
    card = page.get_by_role("region", name="How's the water?")
    expect(card).to_be_visible()
    _check(page, shots, "check-back", "1-card")

    card.get_by_role("button", name="I rode it out").click()
    expect(page.get_by_role("heading", name="You rode it out.")).to_be_visible()
    ctx.close()


def _new_wave_on_bored(ctx: Any, page: Any, base_url: str) -> str:
    """A fresh wave made through the API (it abandons any wave an earlier test left open)."""
    sid = ctx.request.post(f"{base_url}/api/v1/sessions", data={"entry": "craving"}).json()["id"]
    page.goto(f"{base_url}/s/{sid}")
    page.get_by_role("button", name="Bored and restless").click()
    page.get_by_role("button", name="Skip rating").click()
    return str(sid)


@pytest.mark.e2e
def test_the_break_flow_locks_extends_and_carries_on(
    browser: Any, base_url: str, shots: Path
) -> None:
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    expect = sync_api.expect
    _new_wave_on_bored(ctx, page, base_url)
    page.get_by_role("link", name="Take a short walk").click()
    expect(page.get_by_role("link", name="Try another")).to_be_visible()
    page.get_by_role("button", name="Head out").click()

    # Started: locked in, with a countdown and more time on offer.
    expect(page.get_by_text("Time left")).to_be_visible()
    expect(page.get_by_role("link", name="Try another")).to_have_count(0)
    _check(page, shots, "flow", "running")
    wave_url = page.url.split("/b/")[0]
    page.goto(wave_url + "/w")  # any other step of this wave sends you back to the break
    page.wait_for_url("**/b/short-walk")

    with page.expect_response(lambda r: r.url.endswith("/breaks/active/extend")) as ext:
        page.get_by_role("button", name="Add 1 minute").click()
    assert ext.value.ok and ext.value.json()["extended_minutes"] == 1

    page.get_by_role("button", name="I'm back").click()
    expect(page.get_by_role("heading", name="How's the wave now?")).to_be_visible()
    page.locator("label.tap", has_text="4").first.click()
    _check(page, shots, "flow", "close-three-endings")
    expect(page.get_by_role("button", name="I rode it out")).to_be_visible()
    expect(page.get_by_role("button", name="I slipped")).to_be_visible()
    page.get_by_role("button", name="I'm still riding").click()

    # Same wave, same swell: straight back to its breaks, with the one just tried marked.
    expect(page.get_by_text("Still riding. Pick one more thing to try:")).to_be_visible()
    assert page.url.split("/s/")[1].split("/")[0] == wave_url.split("/s/")[1]
    walk = page.get_by_role("link", name="Take a short walk")
    expect(walk).to_contain_text("Tried this wave")
    _check(page, shots, "flow", "still-riding-breaks")

    # A second break on the same wave, then the wave ends.
    walk.click()
    page.get_by_role("button", name="Head out").click()
    expect(page.get_by_text("Time left")).to_be_visible()
    page.get_by_role("button", name="I'm back").click()
    expect(page.get_by_role("heading", name="How's the wave now?")).to_be_visible()
    page.locator("label.tap", has_text="2").first.click()
    page.get_by_role("button", name="I rode it out").click()
    page.wait_for_url("**/ridden")

    sid = wave_url.split("/s/")[1]
    done = ctx.request.get(f"{base_url}/api/v1/sessions/{sid}").json()
    assert done["outcome"] == "rode_it_out" and done["intensity_end"] == 2
    runs = done["break_runs"]
    assert [r["position"] for r in runs] == [1, 2]
    assert [r["intensity_after"] for r in runs] == [4, 2]
    assert {r["swell_id"] for r in runs} == {done["swell_id"]}
    ctx.close()


@pytest.mark.e2e
def test_when_the_timer_runs_out_the_page_says_so_and_done_stays(
    browser: Any, base_url: str, shots: Path
) -> None:
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    page.clock.install()  # a fake browser clock we can wind forward
    expect = sync_api.expect
    _new_wave_on_bored(ctx, page, base_url)
    page.get_by_role("link", name="Take a short walk").click()
    page.get_by_role("button", name="Head out").click()
    expect(page.get_by_text("Time left")).to_be_visible()

    with page.expect_response(lambda r: r.url.endswith("/seen")) as seen:
        page.clock.fast_forward("05:00")  # past the 3 minutes
        expect(page.get_by_text("Time's up")).to_be_visible()
    assert seen.value.ok
    expect(page.get_by_role("button", name="Add 3 minutes")).to_be_visible()
    _check(page, shots, "flow", "times-up")
    page.get_by_role("button", name="I'm back").click()
    expect(page.get_by_role("heading", name="How's the wave now?")).to_be_visible()
    ctx.close()


@pytest.mark.e2e
@pytest.mark.parametrize("device", ["Pixel 7", "small-320"])
def test_the_flow_header_is_a_way_home_from_every_step(
    browser: Any, base_url: str, shots: Path, device: str
) -> None:
    ctx = _context(browser, device, "light")
    page = ctx.new_page()
    expect = sync_api.expect
    home = page.get_by_role("link", name="crest, home")
    sid = _new_wave_on_bored(ctx, page, base_url)

    # On the swell page: the brand is there, nothing overflows, and it goes home to the open wave.
    expect(page.get_by_text("Pick one thing to try:")).to_be_visible()
    expect(home).to_be_visible()
    _check(page, shots, f"header-{device}", "1-swell")
    home.click()
    expect(page.get_by_text("You're riding a wave.")).to_be_visible()
    expect(page.get_by_role("link", name="Still riding it")).to_be_visible()

    # On a running break: still there, and the wave is still open when you come back.
    page.goto(f"{base_url}/s/{sid}/w")
    page.get_by_role("link", name="Take a short walk").click()
    page.get_by_role("button", name="Head out").click()
    expect(page.get_by_text("Time left")).to_be_visible()
    expect(home).to_be_visible()
    _check(page, shots, f"header-{device}", "2-running")
    home.click()
    expect(page.get_by_text("You're riding a wave.")).to_be_visible()
    page.get_by_role("link", name="Still riding it").click()
    page.wait_for_url("**/b/short-walk")  # the guards send it back to the running break
    ctx.close()


@pytest.mark.e2e
@pytest.mark.parametrize("device", ["desktop-1366", "small-320"])
def test_clear_sits_right_and_evenly_between_the_chips_and_the_buttons(
    browser: Any, base_url: str, shots: Path, device: str
) -> None:
    ctx = _context(browser, device, "light")
    page = ctx.new_page()
    expect = sync_api.expect
    sid = ctx.request.post(f"{base_url}/api/v1/sessions", data={"entry": "craving"}).json()["id"]
    page.goto(f"{base_url}/s/{sid}")
    page.get_by_role("button", name="Bored and restless").click()
    expect(page.get_by_role("heading", name="How strong is it right now?")).to_be_visible()
    clear = page.get_by_role("button", name="Clear rating")
    expect(clear).to_be_hidden()  # no value yet: it holds its space but is not visible
    top = "(() => { const r = document.querySelector('crest-clear-button button')"
    top += ".getBoundingClientRect(); return [r.x, r.y + scrollY, r.width, r.height]; })()"
    before = page.evaluate(top)
    page.locator("label.tap", has_text="8").first.click()
    expect(clear).to_be_visible()
    page.wait_for_timeout(300)
    assert page.evaluate(top) == before, "picking a number must not move Clear"
    # Measure with the page scrolled to its end, where the sticky bar sits at its own place.
    page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
    page.wait_for_timeout(500)
    r = page.evaluate(
        """() => {
      const q = (s) => document.querySelector(s).getBoundingClientRect();
      const grid = q('crest-intensity-chips .grid');
      const scale = q("crest-intensity-chips [id$='-scale']");
      const c = q('crest-clear-button button'), bar = q('crest-bottom-bar');
      return { gridRight: grid.right, clearRight: c.right, above: c.top - scale.bottom,
               below: bar.top - c.bottom };
    }"""
    )
    assert abs(r["clearRight"] - r["gridRight"]) <= 2, r
    # Evenly spaced: the same air above and below.
    assert abs(r["above"] - r["below"]) <= 4, r
    clear.click()
    expect(clear).to_be_hidden()
    ctx.close()


@pytest.mark.e2e
@pytest.mark.parametrize("device", ["desktop-1366", "desktop-1920"])
def test_the_break_page_fits_a_laptop_before_it_starts(
    browser: Any, base_url: str, shots: Path, device: str
) -> None:
    ctx = _context(browser, device, "light")
    page = ctx.new_page()
    sid = ctx.request.post(f"{base_url}/api/v1/sessions", data={"entry": "craving"}).json()["id"]
    ctx.request.patch(f"{base_url}/api/v1/sessions/{sid}", data={"swell_id": "bored"})
    page.goto(f"{base_url}/s/{sid}/b/short-walk")
    sync_api.expect(page.get_by_role("button", name="Head out")).to_be_visible()
    sync_api.expect(page.get_by_text("Keep in mind")).to_be_visible()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(400)
    page.screenshot(path=shots / f"laptop-{device}-break-before.png")
    over = page.evaluate("document.documentElement.scrollHeight - window.innerHeight")
    assert over <= 0, f"{device}: the break page scrolls by {over}px before it starts"
    # From sm up the start button and Remember why share one row.
    start = _box(page, "crest-bottom-bar button:has-text('Head out')")
    why = _box(page, "crest-bottom-bar button:has-text('Remember why')")
    assert abs(start["y"] - why["y"]) <= 2, (start, why)
    ctx.close()


@pytest.mark.e2e
def test_i_cant_decide_lights_the_rows_on_screen(browser: Any, base_url: str, shots: Path) -> None:
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    expect = sync_api.expect
    _new_wave_on_bored(ctx, page, base_url)
    expect(page.get_by_text("Pick one thing to try:")).to_be_visible()
    titles = page.locator("a[crest-option-card] .tide-heading")
    expect(titles.first).to_be_visible()
    names = titles.all_inner_texts()
    assert len(names) == len(set(names)) and len(names) > 1
    page.get_by_role("button", name="I can't decide").click()
    expect(page.locator("a[crest-option-card][data-lit]")).to_have_count(1)
    page.screenshot(path=shots / "decide-spinning.png")
    page.wait_for_url("**/b/**", timeout=10_000)
    ctx.close()
