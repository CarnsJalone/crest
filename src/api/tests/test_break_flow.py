"""The break flow: start locks the wave, extend, Done, re-rate, and the three endings."""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from crest.models.break_run import BreakRun
from crest.models.check_back import CheckBack
from crest.models.enums.break_result import BreakResult
from crest.models.enums.check_back_reason import CheckBackReason
from crest.models.enums.check_back_status import CheckBackStatus
from crest.models.enums.session_entry import SessionEntry
from crest.models.enums.session_outcome import SessionOutcome
from crest.schemas.sessions.break_finish_in import BreakFinishIn
from crest.schemas.sessions.session_start import SessionStart
from crest.schemas.sessions.session_update import SessionUpdate
from crest.schemas.sessions.slip_in import SlipIn
from crest.schemas.sessions.snooze_in import SnoozeIn
from crest.schemas.sessions.still_riding_in import StillRidingIn
from crest.services.breaks import BreakService
from crest.services.errors import BreakActive, Invalid, NoActiveBreak, SessionClosed
from crest.services.sessions import SessionService
from crest.services.stats import StatsService
from tests.conftest import FakeClock, owner_of
from tests.test_api import V1, client  # noqa: F401  (the `client` fixture)
from tests.test_services_sessions import events


@pytest.fixture
def sessions(db: Session, clock: FakeClock) -> SessionService:
    return SessionService(db, clock, user_id=owner_of(db).id)


@pytest.fixture
def breaks(db: Session, clock: FakeClock) -> BreakService:
    return BreakService(db, clock, user_id=owner_of(db).id)


def ride(sessions: SessionService) -> str:
    sid = sessions.start(SessionStart(entry=SessionEntry.CRAVING)).id
    sessions.update(sid, SessionUpdate(swell_id="bored", intensity_start=8))
    return sid


def timers(db: Session, status: CheckBackStatus | None = None) -> list[CheckBack]:
    q = select(CheckBack).where(CheckBack.reason == CheckBackReason.BREAK_TIMER)
    if status is not None:
        q = q.where(CheckBack.status == status)
    return list(db.scalars(q.order_by(CheckBack.created_at)))


# ---- start and the lock --------------------------------------------------------------------


def test_start_creates_a_run_and_a_timer(
    sessions: SessionService, breaks: BreakService, db: Session, clock: FakeClock
) -> None:
    sid = ride(sessions)
    run = breaks.start(sid, "short-walk")
    row = db.get(BreakRun, run.id)
    assert row is not None and row.ends_at == clock() + timedelta(minutes=3)
    [cb] = timers(db, CheckBackStatus.PENDING)
    assert (cb.break_run_id, cb.due_at) == (run.id, run.ends_at)
    assert sessions.get(sid).active_break is not None
    assert events(db, sid)[-1] == "break_started"


def test_a_running_break_refuses_any_other_start(
    sessions: SessionService, breaks: BreakService
) -> None:
    sid = ride(sessions)
    breaks.start(sid, "short-walk")
    for other in ("short-walk", "call-a-friend"):
        with pytest.raises(BreakActive) as e:
            breaks.start(sid, other)
        assert e.value.extra == {"break_id": "short-walk"}


# ---- extend --------------------------------------------------------------------------------


def test_extend_moves_the_end_and_replaces_the_timer(
    sessions: SessionService, breaks: BreakService, db: Session, clock: FakeClock
) -> None:
    sid = ride(sessions)
    run = breaks.start(sid, "short-walk")
    clock.advance(minutes=1)
    out = breaks.extend(sid, 5)
    assert out.ends_at == run.ends_at + timedelta(minutes=5) and out.extended_minutes == 5
    [old, new] = timers(db)
    assert (old.status, new.status) == (CheckBackStatus.RESOLVED, CheckBackStatus.PENDING)
    assert new.due_at == out.ends_at and out.check_back_id == new.id
    assert events(db, sid)[-1] == "break_extended"


def test_extend_after_the_timer_ran_out_counts_from_now(
    sessions: SessionService, breaks: BreakService, clock: FakeClock
) -> None:
    sid = ride(sessions)
    breaks.start(sid, "short-walk")
    clock.advance(minutes=10)
    assert breaks.extend(sid, 3).ends_at == clock() + timedelta(minutes=3)


def test_extend_is_capped_at_120_minutes_from_the_start(
    sessions: SessionService, breaks: BreakService
) -> None:
    sid = ride(sessions)
    breaks.start(sid, "short-walk")  # 3 minutes
    for _ in range(11):
        breaks.extend(sid, 10)  # 113
    with pytest.raises(Invalid):
        breaks.extend(sid, 10)
    breaks.extend(sid, 5)  # 118 still fits


def test_extend_needs_a_running_break(sessions: SessionService, breaks: BreakService) -> None:
    sid = ride(sessions)
    with pytest.raises(NoActiveBreak):
        breaks.extend(sid, 3)


def test_snoozing_a_break_timer_is_extending_the_break(
    sessions: SessionService, breaks: BreakService, db: Session, clock: FakeClock
) -> None:
    sid = ride(sessions)
    run = breaks.start(sid, "short-walk")
    [cb] = timers(db, CheckBackStatus.PENDING)
    fresh = breaks.check_backs.snooze(cb.id, SnoozeIn(minutes=5))
    assert fresh.due_at == run.ends_at + timedelta(minutes=5)
    assert sessions.get(sid).active_break.ends_at == fresh.due_at  # type: ignore[union-attr]
    assert fresh.url == f"/s/{sid}/b/short-walk"


# ---- finish --------------------------------------------------------------------------------


def test_done_resolves_the_timer_and_schedules_a_wave_check_back(
    sessions: SessionService, breaks: BreakService, db: Session, clock: FakeClock
) -> None:
    sid = ride(sessions)
    breaks.start(sid, "short-walk")
    clock.advance(minutes=2)
    breaks.finish(sid, BreakFinishIn())
    assert timers(db, CheckBackStatus.PENDING) == []
    [cb] = breaks.check_backs.pending()
    assert cb.reason is CheckBackReason.WAVE_OPEN
    assert cb.due_at == clock() + timedelta(minutes=20)
    assert cb.url == f"/s/{sid}/close"
    run = db.scalars(select(BreakRun)).one()
    assert run.result is BreakResult.DONE and run.finished_at == clock()
    with pytest.raises(NoActiveBreak):
        breaks.finish(sid, BreakFinishIn())


# ---- the three endings ---------------------------------------------------------------------


def test_still_riding_keeps_the_wave_open_and_rates_the_break_just_finished(
    sessions: SessionService, breaks: BreakService, db: Session, clock: FakeClock
) -> None:
    sid = ride(sessions)
    breaks.start(sid, "short-walk")
    clock.advance(minutes=4)
    breaks.finish(sid, BreakFinishIn())
    out = sessions.still_riding(sid, StillRidingIn(intensity=5))
    assert out.id == sid and out.outcome is None and out.ended_at is None
    assert out.intensity_end is None and out.active_break is None
    [run] = out.break_runs
    assert (run.position, run.intensity_after) == (1, 5)
    assert events(db, sid)[-1] == "intensity_rated"
    [cb] = breaks.check_backs.pending()
    assert cb.reason is CheckBackReason.WAVE_OPEN and cb.session_id == sid
    assert StatsService(db, clock, user=owner_of(db)).summary().waves_ridden_total == 0


def test_a_wave_keeps_its_breaks_in_order(
    sessions: SessionService, breaks: BreakService, db: Session
) -> None:
    sid = ride(sessions)
    breaks.start(sid, "short-walk")
    breaks.finish(sid, BreakFinishIn())
    sessions.still_riding(sid, StillRidingIn(intensity=6))
    breaks.start(sid, "short-walk")  # the same break again is fine
    out = sessions.get(sid)
    assert [(r.position, r.break_id) for r in out.break_runs] == [
        (1, "short-walk"),
        (2, "short-walk"),
    ]
    assert out.active_break is not None and out.active_break.position == 2
    assert [r.finished_at is None for r in out.break_runs] == [False, True]
    assert len(db.scalars(select(BreakRun).where(BreakRun.finished_at.is_(None))).all()) == 1


def test_rode_it_out_with_a_break_still_running_rates_that_break(
    sessions: SessionService, breaks: BreakService
) -> None:
    sid = ride(sessions)
    breaks.start(sid, "short-walk")
    out = sessions.update(
        sid,
        SessionUpdate(outcome=SessionOutcome.RODE_IT_OUT, intensity_end=3),  # type: ignore[arg-type]
    )
    assert [r.intensity_after for r in out.break_runs] == [3]


def test_two_runs_cannot_share_a_position(sessions: SessionService, db: Session) -> None:
    sid = ride(sessions)
    now = sessions.now()
    for _ in range(2):
        db.add(
            BreakRun(
                session_id=sid,
                break_id="short-walk",
                position=1,
                swell_id="bored",
                started_at=now,
                ends_at=now,
                extended_minutes=0,
                finished_at=now,
                result=BreakResult.DONE,
            )
        )
    with pytest.raises(IntegrityError):
        db.flush()
    db.rollback()


def test_still_riding_with_a_break_still_running_finishes_it(
    sessions: SessionService, breaks: BreakService, db: Session
) -> None:
    sid = ride(sessions)
    breaks.start(sid, "short-walk")
    out = sessions.still_riding(sid, StillRidingIn(intensity=4))
    run = db.scalars(select(BreakRun)).one()
    assert run.result is BreakResult.DONE and run.intensity_after == 4
    assert out.active_break is None and timers(db, CheckBackStatus.PENDING) == []
    [cb] = breaks.check_backs.pending()
    assert cb.reason is CheckBackReason.WAVE_OPEN


def test_still_riding_before_any_break_only_logs_the_rating(
    sessions: SessionService, db: Session
) -> None:
    sid = ride(sessions)
    out = sessions.still_riding(sid, StillRidingIn(intensity=3))
    assert out.break_runs == [] and events(db, sid)[-1] == "intensity_rated"


def test_still_riding_needs_an_open_craving_and_a_rating_swell(
    sessions: SessionService,
) -> None:
    done = sessions.start(SessionStart(entry=SessionEntry.OK_CHECKIN))
    with pytest.raises(SessionClosed):
        sessions.still_riding(done.id, StillRidingIn())
    sid = ride(sessions)
    sessions.slip(sid, SlipIn())
    with pytest.raises(SessionClosed):
        sessions.still_riding(sid, StillRidingIn())


def test_changing_swell_between_breaks_keeps_each_runs_swell(
    sessions: SessionService, breaks: BreakService
) -> None:
    sid = ride(sessions)
    breaks.start(sid, "short-walk")
    breaks.finish(sid, BreakFinishIn())
    sessions.update(sid, SessionUpdate(swell_id="stressed"))
    breaks.start(sid, "short-walk")
    assert [r.swell_id for r in sessions.get(sid).break_runs] == ["bored", "stressed"]


def test_rode_it_out_after_two_breaks_rates_the_last_and_the_wave(
    sessions: SessionService, breaks: BreakService, db: Session, clock: FakeClock
) -> None:
    sid = ride(sessions)
    breaks.start(sid, "short-walk")
    breaks.finish(sid, BreakFinishIn())
    sessions.still_riding(sid, StillRidingIn(intensity=6))
    breaks.start(sid, "short-walk")
    breaks.finish(sid, BreakFinishIn())
    out = sessions.update(
        sid,
        SessionUpdate(outcome=SessionOutcome.RODE_IT_OUT, intensity_end=2),  # type: ignore[arg-type]
    )
    assert out.intensity_end == 2
    assert [r.intensity_after for r in out.break_runs] == [6, 2]
    assert StatsService(db, clock, user=owner_of(db)).summary().waves_ridden_total == 1


def test_rode_it_out_and_slipped_finish_a_running_break(
    sessions: SessionService, breaks: BreakService, db: Session
) -> None:
    sid = ride(sessions)
    breaks.start(sid, "short-walk")
    sessions.update(sid, SessionUpdate(outcome=SessionOutcome.RODE_IT_OUT))  # type: ignore[arg-type]
    assert db.scalars(select(BreakRun)).one().result is BreakResult.DONE
    sid2 = ride(sessions)
    breaks.start(sid2, "short-walk")
    sessions.slip(sid2, SlipIn())
    results = [r.result for r in db.scalars(select(BreakRun).order_by(BreakRun.started_at))]
    assert results == [BreakResult.DONE, BreakResult.STOPPED]
    assert timers(db, CheckBackStatus.PENDING) == []


# ---- over HTTP -----------------------------------------------------------------------------


def test_http_the_whole_flow(client: TestClient) -> None:  # noqa: F811
    sid = client.post(f"{V1}/sessions", json={"entry": "craving"}).json()["id"]
    client.patch(f"{V1}/sessions/{sid}", json={"swell_id": "bored", "intensity_start": 7})
    start = client.post(f"{V1}/sessions/{sid}/breaks/short-walk/start")
    assert start.status_code == 201
    locked = client.post(f"{V1}/sessions/{sid}/breaks/call-a-friend/start")
    assert locked.status_code == 409 and locked.json()["code"] == "break_active"
    assert locked.json()["break_id"] == "short-walk"
    ext = client.post(f"{V1}/sessions/{sid}/breaks/active/extend", json={"minutes": 3})
    assert ext.status_code == 200 and ext.json()["extended_minutes"] == 3
    bad = client.post(f"{V1}/sessions/{sid}/breaks/active/extend", json={"minutes": 4})
    assert bad.status_code == 422
    [cb] = client.get(f"{V1}/check-backs/pending").json()
    assert cb["url"] == f"/s/{sid}/b/short-walk"
    assert client.post(f"{V1}/sessions/{sid}/breaks/active/finish").status_code == 204
    r = client.post(f"{V1}/sessions/{sid}/still-riding", json={"intensity": 4})
    assert r.status_code == 200
    same = r.json()
    assert same["id"] == sid and same["outcome"] is None
    assert [(b["position"], b["intensity_after"]) for b in same["break_runs"]] == [(1, 4)]
    assert client.post(f"{V1}/sessions/{sid}/continue").status_code in (404, 405)
    again = client.post(f"{V1}/sessions/{sid}/breaks/short-walk/start")
    assert again.status_code == 201 and again.json()["position"] == 2
    client.post(f"{V1}/sessions/{sid}/breaks/active/finish")
    done = client.patch(f"{V1}/sessions/{sid}", json={"outcome": "rode_it_out", "intensity_end": 2})
    assert done.json()["outcome"] == "rode_it_out"
    nothing = client.post(f"{V1}/sessions/{sid}/breaks/active/extend", json={"minutes": 1})
    assert nothing.status_code == 409
