from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from crest.models.break_ import Break
from crest.models.check_back import CheckBack
from crest.models.enums.break_type import BreakType
from crest.models.enums.check_back_reason import CheckBackReason
from crest.models.enums.check_back_status import CheckBackStatus
from crest.models.enums.session_entry import SessionEntry
from crest.schemas.sessions.session_start import SessionStart
from crest.schemas.sessions.session_update import SessionUpdate
from crest.schemas.sessions.slip_in import SlipIn
from crest.schemas.sessions.snooze_in import SnoozeIn
from crest.services.breaks import BreakService
from crest.services.config import ConfigService
from crest.services.errors import Conflict, Invalid, NotFound
from crest.services.sessions import SessionService
from tests.conftest import FakeClock, owner_of
from tests.test_api import V1, client  # noqa: F401  (the `client` fixture)

CRAVING = SessionStart(entry=SessionEntry.CRAVING)


@pytest.fixture
def sessions(db: Session, clock: FakeClock) -> SessionService:
    return SessionService(db, clock, user_id=owner_of(db).id)


@pytest.fixture
def breaks(db: Session, clock: FakeClock) -> BreakService:
    return BreakService(db, clock, user_id=owner_of(db).id)


def timed_break(db: Session) -> str:
    return next(
        b.id
        for b in db.scalars(select(Break))
        if b.type is BreakType.BACKGROUND_TASK and b.id == "short-walk"
    )


def ride(sessions: SessionService) -> str:
    sid = sessions.start(CRAVING).id
    sessions.update(sid, SessionUpdate(swell_id="bored"))
    return sid


def test_a_wave_asks_to_be_checked_on_after_the_check_back_time(
    sessions: SessionService, clock: FakeClock
) -> None:
    sid = ride(sessions)
    [cb] = sessions.check_backs.pending()
    assert (cb.session_id, cb.reason) == (sid, CheckBackReason.WAVE_OPEN)
    assert cb.due_at == clock() + timedelta(minutes=20)  # the example config's check_back_minutes
    assert cb.url == f"/s/{sid}/close"
    assert sessions.open().check_back_due is False
    clock.advance(minutes=20)
    assert sessions.open().check_back_due is True


def test_a_checkin_and_a_test_session_ask_nothing(sessions: SessionService) -> None:
    sessions.start(SessionStart(entry=SessionEntry.OK_CHECKIN))
    sessions.start(SessionStart(entry=SessionEntry.CRAVING, is_test=True))
    assert sessions.check_backs.pending() == []


def test_starting_a_break_makes_its_timer_the_only_question(
    sessions: SessionService, breaks: BreakService, db: Session, clock: FakeClock
) -> None:
    sid = ride(sessions)
    run = breaks.start(sid, timed_break(db))
    assert run.ends_at == clock() + timedelta(minutes=3)
    [cb] = sessions.check_backs.pending()
    assert (cb.reason, cb.due_at, cb.break_id) == (
        CheckBackReason.BREAK_TIMER,
        run.ends_at,
        "short-walk",
    )
    assert cb.url == f"/s/{sid}/b/short-walk"
    assert run.check_back_id == cb.id
    cancelled = db.scalars(select(CheckBack.status)).all()
    assert CheckBackStatus.CANCELLED in cancelled  # the wave check-back stepped aside


def test_a_guided_break_is_timed_too(
    sessions: SessionService, breaks: BreakService, db: Session, clock: FakeClock
) -> None:
    sid = ride(sessions)
    guided = next(
        b.id
        for b in ConfigService(db).swell("bored").breaks
        if b.type is BreakType.GUIDED_INSTRUCTIONS
    )
    run = breaks.start(sid, guided)
    [cb] = sessions.check_backs.pending()
    assert cb.reason is CheckBackReason.BREAK_TIMER and cb.due_at == run.ends_at


def test_closing_the_wave_resolves_them(sessions: SessionService, db: Session) -> None:
    sid = ride(sessions)
    breaks = BreakService(db, sessions.now, user_id=owner_of(db).id)
    breaks.start(sid, timed_break(db))
    assert len(sessions.check_backs.pending()) == 1
    sessions.update(sid, SessionUpdate(outcome="rode_it_out"))  # type: ignore[arg-type]
    assert sessions.check_backs.pending() == []
    statuses = set(db.scalars(select(CheckBack.status)))
    # Starting the break cancelled the wave's own check-back; closing resolved the timer.
    assert statuses == {CheckBackStatus.RESOLVED, CheckBackStatus.CANCELLED}


def test_a_slip_and_an_abandoned_wave_resolve_them_too(sessions: SessionService) -> None:
    sid = ride(sessions)
    sessions.slip(sid, SlipIn())
    assert sessions.check_backs.pending() == []
    ride(sessions)
    sessions.start(CRAVING)  # starting another abandons the open one
    [only] = sessions.check_backs.pending()
    assert only.session_id != sid


def test_seen_is_remembered_and_safe_to_repeat(
    sessions: SessionService, db: Session, clock: FakeClock
) -> None:
    ride(sessions)
    [cb] = sessions.check_backs.pending()
    clock.advance(minutes=21)
    sessions.check_backs.seen(cb.id)
    clock.advance(minutes=5)
    sessions.check_backs.seen(cb.id)
    row = db.get(CheckBack, cb.id)
    assert row is not None and row.seen_at == clock() - timedelta(minutes=5)
    with pytest.raises(NotFound):
        sessions.check_backs.seen("nope")


def test_snooze_asks_again_later_up_to_three_times(
    sessions: SessionService, clock: FakeClock
) -> None:
    ride(sessions)
    [cb] = sessions.check_backs.pending()
    for n in (1, 2, 3):
        fresh = sessions.check_backs.snooze(cb.id, SnoozeIn(minutes=5))
        assert fresh.snoozes == n and fresh.due_at == clock() + timedelta(minutes=5)
        assert fresh.can_snooze is (n < 3)
        assert [c.id for c in sessions.check_backs.pending()] == [fresh.id]  # the old one is done
        with pytest.raises(Conflict):
            sessions.check_backs.snooze(cb.id, SnoozeIn())  # already answered
        cb = fresh
    with pytest.raises(Invalid):
        sessions.check_backs.snooze(cb.id, SnoozeIn())


def test_cannot_snooze_a_closed_wave(sessions: SessionService) -> None:
    sid = ride(sessions)
    [cb] = sessions.check_backs.pending()
    sessions.update(sid, SessionUpdate(outcome="rode_it_out"))  # type: ignore[arg-type]
    with pytest.raises(Conflict):
        sessions.check_backs.snooze(cb.id, SnoozeIn())


def test_http(client: TestClient) -> None:  # noqa: F811
    sid = client.post(f"{V1}/sessions", json={"entry": "craving"}).json()["id"]
    [cb] = client.get(f"{V1}/check-backs/pending").json()
    assert cb["session_id"] == sid and cb["reason"] == "wave_open" and cb["can_snooze"]
    assert client.post(f"{V1}/check-backs/{cb['id']}/seen").status_code == 200
    r = client.post(f"{V1}/check-backs/{cb['id']}/snooze", json={"minutes": 10})
    assert r.status_code == 200 and r.json()["snoozes"] == 1
    assert client.post(f"{V1}/check-backs/{cb['id']}/snooze", json={}).status_code == 409
    bad = client.post(f"{V1}/check-backs/{r.json()['id']}/snooze", json={"minutes": 7})
    assert bad.status_code == 422
    assert client.post(f"{V1}/check-backs/nope/seen").status_code == 404
    client.patch(f"{V1}/sessions/{sid}", json={"outcome": "rode_it_out"})
    assert client.get(f"{V1}/check-backs/pending").json() == []
