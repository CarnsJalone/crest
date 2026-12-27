"""Next-time notes: saved after a wave, returned by swell, private to their writer.

Every note here is made up for the tests.
"""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from api.conftest import FakeClock, SignedInClient, make_user, owner_of
from crest.main import create_app
from crest.models.base import utcnow
from crest.models.next_time_note import NextTimeNote
from crest.models.session_event import SessionEvent
from crest.models.swell import Swell
from crest.services.users import UserService, claim_orphans
from crest.settings import Settings

V1 = "/api/v1"


@pytest.fixture
def app_client(settings: Settings, clock: FakeClock) -> Iterator[TestClient]:
    app = create_app(settings)
    app.state.clock = clock
    with SignedInClient(app) as c:
        yield c


def wave(c: TestClient, swell: str | None = "bored") -> str:
    sid = c.post(f"{V1}/sessions", json={"entry": "craving"}).json()["id"]
    if swell is not None:
        c.patch(f"{V1}/sessions/{sid}", json={"swell_id": swell})
    return sid


def ridden(c: TestClient, swell: str | None = "bored") -> str:
    sid = wave(c, swell)
    r = c.patch(f"{V1}/sessions/{sid}", json={"outcome": "rode_it_out"})
    assert r.status_code == 200, r.text
    return sid


def save(c: TestClient, sid: str, text: str | None, swell_id: str | None = None):
    return c.put(f"{V1}/sessions/{sid}/note", json={"text": text, "swell_id": swell_id})


def shown(c: TestClient, swell: str = "bored") -> list[str]:
    return [n["text"] for n in c.get(f"{V1}/swells/{swell}/notes").json()["notes"]]


def every(c: TestClient) -> list[dict[str, object]]:
    return c.get(f"{V1}/notes").json()["notes"]


def test_saving_again_edits_the_one_note(app_client: TestClient, clock: FakeClock) -> None:
    sid = ridden(app_client)
    assert app_client.get(f"{V1}/sessions/{sid}/note").json() == {"note": None}
    first = save(app_client, sid, "  fill the kettle  ").json()["note"]
    assert (first["text"], first["swell_id"], first["source"], first["hidden"]) == (
        "fill the kettle",
        "bored",
        "ridden",
        False,
    )
    assert first["swell_name"]
    clock.advance(days=2)
    again = save(app_client, sid, "fill the kettle twice").json()["note"]
    assert (again["id"], again["created_at"]) == (first["id"], first["created_at"])
    assert [n["text"] for n in every(app_client)] == ["fill the kettle twice"]
    assert app_client.get(f"{V1}/sessions/{sid}/note").json()["note"] == again


@pytest.mark.parametrize("blank", ["", "   ", None])
def test_blank_text_deletes_it(app_client: TestClient, blank: str | None) -> None:
    sid = ridden(app_client)
    save(app_client, sid, "open a window")
    assert save(app_client, sid, blank).json() == {"note": None}
    assert every(app_client) == []


def test_only_a_ridden_wave_takes_a_note(app_client: TestClient) -> None:
    sid = wave(app_client)
    r = save(app_client, sid, "too soon")
    assert (r.status_code, r.json()["code"]) == (409, "not_ridden")
    app_client.post(f"{V1}/sessions/{sid}/slip", json={})
    assert save(app_client, sid, "after a slip").status_code == 409
    assert every(app_client) == []


def test_text_is_at_most_2000(app_client: TestClient) -> None:
    sid = ridden(app_client)
    assert save(app_client, sid, "a" * 2001).status_code == 422
    assert save(app_client, sid, f"  {'a' * 2000}  ").status_code == 200


def test_the_waves_swell_wins_over_the_body(app_client: TestClient) -> None:
    sid = ridden(app_client, "bored")
    note = save(app_client, sid, "hum a tune", "stressed").json()["note"]
    assert note["swell_id"] == "bored"
    assert app_client.get(f"{V1}/sessions/{sid}").json()["swell_id"] == "bored"


def test_a_wave_with_no_swell_takes_one_for_the_note_only(app_client: TestClient) -> None:
    sid = ridden(app_client, None)
    note = save(app_client, sid, "stand up").json()["note"]
    assert (note["swell_id"], note["swell_name"]) == (None, None)
    assert save(app_client, sid, "stand up", "nope").status_code == 422
    note = save(app_client, sid, "stand up", "stressed").json()["note"]
    assert note["swell_id"] == "stressed"
    assert app_client.get(f"{V1}/sessions/{sid}").json()["swell_id"] is None
    assert shown(app_client, "stressed") == ["stand up"]


def test_leaving_the_swell_out_keeps_it_and_null_clears_it(app_client: TestClient) -> None:
    sid = ridden(app_client, None)
    save(app_client, sid, "stand up", "stressed")
    url = f"{V1}/sessions/{sid}/note"
    kept = app_client.put(url, json={"text": "stand up tall"}).json()["note"]
    assert (kept["text"], kept["swell_id"]) == ("stand up tall", "stressed")
    cleared = app_client.put(url, json={"text": "stand up tall", "swell_id": None}).json()["note"]
    assert cleared["swell_id"] is None


def test_the_newest_three_show_for_their_swell(app_client: TestClient, clock: FakeClock) -> None:
    for n in range(4):
        clock.advance(days=1)
        save(app_client, ridden(app_client), f"idea {n}")
    clock.advance(minutes=1)
    save(app_client, ridden(app_client, "stressed"), "elsewhere")
    assert shown(app_client) == ["idea 3", "idea 2", "idea 1"]
    newest = next(n for n in every(app_client) if n["text"] == "idea 3")
    app_client.patch(f"{V1}/notes/{newest['id']}", json={"hidden": True})
    assert shown(app_client) == ["idea 2", "idea 1", "idea 0"]
    assert [n["text"] for n in every(app_client)][:2] == ["elsewhere", "idea 3"]
    assert shown(app_client, "no-such-swell") == []


def test_editing_and_deleting(app_client: TestClient) -> None:
    note = save(app_client, ridden(app_client), "water the plant").json()["note"]
    url = f"{V1}/notes/{note['id']}"
    changed = app_client.patch(url, json={"text": " water both plants ", "hidden": True}).json()
    assert (changed["text"], changed["hidden"], changed["created_at"]) == (
        "water both plants",
        True,
        note["created_at"],
    )
    assert app_client.patch(url, json={"text": "  "}).status_code == 422
    assert app_client.patch(url, json={"hidden": False}).json()["text"] == "water both plants"
    assert app_client.delete(url).status_code == 204
    assert app_client.delete(url).status_code == 404
    assert app_client.patch(url, json={"hidden": True}).status_code == 404


def test_an_archived_swell_keeps_its_name(app_client: TestClient) -> None:
    save(app_client, ridden(app_client), "find a song")
    with app_client.app.state.session_factory() as db:  # type: ignore[attr-defined]
        swell = db.get(Swell, "bored")
        assert swell is not None
        name, swell.archived_at = swell.name, utcnow()
        db.commit()
    assert every(app_client)[0]["swell_name"] == name


def test_another_person_sees_nothing(app_client: TestClient) -> None:
    sid = ridden(app_client)
    note = save(app_client, sid, "mine alone").json()["note"]
    jo = make_user(app_client, "jo")
    assert every(jo) == [] and shown(jo) == []
    for r in (
        jo.get(f"{V1}/sessions/{sid}/note"),
        save(jo, sid, "not yours"),
        jo.patch(f"{V1}/notes/{note['id']}", json={"hidden": True}),
        jo.delete(f"{V1}/notes/{note['id']}"),
    ):
        assert (r.status_code, r.json()["code"]) == (404, "not_found"), r.text
    assert shown(app_client) == ["mine alone"]


def test_note_text_is_in_no_event_stat_or_history(app_client: TestClient) -> None:
    secret = "purple teapot"
    note = save(app_client, ridden(app_client), secret).json()["note"]
    app_client.post(f"{V1}/slips", json={"next_time_note": secret, "swell_id": "bored"})
    app_client.patch(f"{V1}/notes/{note['id']}", json={"hidden": True})
    with app_client.app.state.session_factory() as db:  # type: ignore[attr-defined]
        events = db.scalars(select(SessionEvent)).all()
        assert events and all(secret not in str(e.payload) for e in events)
    for path in ("/sessions", "/stats/summary", "/stats/swells", "/sessions/open"):
        assert secret not in app_client.get(V1 + path).text, path


def _stored(db: Session, user_id: str | None, session_id: str) -> None:
    db.add(
        NextTimeNote(
            user_id=user_id, session_id=session_id, text="old idea", source="slip", hidden=False
        )
    )
    db.commit()


def test_deleting_a_user_removes_their_notes(app_client: TestClient) -> None:
    jo = make_user(app_client, "jo")
    save(jo, ridden(jo), "gone with me")
    users = app_client.get(f"{V1}/users").json()
    jo_id = next(u["id"] for u in users if u["username"] == "jo")
    assert app_client.delete(f"{V1}/users/{jo_id}").status_code == 204
    with app_client.app.state.session_factory() as db:  # type: ignore[attr-defined]
        assert db.scalars(select(NextTimeNote)).all() == []


def test_the_first_admin_claims_old_notes(app_client: TestClient) -> None:
    sid = wave(app_client)
    with app_client.app.state.session_factory() as db:  # type: ignore[attr-defined]
        _stored(db, None, sid)
        owner = owner_of(db)
        claim_orphans(db, owner.id)
        db.commit()
        assert db.scalars(select(NextTimeNote.user_id)).all() == [owner.id]
        assert UserService(db).get(owner.id)
