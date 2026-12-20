import random
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from crest.main import create_app
from crest.settings import Settings
from tests.conftest import FakeClock

V1 = "/api/v1"
EXPECTED_PATHS = {
    "/profile",
    "/greeting",
    "/reasons",
    "/flow/tree",
    "/flow/nodes/{node_id}",
    "/flow/nodes/{node_id}/random",
    "/flow/schema",
    "/flow/validate",
    "/sessions",
    "/sessions/open",
    "/sessions/{session_id}",
    "/sessions/{session_id}/events",
    "/sessions/{session_id}/halt",
    "/sessions/{session_id}/notes",
    "/sessions/{session_id}/slip",
    "/slips",
    "/rules",
    "/rules/{rule_id}/status",
    "/counters/{counter}/marks",
    *(
        f"/stats/{s}"
        for s in ("summary", "heatmap", "hourly", "crest", "triggers", "actions", "halt")
    ),
}


@pytest.fixture
def client(settings: Settings, clock: FakeClock) -> Iterator[TestClient]:
    app = create_app(settings)
    app.state.clock, app.state.rng = clock, random.Random(3)
    with TestClient(app) as c:
        yield c


def test_openapi_covers_the_whole_api(client: TestClient) -> None:
    paths = set(client.get("/api/openapi.json").json()["paths"])
    assert {V1 + p for p in EXPECTED_PATHS} <= paths


def test_craving_journey(client: TestClient, clock: FakeClock) -> None:
    assert "friend" in client.get(f"{V1}/greeting").json()["text"]
    triggers = client.get(f"{V1}/flow/tree").json()["triggers"]
    assert triggers[0]["id"] == "strong-urge"

    r = client.post(f"{V1}/sessions", json={"entry": "craving", "intensity_start": 7})
    assert r.status_code == 201
    sid = r.json()["id"]
    assert client.get(f"{V1}/sessions/open").json()["session"]["id"] == sid

    pick = client.get(f"{V1}/flow/nodes/strong-urge/random").json()
    ev = client.post(
        f"{V1}/sessions/{sid}/events",
        json={"type": "random_pick", "node_id": pick["action"]["id"], "payload": {"candidates": 6}},
    )
    assert ev.status_code == 201 and ev.json()["type"] == "random_pick"
    assert client.post(f"{V1}/sessions/{sid}/halt", json={"hungry": True}).status_code == 201
    assert client.post(f"{V1}/sessions/{sid}/notes", json={"body": "ok"}).status_code == 201

    clock.advance(minutes=15)
    done = client.patch(
        f"{V1}/sessions/{sid}",
        json={"trigger_node_id": "strong-urge", "intensity_end": 2, "outcome": "rode_it_out"},
    )
    assert done.json()["outcome"] == "rode_it_out"
    summary = client.get(f"{V1}/stats/summary").json()
    assert summary["waves_ridden_total"] == 1 and summary["avg_intensity_drop"] == 5.0


def test_error_statuses(client: TestClient) -> None:
    assert client.get(f"{V1}/sessions/missing").status_code == 404
    assert client.get(f"{V1}/flow/nodes/nope").status_code == 404
    checkin = client.post(f"{V1}/sessions", json={"entry": "ok_checkin"}).json()
    r = client.post(f"{V1}/sessions/{checkin['id']}/events", json={"type": "node_viewed"})
    assert r.status_code == 409
    bad = client.patch(f"{V1}/sessions/{checkin['id']}", json={"outcome": "abandoned"})
    assert bad.status_code == 422
    assert (
        client.post(f"{V1}/sessions", json={"entry": "craving", "intensity_start": 11}).status_code
        == 422
    )


def test_rules_slips_and_validation(client: TestClient, clock: FakeClock) -> None:
    assert client.post(f"{V1}/counters/marked-day/marks", json={}).status_code == 201
    clock.advance(days=1)
    st = client.get(f"{V1}/rules/interval-rule/status").json()
    assert (st["days_since"], st["allowed"]) == (1, False)
    assert client.post(f"{V1}/counters/Bad_Name/marks", json={}).status_code == 422

    slip = client.post(f"{V1}/slips", json={"next_time_note": "text a friend"})
    assert slip.status_code == 201 and slip.json()["outcome"] == "slipped"

    v = client.post(f"{V1}/flow/validate", json={"version": 1}).json()
    assert not v["valid"] and v["errors"]
    assert client.get(f"{V1}/flow/schema").json()["title"] == "crest flow"
    heat = client.get(f"{V1}/stats/heatmap", params={"days": 7}).json()
    assert len(heat["days"]) == 7
