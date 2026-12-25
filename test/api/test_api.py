import random
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from api.conftest import FakeClock, SignedInClient
from crest.main import create_app
from crest.settings import Settings

V1 = "/api/v1"
EXPECTED_PATHS = {
    "/profile",
    "/greeting",
    "/swells",
    "/swells/{swell_id}",
    "/swells/{swell_id}/random",
    "/breaks/{break_id}",
    "/principles",
    "/config/schema/{kind}",
    "/config/validate",
    "/sessions",
    "/sessions/open",
    "/sessions/{session_id}",
    "/sessions/{session_id}/events",
    "/sessions/{session_id}/breaks/{break_id}/start",
    "/sessions/{session_id}/breaks/active/extend",
    "/sessions/{session_id}/breaks/active/finish",
    "/sessions/{session_id}/still-riding",
    "/sessions/{session_id}/capsize",
    "/sessions/{session_id}/breaks/active/swap",
    "/capsize",
    "/sessions/{session_id}/slip",
    "/slips",
    "/check-backs/pending",
    "/check-backs/{check_back_id}/seen",
    "/check-backs/{check_back_id}/snooze",
    "/integrations",
    "/integrations/catalog",
    "/integrations/{integration_id}",
    "/integrations/{integration_id}/test",
    "/push/config",
    "/push/subscriptions",
    "/push/subscriptions/{sub_id}",
    "/push/subscriptions/{sub_id}/test",
    *(
        f"/stats/{s}"
        for s in ("summary", "heatmap", "hourly", "crest", "swells", "breaks", "trend", "outcomes")
    ),
}


@pytest.fixture
def client(settings: Settings, clock: FakeClock) -> Iterator[TestClient]:
    app = create_app(settings)
    app.state.clock, app.state.rng = clock, random.Random(3)
    with SignedInClient(app) as c:
        yield c


def test_openapi_covers_the_whole_api(client: TestClient) -> None:
    paths = set(client.get("/api/openapi.json").json()["paths"])
    assert {V1 + p for p in EXPECTED_PATHS} <= paths
    assert not [p for p in paths if any(w in p for w in ("halt", "notes", "rules", "counters"))]


def test_craving_journey(client: TestClient, clock: FakeClock) -> None:
    assert "." in client.get(f"{V1}/greeting").json()["text"]
    swells = client.get(f"{V1}/swells").json()["swells"]
    assert swells[0]["id"] == "bored"
    assert next(s for s in swells if s["id"] == "caught-off-guard")["intensity"] is False

    sid = client.post(f"{V1}/sessions", json={"entry": "craving"}).json()["id"]
    assert client.get(f"{V1}/sessions/open").json()["session"]["id"] == sid
    r = client.patch(f"{V1}/sessions/{sid}", json={"swell_id": "bored", "intensity_start": 7})
    assert r.status_code == 200 and r.json()["swell_id"] == "bored"

    pick = client.get(f"{V1}/swells/bored/random").json()
    assert pick["candidates"] == 4
    chosen = pick["chosen"]["id"]
    ev = client.post(
        f"{V1}/sessions/{sid}/events",
        json={"type": "random_pick", "break_id": chosen, "payload": {"candidates": 4}},
    )
    assert ev.status_code == 201 and ev.json()["type"] == "random_pick"
    detail = client.get(f"{V1}/breaks/{chosen}").json()
    assert detail["chosen"]["id"] == chosen
    why = client.get(f"{V1}/principles", params={"scope": "global"}).json()
    assert [p["id"] for p in why] == ["urges-pass", "kind-to-yourself"]
    ev = client.post(
        f"{V1}/sessions/{sid}/events",
        json={"type": "principle_viewed", "principle_id": why[0]["id"]},
    )
    assert ev.status_code == 201

    clock.advance(minutes=15)
    done = client.patch(f"{V1}/sessions/{sid}", json={"intensity_end": 2, "outcome": "rode_it_out"})
    assert done.json()["outcome"] == "rode_it_out"
    summary = client.get(f"{V1}/stats/summary").json()
    assert summary["waves_ridden_total"] == 1 and summary["avg_intensity_drop"] == 5.0
    assert client.get(f"{V1}/stats/swells").json()["items"][0]["id"] == "bored"


def test_error_statuses(client: TestClient) -> None:
    assert client.get(f"{V1}/sessions/missing").status_code == 404
    assert client.get(f"{V1}/swells/nope").status_code == 404
    assert client.get(f"{V1}/breaks/nope").status_code == 404
    assert client.get(f"{V1}/config/schema/nonsense").status_code == 404
    checkin = client.post(f"{V1}/sessions", json={"entry": "ok_checkin"}).json()
    r = client.post(
        f"{V1}/sessions/{checkin['id']}/events", json={"type": "break_viewed", "break_id": "x"}
    )
    assert r.status_code == 409
    bad = client.patch(f"{V1}/sessions/{checkin['id']}", json={"outcome": "abandoned"})
    assert bad.status_code == 422
    sid = client.post(f"{V1}/sessions", json={"entry": "craving"}).json()["id"]
    client.patch(f"{V1}/sessions/{sid}", json={"swell_id": "caught-off-guard"})
    r = client.patch(f"{V1}/sessions/{sid}", json={"intensity_start": 4})
    assert r.status_code == 422 and "intensity" in r.json()["detail"]
    assert (
        client.post(f"{V1}/sessions", json={"entry": "craving", "intensity_start": 11}).status_code
        == 422
    )


def test_slips_schema_and_validation(client: TestClient) -> None:
    slip = client.post(f"{V1}/slips", json={"next_time_note": "text a friend", "swell_id": "bored"})
    assert slip.status_code == 201 and slip.json()["outcome"] == "slipped"
    assert client.post(f"{V1}/slips", json={"swell_id": "nope"}).status_code == 422

    v = client.post(f"{V1}/config/validate", json={"swells": []}).json()
    assert not v["valid"] and v["errors"]
    assert client.get(f"{V1}/config/schema/break").json()["title"] == "Break"
    heat = client.get(f"{V1}/stats/heatmap", params={"from": "2026-02-27", "to": "2026-03-05"})
    assert len(heat.json()["days"]) == 7


def test_error_bodies_carry_a_code(client: TestClient) -> None:
    def body(r: object) -> tuple[int, str]:
        return r.status_code, r.json()["code"]  # type: ignore[attr-defined]

    assert body(client.get(f"{V1}/sessions/missing")) == (404, "not_found")
    assert body(client.get(f"{V1}/nope")) == (404, "not_found")
    assert body(client.delete(f"{V1}/profile")) == (405, "method_not_allowed")
    assert (
        body(client.post(f"{V1}/sessions", json={"entry": "craving", "intensity_start": 11}))[1]
        == "invalid"
    )
    sid = client.post(f"{V1}/sessions", json={"entry": "craving"}).json()["id"]
    client.patch(f"{V1}/sessions/{sid}", json={"swell_id": "bored", "outcome": "rode_it_out"})
    r = client.patch(f"{V1}/sessions/{sid}", json={"intensity_end": 3})
    assert body(r) == (409, "session_closed")
    assert body(
        client.get(f"{V1}/stats/summary", params={"from": "2026-05-01", "to": "2026-04-01"})
    ) == (
        422,
        "invalid",
    )
    assert body(client.get(f"{V1}/stats/trend", params={"bucket": "year"}))[1] == "invalid"


def test_event_once_and_history_endpoint(client: TestClient, clock: FakeClock) -> None:
    sid = client.post(f"{V1}/sessions", json={"entry": "craving"}).json()["id"]
    client.patch(f"{V1}/sessions/{sid}", json={"swell_id": "bored"})
    brk = client.get(f"{V1}/swells/bored/random").json()["chosen"]["id"]
    ev = {"type": "break_viewed", "break_id": brk, "once": True}
    first = client.post(f"{V1}/sessions/{sid}/events", json=ev)
    again = client.post(f"{V1}/sessions/{sid}/events", json=ev)
    assert (first.status_code, again.status_code, again.json()) == (201, 200, None)
    client.patch(f"{V1}/sessions/{sid}", json={"outcome": "rode_it_out"})
    clock.advance(minutes=1)
    client.post(f"{V1}/sessions", json={"entry": "ok_checkin"})

    hist = client.get(f"{V1}/sessions", params={"limit": 1}).json()
    assert hist["items"][0]["kind"] == "ok_checkin" and hist["next_cursor"]
    page = client.get(f"{V1}/sessions", params={"cursor": hist["next_cursor"]}).json()
    assert [i["id"] for i in page["items"]] == [sid]
    assert [b["id"] for b in page["items"][0]["breaks"]] == [brk]
    only = client.get(f"{V1}/sessions", params={"kind": "craving"}).json()
    assert len(only["items"]) == 1
    trend = client.get(f"{V1}/stats/trend", params={"bucket": "day"}).json()
    assert trend["bucket"] == "day" and len(trend["buckets"]) == 90


def test_committed_openapi_spec_is_current() -> None:
    """The Angular client's types come from client/openapi.json; it must not drift."""
    from pathlib import Path

    from typer.testing import CliRunner

    from crest.cli import app

    spec = Path(__file__).resolve().parents[2] / "src" / "client" / "openapi.json"
    result = CliRunner().invoke(app, ["openapi", "--check", str(spec)])
    assert result.exit_code == 0, "run `uv run crest openapi --write ../client/openapi.json`"


def test_history_rejects_a_naive_cursor(client: TestClient) -> None:
    r = client.get(f"{V1}/sessions", params={"cursor": "2026-03-01T10:00:00|abc"})
    assert (r.status_code, r.json()["code"]) == (422, "invalid")
