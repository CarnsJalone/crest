import random
import re
from collections.abc import Iterator
from html import unescape
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from api.crest import models as m
from api.crest.main import create_app
from api.crest.settings import Settings
from api.tests.conftest import FakeClock

# Every write the web UI can make, and the API endpoint that does the same (API-first parity).
WEB_TO_API = {
    "/checkin": "/api/v1/sessions",
    "/wave": "/api/v1/sessions",
    "/s/{sid}/swell": "/api/v1/sessions/{session_id}",
    "/s/{sid}/rate": "/api/v1/sessions/{session_id}",
    "/s/{sid}/pick": "/api/v1/sessions/{session_id}/events",
    "/s/{sid}/close": "/api/v1/sessions/{session_id}",
    "/slip": "/api/v1/slips",
}


@pytest.fixture
def web(settings: Settings, clock: FakeClock) -> Iterator[TestClient]:
    app = create_app(settings)
    app.state.clock, app.state.rng = clock, random.Random(5)
    with TestClient(app, follow_redirects=False) as c:
        yield c


def _sid(location: str) -> str:
    found = re.search(r"/s/([0-9a-f-]{36})", location)
    assert found, location
    return found.group(1)


def text(web: TestClient, path: str) -> str:
    r = web.get(path)
    assert r.status_code == 200, (path, r.status_code, r.headers.get("location"))
    return unescape(r.text)


def where(r: Any) -> str:
    assert r.status_code == 303, (r.status_code, r.text[:200])
    return r.headers["location"]


def start(web: TestClient, swell: str | None = "bored") -> str:
    sid = _sid(where(web.post("/wave")))
    if swell:
        web.post(f"/s/{sid}/swell", data={"swell_id": swell})
    return sid


def _events(web: TestClient, sid: str) -> list[str]:
    factory = web.app.state.session_factory  # type: ignore[attr-defined]
    with factory() as s:
        q = (
            select(m.EventType.code)
            .join(m.SessionEvent, m.SessionEvent.event_type_id == m.EventType.id)
            .where(m.SessionEvent.session_id == sid)
            .order_by(m.SessionEvent.id)
        )
        return list(s.scalars(q))


def _post_paths(routes: list[Any], prefix: str = "") -> set[str]:
    out: set[str] = set()
    for r in routes:
        if inner := getattr(r, "original_router", None):  # included routers are nested lazily
            out |= _post_paths(inner.routes, prefix + inner.prefix)
        elif "POST" in (getattr(r, "methods", None) or ()):
            out.add(prefix + r.path)
    return out


def test_every_web_write_has_an_api_equivalent(web: TestClient) -> None:
    web_posts = {p for p in _post_paths(web.app.routes) if not p.startswith("/api")}  # type: ignore[attr-defined]
    assert web_posts == set(WEB_TO_API)
    api = set(web.get("/api/openapi.json").json()["paths"])
    assert set(WEB_TO_API.values()) <= api


def test_home_and_checkin(web: TestClient) -> None:
    home = text(web, "/")
    assert "I'm OK right now" in home and "Riding a wave" in home and "<title>crest</title>" in home
    assert where(web.post("/checkin")) == "/checked-in"
    assert "Nice. Logged." in text(web, "/checked-in")


def test_full_craving_journey(web: TestClient, clock: FakeClock) -> None:
    sid = _sid(where(web.post("/wave")))
    swells = text(web, f"/s/{sid}")
    assert "What's stirring it up?" in swells and "Bored and restless" in swells

    assert where(web.post(f"/s/{sid}/swell", data={"swell_id": "bored"})) == f"/s/{sid}/rate"
    assert "How strong is it right now?" in text(web, f"/s/{sid}/rate")
    assert where(web.post(f"/s/{sid}/rate", data={"intensity": "7"})) == f"/s/{sid}/w"

    page = text(web, f"/s/{sid}/w")
    assert "Bored and restless" in page and "I can't decide" in page and "Remember why" in page
    assert f'href="/s/{sid}/b/short-walk"' in page and "Take a short walk" in page

    r = web.post(f"/s/{sid}/pick", data={"break_id": "short-walk", "candidates": "4"})
    assert where(r) == f"/s/{sid}/b/short-walk"
    brk = text(web, f"/s/{sid}/b/short-walk")
    assert "Take a short walk" in brk and "Change the scene" in brk and "Keep in mind" in brk
    text(web, f"/s/{sid}/b/short-walk")  # a reload must not log the view again

    assert "How's the wave now?" in text(web, f"/s/{sid}/close")
    clock.advance(minutes=12)
    assert where(web.post(f"/s/{sid}/close", data={"intensity": "3"})) == f"/s/{sid}/ridden"
    done = text(web, f"/s/{sid}/ridden")
    assert "You rode it out." in done and "from 7 to 3" in done
    assert _events(web, sid) == [
        "swell_chosen",
        "intensity_rated",
        "random_pick",
        "break_viewed",
        "intensity_rated",
    ]
    for path in (f"/s/{sid}", f"/s/{sid}/w", f"/s/{sid}/b/short-walk", f"/s/{sid}/close"):
        assert web.get(path).headers["location"] == "/"  # a finished wave sends you home


def test_swell_with_intensity_off_skips_rating(web: TestClient) -> None:
    sid = start(web, None)
    r = web.post(f"/s/{sid}/swell", data={"swell_id": "caught-off-guard"})
    assert where(r) == f"/s/{sid}/w"
    assert web.get(f"/s/{sid}/rate").headers["location"] == f"/s/{sid}/w"
    assert "Rate it again" not in text(web, f"/s/{sid}/close")
    bad = web.post(f"/s/{sid}/close", data={"intensity": "3"})  # crafted request
    assert bad.status_code == 422 and "intensity" not in bad.text
    assert where(web.post(f"/s/{sid}/close")) == f"/s/{sid}/ridden"
    assert "You rode it out." in text(web, f"/s/{sid}/ridden")


def test_rating_is_optional(web: TestClient) -> None:
    sid = start(web)
    assert where(web.post(f"/s/{sid}/rate")) == f"/s/{sid}/w"
    assert where(web.post(f"/s/{sid}/close")) == f"/s/{sid}/ridden"
    assert "from" not in text(web, f"/s/{sid}/ridden").split("rode it out.")[1][:40]


def test_pages_that_need_a_swell_send_you_back(web: TestClient) -> None:
    sid = start(web, None)
    for path in (f"/s/{sid}/w", f"/s/{sid}/b/short-walk"):
        assert web.get(path).headers["location"] == f"/s/{sid}"
    web.post(f"/s/{sid}/swell", data={"swell_id": "bored"})
    # "cold-water" exists, but this swell does not offer it
    assert web.get(f"/s/{sid}/b/cold-water").headers["location"] == f"/s/{sid}/w"
    assert _events(web, sid) == ["swell_chosen"]
    assert web.post(f"/s/{sid}/swell", data={"swell_id": "not-a-swell"}).status_code == 422


def test_open_wave_changes_home_and_checks_back(web: TestClient, clock: FakeClock) -> None:
    sid = start(web)
    home = text(web, "/")
    assert "You're riding a wave." in home and "I'm OK right now" not in home
    assert home.count("I slipped") == 1  # the card's; no second one from the footer
    assert f'href="/s/{sid}/w"' in home
    clock.advance(minutes=30)
    assert "Earlier you were riding a wave." in text(web, "/")
    assert where(web.post(f"/s/{sid}/close")) == f"/s/{sid}/ridden"
    assert "I'm OK right now" in text(web, "/")


def test_closing_twice_is_harmless(web: TestClient) -> None:
    sid = start(web)
    first = web.post(f"/s/{sid}/close")
    again = web.post(f"/s/{sid}/close")  # double tap, or back + resubmit
    assert where(first) == where(again) == f"/s/{sid}/ridden"
    for write in ("swell", "rate", "pick"):
        r = web.post(
            f"/s/{sid}/{write}",
            data={"swell_id": "bored", "break_id": "short-walk", "candidates": "2"},
        )
        assert where(r) == "/"
    assert _events(web, sid) == ["swell_chosen"]


def test_ridden_only_for_ridden_waves(web: TestClient) -> None:
    sid = start(web)
    assert web.get(f"/s/{sid}/ridden").headers["location"] == "/"  # still open
    web.post("/slip", data={"sid": sid})
    assert web.get(f"/s/{sid}/ridden").headers["location"] == "/"  # slipped


def test_slip_from_anywhere_and_from_a_wave(web: TestClient) -> None:
    page = text(web, "/slip")
    assert "Thank you for being honest." in page and 'name="sid"' not in page
    r = web.post("/slip", data={"swell_id": "stressed", "next_time_note": "eat first"})
    assert where(r) == "/slip/logged"
    assert "Logged." in text(web, "/slip/logged")

    sid = start(web)
    assert f'name="sid" value="{sid}"' in text(web, f"/slip?sid={sid}")
    assert where(web.post("/slip", data={"sid": sid, "swell_id": ""})) == "/slip/logged"
    assert _events(web, sid)[-1] == "slip_logged"
    # the wave is over now: the page stops offering it, and a resubmit is not an error
    assert 'name="sid"' not in text(web, f"/slip?sid={sid}")
    assert where(web.post("/slip", data={"sid": sid})) == "/slip/logged"
    assert _events(web, sid).count("slip_logged") == 1


def test_slip_after_a_ridden_wave_is_a_new_slip(web: TestClient) -> None:
    sid = start(web)
    web.post(f"/s/{sid}/close")
    assert where(web.post("/slip", data={"sid": sid})) == "/slip/logged"
    assert _events(web, sid) == ["swell_chosen"]  # nothing leaked into the ridden wave


def test_error_pages_are_warm_and_html(web: TestClient) -> None:
    r = web.get("/no/such.page")  # (the SPA shell answers extension-less paths)
    assert r.status_code == 404 and r.headers["content-type"].startswith("text/html")
    assert "couldn't find that page" in unescape(r.text)
    assert web.get("/api/v1/nope").headers["content-type"].startswith("application/json")
    assert web.get("/static/nope.css").headers["content-type"].startswith("application/json")
    bad = web.get("/slip?sid=%7B%7B")
    assert bad.status_code == 422 and bad.headers["content-type"].startswith("text/html")
    unknown = web.get("/s/00000000-0000-0000-0000-000000000000")
    assert unknown.status_code == 404 and "00000000" not in unknown.text  # no internals shown
    sid = start(web)
    web.post(f"/s/{sid}/close")
    r = web.post("/api/v1/sessions", json={"entry": "ok_checkin"})  # API errors stay JSON
    assert r.status_code == 201
    assert web.get(f"/api/v1/sessions/{sid}").json()["outcome"] == "rode_it_out"


def test_no_unrendered_template_code(web: TestClient) -> None:
    sid = start(web)
    for path in (
        "/",
        "/checked-in",
        f"/s/{sid}",
        f"/s/{sid}/rate",
        f"/s/{sid}/w",
        f"/s/{sid}/b/short-walk",
        f"/s/{sid}/close",
        "/slip",
    ):
        assert "{{" not in text(web, path) and "{%" not in text(web, path), path


def test_pwa_files(web: TestClient) -> None:
    man = web.get("/manifest.webmanifest")
    assert man.headers["content-type"].startswith("application/manifest+json")
    assert man.json()["display"] == "standalone" and man.json()["name"] == "crest"
    sw = web.get("/sw.js")
    assert sw.status_code == 200 and "__VERSION__" not in sw.text
    assert "Service-Worker-Allowed" not in sw.headers
    # only same-origin GETs under /static/ may ever be cached: never a page or the API
    assert 'event.request.method !== "GET"' in sw.text and 'startsWith("/static/")' in sw.text
    for icon in man.json()["icons"]:
        assert web.get(icon["src"]).status_code == 200


def test_static_version_tracks_content(web: TestClient) -> None:
    from api.crest import web as w

    first = w._version()
    marker = w.STATIC / "js" / "_probe.js"
    marker.write_text("1")
    try:
        assert w._version() != first
    finally:
        marker.unlink()
    assert w._version() == first
