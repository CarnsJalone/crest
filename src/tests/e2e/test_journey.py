"""Mobile test matrix (PLAN §5): the whole journey on real Chrome, per device, in both themes.

Skips when Chrome is not installed. Screenshots go to $CREST_E2E_SHOTS (default: pytest tmp dir).
"""

import os
import socket
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
import uvicorn

from crest.main import create_app
from crest.settings import Settings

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

# Wait out htmx view transitions so checks and screenshots see the new page, not a crossfade.
SETTLE = """() => Promise.all(document.getAnimations()
  .filter(a => (a.effect?.pseudoElement || '').startsWith('::view-transition'))
  .map(a => a.finished.catch(() => null)))"""


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="module")
def base_url(tmp_path_factory: pytest.TempPathFactory) -> Iterator[str]:
    tmp = tmp_path_factory.mktemp("e2e")
    settings = Settings(
        env="test",
        database_path=tmp / "crest.db",
        flow_path=tmp / "missing.json",
        backup_dir=tmp / "backups",
    )
    port = _free_port()
    server = uvicorn.Server(uvicorn.Config(create_app(settings), port=port, log_level="warning"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.monotonic() + 15
    while not server.started:
        if time.monotonic() > deadline:
            pytest.fail("server did not start")
        time.sleep(0.05)
    yield f"http://127.0.0.1:{port}"
    server.should_exit = True
    thread.join(timeout=5)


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


def _context(browser: Any, device: str, theme: str) -> Any:
    opts = dict(CUSTOM.get(device) or browser.crest_devices[device])
    opts.pop("default_browser_type", None)
    return browser.new_context(**opts, color_scheme=theme)


def _check(page: Any, shots: Path, tag: str, step: str) -> None:
    page.wait_for_load_state("networkidle")
    page.evaluate(SETTLE)
    page.wait_for_timeout(350)  # htmx starts the transition after the swap; let it finish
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

    page.get_by_role("link", name="Riding a wave").click()
    expect(page.get_by_role("heading", name="You're riding a wave.")).to_be_visible()
    page.locator("label.tap", has_text="7").first.click()
    _check(page, shots, tag, "2-wave")
    page.get_by_role("button", name="Continue").click()

    expect(page.get_by_role("heading", name="What's stirring it up?")).to_be_visible()
    _check(page, shots, tag, "3-triggers")
    page.get_by_role("button", name="A strong urge just showed up").click()

    expect(page.get_by_role("heading", name="A strong urge just showed up")).to_be_visible()
    _check(page, shots, tag, "4-node")
    page.get_by_role("button", name="I can't decide").click()
    page.wait_for_url("**/a/**", timeout=10_000)

    _check(page, shots, tag, "5-action")
    page.get_by_role("link", name="Done").click()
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
    page.get_by_text("Running low").click()
    _check(page, shots, tag, "8-slip")
    page.get_by_role("button", name="Log it and move on").click()
    expect(page.get_by_role("heading", name="Logged.")).to_be_visible()
    _check(page, shots, tag, "9-slip-logged")

    assert not errors, errors
    ctx.close()


@pytest.mark.e2e
def test_reasons_deck_and_timer(browser: Any, base_url: str, shots: Path) -> None:
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    sent_urls: list[str] = []
    page.on("request", lambda r: sent_urls.append(r.url))
    page.goto(base_url + "/wave")
    page.get_by_role("button", name="Skip rating").click()
    page.get_by_role("button", name="An urge your interval rule already covers").click()
    _check(page, shots, "pixel-gated", "node")
    page.get_by_role("link", name="Set a 10-minute timer").first.click()
    sync_api.expect(page.get_by_role("button", name="Start")).to_be_visible()
    page.wait_for_load_state("networkidle")
    assert not [u for u in sent_urls if u.endswith("/events")], (
        "nothing is logged before the user acts"
    )
    with page.expect_response(lambda r: r.url.endswith("/events")) as sent:
        page.get_by_role("button", name="Start").click()
    assert sent.value.ok, sent.value.status  # timer_started reached the API
    with page.expect_response(lambda r: r.url.endswith("/events")) as viewed:
        page.get_by_role("button", name="Show me why").click()
    assert viewed.value.ok, viewed.value.status  # reason_viewed reached the API
    sync_api.expect(page.get_by_role("timer")).to_be_visible()
    dialog = page.locator("dialog#why")
    sync_api.expect(dialog).to_be_visible()
    first = dialog.locator("p.font-serif:visible").first.inner_text()
    dialog.get_by_role("button", name="Next reason").click()
    assert dialog.locator("p.font-serif:visible").first.inner_text() != first
    _check(page, shots, "pixel-reasons", "deck")
    ctx.close()
