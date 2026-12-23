"""Games in a real browser, on the built app: each game plays through a real game break.

Uses the pinned fixture game breaks (`tests/fixtures/games`), so every run plays the same game.
Needs `npm run build` in src/client first, and Chrome (skips otherwise).
"""

import re
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from crest.settings import Settings
from tests.conftest import games_config
from tests.e2e import test_journey as journey
from tests.e2e.test_journey import _check, _context, _serve, sync_api

browser = journey.browser  # the same fixtures as the journey tests
shots = journey.shots

GAMES = [
    ("current", "play-current"),
    ("tidepool", "play-tidepool"),
    ("drift", "play-drift"),
    ("cove", "play-cove"),
    ("untangle", "play-untangle"),
]
CLOSE = "How's the wave now?"


@pytest.fixture(scope="module")
def games_url(tmp_path_factory: pytest.TempPathFactory) -> Iterator[str]:
    """The fixture config plus the pinned game breaks (swell `playful`)."""
    tmp = tmp_path_factory.mktemp("e2e-games")
    if not (Settings().spa_dir / "index.html").is_file():
        pytest.skip("web app not built: run `npm run build` in src/client")
    settings = Settings(
        env="test",
        database_path=tmp / "crest.db",
        config_dir=tmp / "no-config-here",
        config_example_dir=games_config(tmp / "cfg"),
        backup_dir=tmp / "backups",
    )
    yield from _serve(settings)


@pytest.fixture(scope="module")
def built_in_url(tmp_path_factory: pytest.TempPathFactory) -> Iterator[str]:
    """No config files: only what ships with crest, so the built-in game break is on offer."""
    tmp = tmp_path_factory.mktemp("e2e-games-builtin")
    if not (Settings().spa_dir / "index.html").is_file():
        pytest.skip("web app not built: run `npm run build` in src/client")
    settings = Settings(
        env="test",
        database_path=tmp / "crest.db",
        config_dir=tmp / "no-config-here",
        config_mode="app",
        backup_dir=tmp / "backups",
    )
    yield from _serve(settings)


class Wave:
    """One browser page on a wave that is ready to open a game break."""

    def __init__(self, browser: Any, url: str, device: str = "Pixel 7", theme: str = "light"):
        self.url = url
        self.ctx = _context(browser, device, theme)
        self.page = self.ctx.new_page()
        self.errors: list[str] = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("console", lambda m: self.errors.append(m.text) if m.type == "error" else None)
        api = f"{url}/api/v1"
        self.api = api
        self.sid = self.ctx.request.post(f"{api}/sessions", data={"entry": "craving"}).json()["id"]
        self.ctx.request.patch(f"{api}/sessions/{self.sid}", data={"swell_id": "playful"})

    def open(self, break_id: str) -> None:
        self.page.goto(f"{self.url}/s/{self.sid}/b/{break_id}")

    def play(self) -> None:
        self.page.get_by_role("button", name="Play", exact=True).click()
        sync_api.expect(self.page.locator("crest-game-stage canvas")).to_be_visible()

    def active_game(self) -> str | None:
        session = self.ctx.request.get(f"{self.api}/sessions/{self.sid}").json()
        return (session.get("active_break") or {}).get("game")

    def canvas_box(self) -> dict[str, float]:
        box = self.page.locator("crest-game-stage canvas").bounding_box()
        assert box, "the game canvas has no size"
        return box

    def fiddle(self, game: str) -> None:
        """Real input on the real canvas: taps for Current, swipes and keys for Tidepool."""
        b = self.canvas_box()
        mid_x, mid_y = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2
        if game == "current":
            for fx, fy in ((0.5, 0.5), (0.35, 0.4), (0.65, 0.4), (0.4, 0.65), (0.6, 0.62)):
                self.page.mouse.click(b["x"] + b["width"] * fx, b["y"] + b["height"] * fy)
                self.page.wait_for_timeout(120)
        else:
            for key in ("ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"):
                self.page.keyboard.press(key)
                self.page.wait_for_timeout(150)
            for dx, dy in ((110, 0), (-110, 0), (0, 110), (0, -110)):
                self.page.mouse.move(mid_x, mid_y)
                self.page.mouse.down()
                self.page.mouse.move(mid_x + dx, mid_y + dy, steps=6)
                self.page.mouse.up()
                self.page.wait_for_timeout(200)

    def close(self) -> None:
        self.ctx.close()


@pytest.mark.e2e
@pytest.mark.parametrize(("game", "break_id"), GAMES)
def test_a_game_plays_and_done_washes_it_away(
    browser: Any, games_url: str, shots: Path, game: str, break_id: str
) -> None:
    w = Wave(browser, games_url)
    w.open(break_id)
    sync_api.expect(w.page.get_by_text("About 1 minute.")).to_be_visible()
    _check(w.page, shots, f"game-{game}", "1-before")

    w.play()
    assert w.active_game() == game  # the run keeps the pick, so a reload brings it back
    sync_api.expect(w.page.locator("[role=timer]")).to_be_visible()
    # The page gives itself over to the game: no big timer, no Extend, no principles.
    assert w.page.get_by_role("button", name="Add 1 minute").count() == 0
    assert w.page.get_by_text("Time left").count() == 0
    w.fiddle(game)
    _check(w.page, shots, f"game-{game}", "2-playing")
    # The immersive page (with the flow header) still fits the phone without scrolling.
    over = w.page.evaluate("document.documentElement.scrollHeight - window.innerHeight")
    assert over <= 0, f"immersive game page scrolls by {over}px"

    w.page.get_by_role("button", name="I'm done").click()
    sync_api.expect(w.page.locator("crest-wave-wash .sweep")).to_be_visible()
    sync_api.expect(w.page.get_by_role("heading", name=CLOSE)).to_be_visible(timeout=10_000)
    assert not w.errors, w.errors
    w.close()


@pytest.mark.e2e
@pytest.mark.parametrize(("game", "break_id"), GAMES)
def test_a_reload_brings_back_the_same_game(
    browser: Any, games_url: str, game: str, break_id: str
) -> None:
    w = Wave(browser, games_url)
    w.open(break_id)
    w.play()
    w.page.reload()
    sync_api.expect(w.page.locator("crest-game-stage canvas")).to_be_visible()
    assert w.active_game() == game
    assert not w.errors, w.errors
    w.close()


@pytest.mark.e2e
@pytest.mark.parametrize(("game", "break_id"), GAMES)
def test_when_time_is_up_the_wave_washes_by_itself(
    browser: Any, games_url: str, game: str, break_id: str
) -> None:
    w = Wave(browser, games_url)
    w.page.clock.install()  # timers are faked but keep time; fast_forward jumps ahead
    w.open(break_id)
    w.play()
    w.fiddle(game)
    w.page.clock.fast_forward(61_000)  # the break is one minute
    # No tap: the wave sweeps up, the game is gone, and the app asks how it went.
    sync_api.expect(w.page.get_by_role("heading", name=CLOSE)).to_be_visible(timeout=15_000)
    assert not w.errors, w.errors
    w.close()


@pytest.mark.e2e
@pytest.mark.parametrize(("game", "break_id"), GAMES)
def test_it_fits_the_smallest_phone_before_and_during(
    browser: Any, games_url: str, shots: Path, game: str, break_id: str
) -> None:
    w = Wave(browser, games_url, device="small-320", theme="dark")
    w.open(break_id)
    sync_api.expect(w.page.get_by_role("button", name="Play", exact=True)).to_be_visible()
    _check(w.page, shots, f"small-{game}", "1-before")
    w.play()
    _check(w.page, shots, f"small-{game}", "2-playing")
    box = w.canvas_box()
    assert box["width"] <= 320 and box["height"] >= 270
    # Regression: on a short phone the board ran under the bottom bar. The whole board and the
    # Done button are on screen together, with no scrolling.
    done = w.page.get_by_role("button", name="I'm done").bounding_box()
    assert done
    assert box["y"] >= 0 and box["y"] + box["height"] <= done["y"], (box, done)
    assert not w.errors, w.errors
    w.close()


SAMPLER = """() => {
  window.__dts = [];
  let last = performance.now();
  const tick = (t) => { window.__dts.push(t - last); last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}"""


@pytest.mark.e2e
@pytest.mark.parametrize(("game", "break_id"), GAMES)
def test_it_stays_smooth_on_a_slow_cpu(
    browser: Any, games_url: str, game: str, break_id: str
) -> None:
    """4x slower CPU, 3 s of play: a generous bar that catches runaway loops, not polish."""
    w = Wave(browser, games_url)
    w.open(break_id)
    w.play()
    cdp = w.ctx.new_cdp_session(w.page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    w.page.evaluate(SAMPLER)
    for _ in range(2):
        w.fiddle(game)
    w.page.wait_for_timeout(500)
    dts = sorted(w.page.evaluate("window.__dts.slice(5)"))
    assert len(dts) > 30, "the page barely drew frames"
    p95 = dts[int(len(dts) * 0.95)]
    assert p95 < 50, f"{game}: p95 frame time {p95:.1f} ms on a 4x slower CPU"
    assert not w.errors, w.errors
    w.close()


@pytest.mark.e2e
def test_the_built_in_game_break_picks_a_known_game(browser: Any, built_in_url: str) -> None:
    """It is offered on a built-in swell, says a different game each time, and plays one."""
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    api = f"{built_in_url}/api/v1"
    sid = ctx.request.post(f"{api}/sessions", data={"entry": "craving"}).json()["id"]
    ctx.request.patch(f"{api}/sessions/{sid}", data={"swell_id": "bored"})
    offered = [b["id"] for b in ctx.request.get(f"{api}/swells/bored").json()["breaks"]]
    assert "play-a-game" in offered

    page.goto(f"{built_in_url}/s/{sid}/b/play-a-game")
    sync_api.expect(page.get_by_text("A different game each time.")).to_be_visible()
    page.get_by_role("button", name="Play", exact=True).click()
    sync_api.expect(page.locator("crest-game-stage canvas")).to_be_visible()
    game = ctx.request.get(f"{api}/sessions/{sid}").json()["active_break"]["game"]
    assert re.fullmatch(r"current|tidepool|drift|cove|untangle", game)
    assert not errors, errors
    ctx.close()
