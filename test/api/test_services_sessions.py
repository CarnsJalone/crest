import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from api.conftest import FakeClock, owner_of
from crest.models.enums.note_source import NoteSource
from crest.models.enums.session_entry import SessionEntry
from crest.models.enums.session_outcome import SessionOutcome
from crest.models.event_type import EventType
from crest.models.next_time_note import NextTimeNote
from crest.models.session_event import SessionEvent
from crest.models.slip import Slip
from crest.models.urge_session import UrgeSession
from crest.schemas.sessions.event_in import EventIn
from crest.schemas.sessions.session_start import SessionStart
from crest.schemas.sessions.session_update import SessionUpdate
from crest.schemas.sessions.slip_in import SlipIn
from crest.services.errors import Conflict, Invalid, NotFound
from crest.services.sessions import SessionService

CRAVING = SessionStart(entry=SessionEntry.CRAVING)


def events(db: Session, sid: str) -> list[str]:
    q = (
        select(EventType.code)
        .join(SessionEvent, SessionEvent.event_type_id == EventType.id)
        .where(SessionEvent.session_id == sid)
        .order_by(SessionEvent.id)
    )
    return list(db.scalars(q))


@pytest.fixture
def sessions(db: Session, clock: FakeClock) -> SessionService:
    return SessionService(db, clock, user_id=owner_of(db).id)


def ride(sessions: SessionService, swell: str = "bored") -> str:
    sid = sessions.start(CRAVING).id
    sessions.update(sid, SessionUpdate(swell_id=swell))
    return sid


def view(break_id: str) -> EventIn:
    return EventIn(type="break_viewed", break_id=break_id)  # type: ignore[arg-type]


def test_checkin_closes_immediately(sessions: SessionService) -> None:
    s = sessions.start(SessionStart(entry=SessionEntry.OK_CHECKIN))
    assert s.outcome is SessionOutcome.OK and s.ended_at is not None
    with pytest.raises(Invalid):
        sessions.start(SessionStart(entry=SessionEntry.OK_CHECKIN, intensity_start=3))


def test_full_craving_flow(sessions: SessionService, db: Session, clock: FakeClock) -> None:
    sid = sessions.start(CRAVING).id
    s = sessions.update(sid, SessionUpdate(swell_id="bored", intensity_start=7))
    assert (s.swell_id, s.intensity_start) == ("bored", 7)
    sessions.add_event(sid, view("short-walk"))
    sessions.add_event(sid, EventIn(type="principle_viewed", principle_id="urges-pass"))  # type: ignore[arg-type]
    clock.advance(minutes=9)
    done = sessions.update(sid, SessionUpdate(intensity_end=3, outcome=SessionOutcome.RODE_IT_OUT))
    assert done.outcome is SessionOutcome.RODE_IT_OUT and done.intensity_end == 3
    assert events(db, sid) == [
        "swell_chosen",
        "intensity_rated",
        "break_viewed",
        "principle_viewed",
        "intensity_rated",
    ]
    with pytest.raises(Conflict):
        sessions.update(sid, SessionUpdate(intensity_end=1))


def test_choosing_the_same_swell_twice_logs_once(sessions: SessionService, db: Session) -> None:
    sid = ride(sessions)
    sessions.update(sid, SessionUpdate(swell_id="bored"))
    assert events(db, sid) == ["swell_chosen"]
    sessions.update(sid, SessionUpdate(swell_id="stressed"))
    assert events(db, sid) == ["swell_chosen", "swell_chosen"]


def test_unknown_swell_rejected(sessions: SessionService) -> None:
    sid = sessions.start(CRAVING).id
    with pytest.raises(Invalid):
        sessions.update(sid, SessionUpdate(swell_id="short-walk"))  # a break, not a swell


def test_intensity_is_refused_when_the_swell_turns_it_off(sessions: SessionService) -> None:
    sid = ride(sessions, "caught-off-guard")
    for bad in (SessionUpdate(intensity_start=5), SessionUpdate(intensity_end=2)):
        with pytest.raises(Invalid, match="intensity"):
            sessions.update(sid, bad)
    assert (
        sessions.update(sid, SessionUpdate(outcome=SessionOutcome.RODE_IT_OUT)).intensity_end
        is None
    )


def test_break_events_need_a_swell_that_offers_the_break(sessions: SessionService) -> None:
    sid = sessions.start(CRAVING).id
    with pytest.raises(Invalid, match="choose a swell"):
        sessions.add_event(sid, view("short-walk"))
    sessions.update(sid, SessionUpdate(swell_id="bored"))
    with pytest.raises(Invalid, match="not offered"):
        sessions.add_event(sid, view("cold-water"))  # exists, but not under "bored"
    ev = sessions.add_event(sid, view("short-walk"))
    assert ev is not None and ev.swell_id == "bored" and ev.break_id == "short-walk"


def test_event_payload_and_reference_rules(sessions: SessionService) -> None:
    sid = ride(sessions)
    pick = EventIn(type="random_pick", break_id="short-walk", payload={"candidates": 4})  # type: ignore[arg-type]
    ev = sessions.add_event(sid, pick)
    assert ev is not None and ev.payload == {"candidates": 4}
    bad: list[EventIn] = [
        EventIn(type="random_pick", break_id="short-walk"),  # type: ignore[arg-type]
        EventIn(type="break_viewed"),  # type: ignore[arg-type]
        EventIn(type="break_viewed", break_id="short-walk", payload={"x": 1}),  # type: ignore[arg-type]
        EventIn(type="break_viewed", break_id="short-walk", principle_id="urges-pass"),  # type: ignore[arg-type]
        EventIn(type="principle_viewed", principle_id="ghost"),  # type: ignore[arg-type]
        EventIn(type="principle_viewed", break_id="short-walk"),  # type: ignore[arg-type]
    ]
    for item in bad:
        with pytest.raises(Invalid):
            sessions.add_event(sid, item)


def test_once_skips_repeats_of_the_latest_event(sessions: SessionService, db: Session) -> None:
    sid = ride(sessions)
    once = lambda b: view(b).model_copy(update={"once": True})  # noqa: E731
    assert sessions.add_event(sid, once("short-walk")) is not None
    assert sessions.add_event(sid, once("short-walk")) is None  # a reload
    assert sessions.add_event(sid, once("call-a-friend")) is not None
    assert sessions.add_event(sid, once("short-walk")) is not None  # a real revisit
    assert events(db, sid).count("break_viewed") == 3
    assert sessions.add_event(sid, view("short-walk")) is not None  # without once: always logs


def test_a_new_session_abandons_the_open_one(sessions: SessionService) -> None:
    first = sessions.start(CRAVING).id
    second = sessions.start(CRAVING).id
    assert sessions.get(first).outcome is SessionOutcome.ABANDONED
    assert sessions.open().session is not None and sessions.open().session.id == second  # type: ignore[union-attr]


def test_check_back_is_due_after_the_configured_minutes(
    sessions: SessionService, clock: FakeClock
) -> None:
    sessions.start(CRAVING)
    assert not sessions.open().check_back_due
    clock.advance(minutes=19)
    assert not sessions.open().check_back_due
    clock.advance(minutes=1)  # the example config says 20
    assert sessions.open().check_back_due


def test_slip_on_the_open_session(sessions: SessionService, db: Session) -> None:
    sid = ride(sessions)
    out = sessions.slip(None, SlipIn(swell_id="stressed", next_time_note="call earlier"))
    assert out.id == sid and out.outcome is SessionOutcome.SLIPPED and out.swell_id == "bored"
    slip = db.get(Slip, sid)
    assert slip is not None and slip.swell_id == "stressed"
    note = db.scalars(select(NextTimeNote)).one()
    assert (note.session_id, note.swell_id, note.text, note.source) == (
        sid,
        "stressed",
        "call earlier",
        NoteSource.SLIP,
    )
    assert events(db, sid)[-1] == "slip_logged"


def test_standalone_slip_makes_its_own_session(sessions: SessionService, db: Session) -> None:
    out = sessions.slip(None, SlipIn(swell_id="late-night"))
    assert out.entry is SessionEntry.CRAVING and out.swell_id == "late-night"
    assert events(db, out.id) == ["slip_logged"]


@pytest.mark.parametrize(
    ("swell", "expected"), [(None, "bored"), ("stressed", "stressed")], ids=["waves", "named"]
)
def test_a_slip_note_takes_the_slips_swell_else_the_waves(
    sessions: SessionService, db: Session, swell: str | None, expected: str
) -> None:
    ride(sessions)
    sessions.slip(None, SlipIn(swell_id=swell, next_time_note="  step outside  "))
    note = db.scalars(select(NextTimeNote)).one()
    assert (note.swell_id, note.text) == (expected, "step outside")


def test_a_slip_on_a_new_wave_with_no_swell_keeps_its_note(
    sessions: SessionService, db: Session
) -> None:
    out = sessions.slip(None, SlipIn(next_time_note="drink some water"))
    note = db.scalars(select(NextTimeNote)).one()
    assert (note.session_id, note.swell_id) == (out.id, None)


def test_a_blank_slip_note_writes_nothing(sessions: SessionService, db: Session) -> None:
    sessions.slip(None, SlipIn(swell_id="bored", next_time_note="   "))
    assert db.scalars(select(NextTimeNote)).all() == []


def test_bad_slip_writes_nothing(sessions: SessionService, db: Session) -> None:
    with pytest.raises(Invalid):
        sessions.slip(None, SlipIn(swell_id="ghost"))
    assert db.scalars(select(UrgeSession)).all() == []
    checkin = sessions.start(SessionStart(entry=SessionEntry.OK_CHECKIN)).id
    with pytest.raises(Conflict):
        sessions.slip(checkin, SlipIn())
    with pytest.raises(NotFound):
        sessions.slip("00000000-0000-0000-0000-000000000000", SlipIn())


def test_backwards_clock_cannot_break_the_end_constraint(
    sessions: SessionService, clock: FakeClock
) -> None:
    sid = sessions.start(CRAVING).id
    clock.advance(minutes=-5)
    done = sessions.update(sid, SessionUpdate(outcome=SessionOutcome.RODE_IT_OUT))
    assert done.ended_at is not None and done.ended_at >= done.started_at
