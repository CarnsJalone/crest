"""Sign-in in a real browser: first run, sign in and out, and what a member can and cannot see."""

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from tests.conftest import ADMIN
from tests.e2e import test_journey as journey
from tests.e2e.test_journey import _serve, _settings, sync_api

browser = journey.browser  # the same fixtures as the journey tests
expect = sync_api.expect


@pytest.fixture
def fresh_url(tmp_path: Path) -> Iterator[str]:
    """A new install: no account yet (so no signed-in test admin either)."""
    yield from _serve(_settings(tmp_path), admin=False)


def _page(browser: Any, device: str = "Pixel 7") -> tuple[Any, Any]:
    opts = dict(browser.crest_devices.get(device) or {})
    opts.pop("default_browser_type", None)
    ctx = browser.new_context(**opts)
    return ctx, ctx.new_page()


def _sign_in(page: Any, username: str, password: str) -> None:
    page.get_by_label("Username").fill(username)
    page.get_by_label("Password", exact=True).fill(password)
    page.get_by_role("button", name="Sign in", exact=True).click()


@pytest.mark.e2e
def test_first_run_makes_the_admin_and_signs_out_and_in(browser: Any, fresh_url: str) -> None:
    ctx, page = _page(browser)
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(fresh_url + "/reports")  # a signed-out visit to a page lands on the first-run setup
    expect(page.get_by_role("heading", name="Let's set up your account.")).to_be_visible()
    page.get_by_label("Username").fill(ADMIN[0])
    page.get_by_label("Your name").fill("Sam")
    page.get_by_label("Password", exact=True).fill(ADMIN[1])
    page.get_by_label("Password again").fill(ADMIN[1])
    page.get_by_role("button", name="Create account").click()
    expect(page.get_by_role("button", name="I'm OK right now")).to_be_visible()

    page.goto(fresh_url + "/settings/account")
    expect(page.get_by_role("heading", name="Account")).to_be_visible()
    page.get_by_role("button", name="Sign out", exact=True).click()
    expect(page.get_by_role("heading", name="Welcome back.")).to_be_visible()

    page.goto(fresh_url + "/settings/users")  # remembered: signing in comes back to Users
    expect(page).to_have_url(f"{fresh_url}/login?next=%2Fsettings%2Fusers")
    _sign_in(page, ADMIN[0], "not the password")
    expect(page.get_by_role("alert")).to_contain_text("don't match")
    _sign_in(page, ADMIN[0], ADMIN[1])
    expect(page.get_by_role("heading", name="Users")).to_be_visible()
    assert not errors, errors
    ctx.close()


@pytest.mark.e2e
def test_a_member_does_not_see_admin_pages(browser: Any, fresh_url: str) -> None:
    ctx, page = _page(browser, "desktop")
    page.goto(fresh_url + "/")
    page.get_by_label("Username").fill(ADMIN[0])
    page.get_by_label("Password", exact=True).fill(ADMIN[1])
    page.get_by_label("Password again").fill(ADMIN[1])
    page.get_by_role("button", name="Create account").click()
    expect(page.get_by_role("button", name="I'm OK right now")).to_be_visible()

    page.goto(fresh_url + "/settings/users")
    page.get_by_role("button", name="Add a user").click()
    page.get_by_label("Username").fill("jo")
    page.get_by_label("Name", exact=True).fill("Jo")
    page.get_by_label("Password", exact=True).fill("tide pools at dawn")
    page.get_by_role("button", name="Add user").click()
    expect(page.get_by_text("Jo", exact=True)).to_be_visible()
    page.goto(fresh_url + "/settings/account")
    page.get_by_role("button", name="Sign out", exact=True).click()

    _sign_in(page, "jo", "tide pools at dawn")
    expect(page.get_by_role("button", name="I'm OK right now")).to_be_visible()
    page.goto(fresh_url + "/settings")
    expect(page.get_by_role("link", name="Account").first).to_be_visible()
    for hidden in ("Users", "Shape", "General"):
        expect(page.locator("main").get_by_role("link", name=hidden)).to_have_count(0)
    page.goto(fresh_url + "/settings/users")  # a member typing the address is sent home
    expect(page).to_have_url(fresh_url + "/")
    ctx.close()
