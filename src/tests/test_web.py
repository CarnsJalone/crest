import random
import re
from collections.abc import Iterator
from html import unescape
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from crest import models as m
from crest.main import create_app
from crest.settings import Settings
from tests.conftest import FakeClock

# Every write the web UI can make, and the API endpoint that does the same (API-first parity).
WEB_TO_API = {
    "/checkin": "/api/v1/sessions",
    "/wave": "/api/v1/sessions",
    "/s/{sid}/trigger": "/api/v1/sessions/{session_id}",
    "/s/{sid}/halt": "/api/v1/sessions/{session_id}/halt",
    "/s/{sid}/note": "/api/v1/sessions/{session_id}/notes",
    "/s/{sid}/rate": "/api/v1/sessions/{session_id}",
    "/s/{sid}/mark": "/api/v1/counters/{counter}/marks",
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


def test_checkin(web: TestClient) -> None:
    home = web.get("/")
    assert home.status_code == 200 and "friend" in home.text and "<title>crest</title>" in home.text
    r = web.post("/checkin")
    assert (r.status_code, r.headers["location"]) == (303, "/checked-in")
    assert "Nice. Logged." in web.get("/checked-in").text


def test_full_craving_journey(web: TestClient, clock: FakeClock) -> None:
    sid = _sid(web.post("/wave", data={"intensity": "7"}).headers["location"])
    assert "What's stirring it up?" in web.get(f"/s/{sid}").text

    r = web.post(f"/s/{sid}/trigger", data={"node_id": "strong-urge"})
    assert r.headers["location"] == f"/s/{sid}/n/strong-urge"
    node = web.get(r.headers["location"]).text
    assert "can't decide" in unescape(node)
    assert f'href="/s/{sid}/a/halt-check?from=strong-urge"' in node

    here = f"/s/{sid}/a/halt-check?from=strong-urge"
    action = web.get(f"{here}&r=5").text
    assert "Check in with HALT" in action and "Which of these fit right now?" in action

    r = web.post(f"/s/{sid}/halt", data={"back": here, "tired": "true"})
    assert r.headers["location"] == f"{here}&saved=halt"
    web.get(r.headers["location"])  # the redirect back must not log the action again
    r = web.post(f"/s/{sid}/note", data={"back": here, "body": "long day", "node_id": "halt-check"})
    assert r.status_code == 303

    assert "How's the wave now?" in unescape(web.get(f"/s/{sid}/close").text)
    clock.advance(minutes=12)
    r = web.post(f"/s/{sid}/close", data={"intensity": "3"})
    assert r.headers["location"] == f"/s/{sid}/ridden"
    done = web.get(r.headers["location"]).text
    assert "You rode it out." in done and "from 7 to 3" in done
    assert _events(web, sid) == [
        "intensity_rated",
        "node_viewed",
        "random_pick",
        "action_chosen",
        "halt_recorded",
        "note_added",
        "intensity_rated",
    ]
    # A closed session's pages send you home instead of logging more.
    assert web.get(f"/s/{sid}/n/strong-urge").headers["location"] == "/"


def test_wave_without_rating_and_check_back(web: TestClient, clock: FakeClock) -> None:
    sid = _sid(web.post("/wave").headers["location"])
    assert "You're riding a wave." in unescape(web.get("/").text)
    clock.advance(minutes=30)
    assert "Earlier you were riding a wave." in web.get("/").text
    assert web.post(f"/s/{sid}/close").headers["location"] == f"/s/{sid}/ridden"


def test_slip_from_anywhere_and_from_a_session(web: TestClient) -> None:
    assert "Thank you for being honest." in web.get("/slip").text
    r = web.post("/slip", data={"trigger_node_id": "low-battery", "next_time_note": "eat first"})
    assert r.headers["location"] == "/slip/logged"
    assert "Logged." in web.get("/slip/logged").text

    sid = _sid(web.post("/wave").headers["location"])
    assert f'name="sid" value="{sid}"' in web.get(f"/slip?sid={sid}").text
    web.post("/slip", data={"sid": sid, "trigger_node_id": ""})
    assert _events(web, sid) == ["slip_logged"]


def test_back_is_never_an_open_redirect(web: TestClient) -> None:
    sid = _sid(web.post("/wave").headers["location"])
    r = web.post(f"/s/{sid}/note", data={"back": "https://evil.example/", "body": "x"})
    assert r.headers["location"] == f"/s/{sid}?saved=note"


def test_html_errors_are_pages(web: TestClient) -> None:
    sid = _sid(web.post("/wave").headers["location"])
    r = web.get(f"/s/{sid}/n/does-not-exist")
    assert r.status_code == 404 and "That didn't work." in unescape(r.text)
    bad = web.get(f"/s/{sid}/a/halt-check?from=%7B%7B")
    assert bad.status_code == 422 and bad.headers["content-type"].startswith("text/html")
    assert "{{" not in web.get(f"/s/{sid}/n/strong-urge").text  # no unrendered template code
    assert "{{" not in web.get(f"/s/{sid}/a/wait-ten?from=strong-urge").text
    assert web.get("/api/v1/flow/nodes/nope").headers["content-type"].startswith("application/json")


def test_pwa_files(web: TestClient) -> None:
    man = web.get("/manifest.webmanifest")
    assert man.headers["content-type"].startswith("application/manifest+json")
    assert man.json()["display"] == "standalone" and man.json()["name"] == "crest"
    sw = web.get("/sw.js")
    assert sw.status_code == 200 and "__VERSION__" not in sw.text
    for icon in man.json()["icons"]:
        assert web.get(icon["src"]).status_code == 200
