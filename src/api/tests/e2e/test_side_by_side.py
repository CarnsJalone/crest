"""Files and the app side by side (.rnd/11): locked file items, app items linked to them.

Each test serves its own small config dir, so what one test saves never leaks into another.
Runs against the built Angular app (`npm run build` in src/client first).
"""

import zipfile
from collections.abc import Iterator
from io import BytesIO
from pathlib import Path
from typing import Any

import pytest
import yaml

from crest.settings import Settings
from tests.conftest import put
from tests.e2e.test_journey import (
    _check,
    _context,
    _fill,
    _serve,
    browser,  # noqa: F401  (fixture)
    shots,  # noqa: F401  (fixture)
    sync_api,
)

CREST = {
    "profile": {"name": "Tester", "timezone": "UTC"},
    "greetings": ["Welcome back."],
}


def _config(root: Path, *, crest: bool = True, extra_break: bool = True) -> Path:
    """A small config dir: one swell on one break (and optionally a second, spare break)."""
    root.mkdir(parents=True, exist_ok=True)
    if crest:
        (root / "crest.yaml").write_text(yaml.safe_dump(CREST))
    put(root, "break", "deep-breath", {"name": "Deep breath"}, 10)
    if extra_break:
        put(root, "break", "calm-hands", {"name": "Calm hands"}, 20)
    put(root, "swell", "tides", {"name": "Tides", "breaks": [{"id": "deep-breath"}]}, 10)
    return root


def _settings(tmp: Path, cfg: Path) -> Settings:
    if not (Settings().spa_dir / "index.html").is_file():
        pytest.skip("web app not built: run `npm run build` in src/client")
    return Settings(
        env="test",
        database_path=tmp / "crest.db",
        config_dir=cfg,
        backup_dir=tmp / "backups",
        scheduler_enabled=False,
    )


@pytest.fixture
def files_url(tmp_path: Path) -> Iterator[str]:
    yield from _serve(_settings(tmp_path, _config(tmp_path / "cfg")))


@pytest.fixture
def no_crest_url(tmp_path: Path) -> Iterator[str]:
    yield from _serve(_settings(tmp_path, _config(tmp_path / "cfg", crest=False)))


def _overview(ctx: Any, url: str) -> dict[str, Any]:
    return ctx.request.get(f"{url}/api/v1/shape").json()


def _item(overview: dict[str, Any], kind: str, item_id: str) -> dict[str, Any]:
    return next(i for i in overview["items"][f"{kind}s"] if i["id"] == item_id)


@pytest.mark.e2e
def test_add_a_break_to_a_locked_swell(browser: Any, files_url: str, shots: Path) -> None:  # noqa: F811
    ctx = _context(browser, "desktop-1366", "light")
    page = ctx.new_page()
    expect = sync_api.expect
    page.goto(files_url + "/settings/shape/swell/tides")
    expect(page.get_by_text("comes from your config files").first).to_be_visible()
    expect(page.get_by_text("Deep breath").first).to_be_visible()  # its effective breaks
    _check(page, shots, "side-by-side", "1-locked-swell")

    # The locked swell offers a way in: the new break joins it, the swell file is untouched.
    page.get_by_text("Add a break to this swell").click()
    expect(page.get_by_role("heading", name="New break")).to_be_visible()
    expect(page.get_by_text("Swells it helps with")).to_be_visible()
    expect(page.get_by_text("Tides").first).to_be_visible()  # pre-filled from ?swell=tides
    _fill(page, "Name", "Skip stones")
    page.get_by_role("button", name="Save").click()
    page.get_by_role("button", name="Save it").click()
    expect(page.get_by_role("status")).to_contain_text("Saved Skip stones")

    # The locked swell now lists it, marked as added from the app.
    page.goto(files_url + "/settings/shape/swell/tides")
    expect(page.get_by_text("Skip stones").first).to_be_visible()
    expect(page.get_by_text("added by you")).to_be_visible()
    expect(page.get_by_role("button", name="Save")).to_have_count(0)
    _check(page, shots, "side-by-side", "2-joined")

    tides = _item(_overview(ctx, files_url), "swell", "tides")
    assert [l for l in tides["links"]] == ["break:deep-breath", "break:skip-stones"]
    assert tides["joined"] == ["break:skip-stones"]

    # And it is live: a wave on that swell offers it.
    sid = ctx.request.post(f"{files_url}/api/v1/sessions", data={"entry": "craving"}).json()["id"]
    ctx.request.patch(f"{files_url}/api/v1/sessions/{sid}", data={"swell_id": "tides"})
    page.goto(f"{files_url}/s/{sid}")
    expect(page.get_by_text("Skip stones").first).to_be_visible()
    ctx.request.post(f"{files_url}/api/v1/sessions", data={"entry": "ok_checkin"})
    ctx.close()


@pytest.mark.e2e
def test_the_map_draws_a_joined_link_dashed(browser: Any, files_url: str) -> None:  # noqa: F811
    ctx = _context(browser, "desktop-1366", "light")
    page = ctx.new_page()
    ctx.request.post(
        f"{files_url}/api/v1/shape/break",
        data={"id": "skip-stones", "name": "Skip stones", "swells": [{"id": "tides"}]},
    )
    page.goto(files_url + "/settings/shape/map")
    sync_api.expect(page.get_by_role("heading", name="Map")).to_be_visible()
    page.wait_for_timeout(400)
    assert page.locator("svg path[stroke-dasharray]").count() >= 1
    ctx.close()


@pytest.mark.e2e
def test_a_missing_file_sets_an_app_swell_aside(browser: Any, tmp_path: Path) -> None:  # noqa: F811
    cfg = _config(tmp_path / "cfg")
    first = _serve(_settings(tmp_path, cfg))
    url = next(first)
    ctx = _context(browser, "desktop-1366", "light")
    made = ctx.request.post(
        f"{url}/api/v1/shape/swell",
        data={"id": "edge", "name": "On edge", "breaks": [{"id": "calm-hands"}]},
    )
    assert made.status == 201, made.text()
    next(first, None)  # stop the server, keep the database
    ctx.close()

    # The file it leaned on goes away. The app still starts; the swell waits for a fix.
    (cfg / "breaks" / "20.calm-hands.break.yaml").unlink()
    second = _serve(_settings(tmp_path, cfg))
    url = next(second)
    ctx = _context(browser, "desktop-1366", "light")
    page = ctx.new_page()
    expect = sync_api.expect
    page.goto(url + "/settings/shape")
    expect(page.get_by_text("On edge")).to_be_visible()
    expect(page.get_by_text("Needs a fix").first).to_be_visible()
    page.goto(url + "/settings/shape/swell/edge")
    expect(page.get_by_text("Needs a fix").first).to_be_visible()
    assert _item(_overview(ctx, url), "swell", "edge")["status"] == "set_aside"

    # It is not offered in a wave.
    page.goto(url + "/")
    page.get_by_role("button", name="Riding a wave").click()
    expect(page.get_by_role("button", name="Tides")).to_be_visible()
    expect(page.get_by_role("button", name="On edge")).to_have_count(0)
    ctx.close()
    next(second, None)


@pytest.mark.e2e
def test_settings_are_editable_without_a_crest_file(
    browser: Any,  # noqa: F811
    no_crest_url: str,
) -> None:
    ctx = _context(browser, "desktop-1366", "dark")
    page = ctx.new_page()
    expect = sync_api.expect
    page.goto(no_crest_url + "/settings/shape")
    expect(page.get_by_text("set up from config files")).to_be_visible()
    page.get_by_role("link", name="Name, greetings and check-ins").click()
    expect(page.get_by_label("Your name", exact=True)).to_be_enabled()
    _fill(page, "Your name", "Sam")
    page.get_by_role("button", name="Save").click()
    page.get_by_role("button", name="Save it").click()
    expect(page.get_by_role("status")).to_contain_text("Saved settings")
    # The swells still come from the files, so they are locked.
    page.goto(no_crest_url + "/settings/shape/swell/tides")
    expect(page.get_by_text("comes from your config files").first).to_be_visible()
    ctx.close()


@pytest.mark.e2e
def test_settings_stay_locked_with_a_crest_file(browser: Any, files_url: str) -> None:  # noqa: F811
    ctx = _context(browser, "desktop-1366", "light")
    page = ctx.new_page()
    page.goto(files_url + "/settings/shape/crest/crest")
    sync_api.expect(page.get_by_label("Your name", exact=True)).to_be_disabled()
    res = ctx.request.put(f"{files_url}/api/v1/shape/crest/crest", data=CREST)
    assert res.status == 409
    ctx.close()


@pytest.mark.e2e
def test_export_only_what_i_made_here(browser: Any, files_url: str, shots: Path) -> None:  # noqa: F811
    ctx = _context(browser, "Pixel 7", "light")
    page = ctx.new_page()
    expect = sync_api.expect
    ctx.request.post(
        f"{files_url}/api/v1/shape/break",
        data={"id": "skip-stones", "name": "Skip stones", "swells": [{"id": "tides"}]},
    )
    page.goto(files_url + "/settings/shape")
    page.get_by_role("button", name="Bring it ashore").click()
    dialog = page.get_by_role("dialog")
    dialog.get_by_text("Only what I made here").click()
    expect(dialog.get_by_text("next to the files already there")).to_be_visible()
    expect(dialog.get_by_text("skip-stones.break.yaml")).to_be_visible()
    expect(dialog.get_by_text("deep-breath")).to_have_count(0)
    _check(page, shots, "side-by-side", "3-export-app")

    link = dialog.get_by_role("link", name="Download crest-config.zip")
    res = ctx.request.get(files_url + link.get_attribute("href").removeprefix(files_url))
    names = zipfile.ZipFile(BytesIO(res.body())).namelist()
    assert names == ["breaks/30.skip-stones.break.yaml"], names  # numbered after the file items
    ctx.close()
