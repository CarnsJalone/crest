from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from crest import models as m
from crest.models.enums import EventTypeCode as E
from crest.models.enums import SessionEntry, SessionOutcome
from crest.schemas.sessions import (
    EventIn,
    HaltIn,
    NoteIn,
    SessionStart,
    SessionUpdate,
    SlipIn,
)
from crest.services.errors import Conflict, Invalid, NotFound
from crest.services.sessions import SessionService
from tests.conftest import FakeClock

CRAVING, CHECKIN = SessionEntry.CRAVING, SessionEntry.OK_CHECKIN


def _events(db: Session, session_id: str) -> list[str]:
    q = (
        select(m.EventType.code)
        .join(m.SessionEvent, m.SessionEvent.event_type_id == m.EventType.id)
        .where(m.SessionEvent.session_id == session_id)
        .order_by(m.SessionEvent.id)
    )
    return list(db.scalars(q))


def test_checkin_closes_immediately(db: Session, clock: FakeClock) -> None:
    out = SessionService(db, clock).start(SessionStart(entry=CHECKIN))
    assert out.outcome is SessionOutcome.OK and out.ended_at == clock.t
    with pytest.raises(Invalid):
        SessionService(db, clock).start(SessionStart(entry=CHECKIN, intensity_start=3))


def test_new_session_abandons_open_one_but_test_sessions_do_not(
    db: Session, clock: FakeClock
) -> None:
    svc = SessionService(db, clock)
    first = svc.start(SessionStart(entry=CRAVING, intensity_start=7))
    assert _events(db, first.id) == ["intensity_rated"]
    svc.start(SessionStart(entry=CRAVING, is_test=True))
    assert svc.get(first.id).outcome is None
    svc.start(SessionStart(entry=CRAVING))
    assert svc.get(first.id).outcome is SessionOutcome.ABANDONED


def test_open_session_and_check_back(db: Session, clock: FakeClock) -> None:
    svc = SessionService(db, clock)
    assert svc.open().session is None
    s = svc.start(SessionStart(entry=CRAVING))
    assert svc.open().session is not None and not svc.open().check_back_due
    clock.advance(minutes=20)  # example flow: check_back_minutes = 20
    opened = svc.open()
    assert opened.session is not None and opened.session.id == s.id and opened.check_back_due


def test_update_trigger_rating_and_close(db: Session, clock: FakeClock) -> None:
    svc = SessionService(db, clock)
    s = svc.start(SessionStart(entry=CRAVING, intensity_start=8))
    with pytest.raises(Invalid):  # an action, not a trigger
        svc.update(s.id, SessionUpdate(trigger_node_id="halt-check"))
    clock.advance(minutes=15)
    out = svc.update(
        s.id,
        SessionUpdate(trigger_node_id="strong-urge", intensity_end=3, outcome="rode_it_out"),  # type: ignore[arg-type]
    )
    assert (out.trigger_node_id, out.intensity_end, out.outcome) == (
        "strong-urge",
        3,
        SessionOutcome.RODE_IT_OUT,
    )
    assert out.ended_at == clock.t
    assert _events(db, s.id) == ["intensity_rated", "intensity_rated"]
    with pytest.raises(Conflict):
        svc.update(s.id, SessionUpdate(intensity_end=2))
    with pytest.raises(NotFound):
        svc.update("missing", SessionUpdate())


@pytest.mark.parametrize(
    ("event", "error"),
    [
        ({"type": E.NODE_VIEWED}, Invalid),  # needs node_id
        ({"type": E.NODE_VIEWED, "node_id": "nope"}, Invalid),
        ({"type": E.ACTION_CHOSEN, "node_id": "halt-check", "payload": {"x": 1}}, Invalid),
        ({"type": E.TIMER_STARTED, "node_id": "halt-check", "payload": {"seconds": 0}}, Invalid),
        ({"type": E.REASON_VIEWED, "payload": {"reason_id": "nope"}}, Invalid),
    ],
)
def test_event_validation(
    db: Session, clock: FakeClock, event: dict[str, Any], error: type[Exception]
) -> None:
    svc = SessionService(db, clock)
    s = svc.start(SessionStart(entry=CRAVING))
    with pytest.raises(error):
        svc.add_event(s.id, EventIn.model_validate(event))


def test_events_halt_and_notes_are_logged(db: Session, clock: FakeClock) -> None:
    svc = SessionService(db, clock)
    s = svc.start(SessionStart(entry=CRAVING))
    ev = svc.add_event(
        s.id, EventIn(type=E.TIMER_STARTED, node_id="halt-check", payload={"seconds": 60})
    )
    assert ev.type == "timer_started" and ev.payload == {"seconds": 60}
    svc.add_event(s.id, EventIn(type=E.REASON_VIEWED, payload={"reason_id": "values"}))
    halt_id = svc.halt(s.id, HaltIn(tired=True, note="long day"))
    note_id = svc.note(s.id, NoteIn(body="one line", node_id="halt-check"))
    assert db.get(m.HaltCheck, halt_id).tired  # type: ignore[union-attr]
    assert db.get(m.JournalEntry, note_id).body == "one line"  # type: ignore[union-attr]
    assert _events(db, s.id) == ["timer_started", "reason_viewed", "halt_recorded", "note_added"]
    # Journal text never lands in the event log.
    payloads = db.scalars(select(m.SessionEvent.payload).where(m.SessionEvent.session_id == s.id))
    assert all("one line" not in str(p) and "long day" not in str(p) for p in payloads)


def test_events_need_an_open_session(db: Session, clock: FakeClock) -> None:
    svc = SessionService(db, clock)
    done = svc.start(SessionStart(entry=CHECKIN))
    with pytest.raises(Conflict):
        svc.add_event(done.id, EventIn(type=E.NODE_VIEWED, node_id="strong-urge"))


def test_slip_on_session_and_from_anywhere(db: Session, clock: FakeClock) -> None:
    svc = SessionService(db, clock)
    s = svc.start(SessionStart(entry=CRAVING))
    out = svc.slip(s.id, SlipIn(trigger_node_id="strong-urge", next_time_note="call earlier"))
    assert out.outcome is SessionOutcome.SLIPPED
    assert db.get(m.Slip, s.id).next_time_note == "call earlier"  # type: ignore[union-attr]
    assert _events(db, s.id) == ["slip_logged"]
    with pytest.raises(Conflict):
        svc.slip(s.id, SlipIn())
    standalone = svc.slip(None, SlipIn())
    assert standalone.entry is CRAVING and standalone.outcome is SessionOutcome.SLIPPED
    with pytest.raises(Invalid):
        svc.slip(None, SlipIn(skipped_step_node_id="nope"))


def test_failed_slip_writes_nothing(db: Session, clock: FakeClock) -> None:
    svc = SessionService(db, clock)
    open_one = svc.start(SessionStart(entry=CRAVING))
    before = db.scalar(select(func.count()).select_from(m.UrgeSession))
    for bad in (SlipIn(skipped_step_node_id="nope"), SlipIn(trigger_node_id="halt-check")):
        with pytest.raises(Invalid):
            svc.slip(None, bad)
    db.expire_all()
    assert db.scalar(select(func.count()).select_from(m.UrgeSession)) == before
    assert svc.get(open_one.id).outcome is None  # not abandoned by the failed attempt


def test_slip_sets_the_session_trigger(db: Session, clock: FakeClock) -> None:
    out = SessionService(db, clock).slip(None, SlipIn(trigger_node_id="unexpected-cue"))
    assert out.trigger_node_id == "unexpected-cue" and out.outcome is SessionOutcome.SLIPPED


def test_abandoned_sessions_get_an_end_and_payloads_are_strict(
    db: Session, clock: FakeClock
) -> None:
    svc = SessionService(db, clock)
    s = svc.start(SessionStart(entry=CRAVING))
    with pytest.raises(Invalid):
        svc.add_event(
            s.id, EventIn(type=E.TIMER_STARTED, node_id="halt-check", payload={"seconds": "30"})
        )
    clock.advance(minutes=5)
    svc.start(SessionStart(entry=CRAVING))
    assert svc.get(s.id).ended_at == clock.t


def test_clock_stepping_back_never_blocks_a_slip(db: Session, clock: FakeClock) -> None:
    svc = SessionService(db, clock)
    first = svc.start(SessionStart(entry=CHECKIN))
    s = svc.start(SessionStart(entry=CRAVING))
    clock.advance(minutes=-5)
    assert svc.start(SessionStart(entry=CRAVING)).outcome is None  # abandons s without error
    assert svc.get(s.id).ended_at == svc.get(s.id).started_at
    assert svc.slip(None, SlipIn()).outcome is SessionOutcome.SLIPPED
    assert svc.get(first.id).outcome is SessionOutcome.OK


def test_standalone_slip_attaches_to_the_open_craving(db: Session, clock: FakeClock) -> None:
    svc = SessionService(db, clock)
    s = svc.start(SessionStart(entry=CRAVING))
    out = svc.slip(None, SlipIn())
    assert out.id == s.id and out.outcome is SessionOutcome.SLIPPED
