""" "I'm about to capsize": a random break at once, the questions afterwards."""

# ruff: noqa: F811  (fixtures imported from other test modules)

import random
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from api.conftest import FIXTURE, FakeClock, owner_of, put
from api.test_api import V1, client  # noqa: F401  (the `client` fixture)
from api.test_services_sessions import events
from crest.config.sync import sync_config
from crest.config.validator import validate_dir
from crest.models.break_run import BreakRun
from crest.models.check_back import CheckBack
from crest.models.enums.break_pick import BreakPick
from crest.models.enums.break_result import BreakResult
from crest.models.enums.check_back_reason import CheckBackReason
from crest.models.enums.check_back_status import CheckBackStatus
from crest.models.enums.event_type_code import EventTypeCode
from crest.models.enums.session_entry import SessionEntry
from crest.models.enums.session_outcome import SessionOutcome
from crest.models.event_type import EventType
from crest.models.session_event import SessionEvent
from crest.schemas.sessions.break_finish_in import BreakFinishIn
from crest.schemas.sessions.event_in import EventIn
from crest.schemas.sessions.session_start import SessionStart
from crest.schemas.sessions.session_update import SessionUpdate
from crest.schemas.sessions.slip_in import SlipIn
from crest.schemas.sessions.still_riding_in import StillRidingIn
from crest.services.breaks import BreakService
from crest.services.errors import Invalid, NoActiveBreak, SessionClosed
from crest.services.sessions import SessionService
from crest.services.stats import StatsService

RODE = SessionOutcome.RODE_IT_OUT


@pytest.fixture
def rng() -> random.Random:
    return random.Random(3)


@pytest.fixture
def sessions(db: Session, clock: FakeClock, rng: random.Random) -> SessionService:
    return SessionService(db, clock, rng, user_id=owner_of(db).id)


@pytest.fixture
def breaks(db: Session, clock: FakeClock, rng: random.Random) -> BreakService:
    return BreakService(db, clock, rng, user_id=owner_of(db).id)


def pending(db: Session) -> list[CheckBack]:
    return list(db.scalars(select(CheckBack).where(CheckBack.status == CheckBackStatus.PENDING)))


def wave(sessions: SessionService, swell: str = "bored", rating: int | None = 8) -> str:
    sid = sessions.start(SessionStart(entry=SessionEntry.CRAVING)).id
    sessions.update(sid, SessionUpdate(swell_id=swell, intensity_start=rating))
    return sid


def capsized_and_done(sessions: SessionService, breaks: BreakService) -> str:
    sid = sessions.capsize(None).id
    breaks.finish(sid, BreakFinishIn())
    return sid


# ---- starting ----------------------------------------------------------------------------------


def test_capsize_starts_a_wave_and_a_random_break_with_nothing_asked(
    sessions: SessionService, db: Session
) -> None:
    out = sessions.capsize(None)
    assert (out.entry, out.swell_id, out.intensity_start) == (SessionEntry.CRAVING, None, None)
    run = out.active_break
    assert run is not None and [r.id for r in out.break_runs] == [run.id]
    assert (run.pick, run.swell_id, run.intensity_before) == (BreakPick.CAPSIZE, None, None)
    assert run.can_swap
    assert [c.reason for c in pending(db)] == [CheckBackReason.BREAK_TIMER]
    started = db.scalars(
        select(SessionEvent.payload)
        .join(EventType)
        .where(EventType.code == EventTypeCode.BREAK_STARTED.value)
    ).one()
    assert started is not None and started["pick"] == "capsize"


def test_capsize_adds_a_break_to_the_open_wave(
    sessions: SessionService, breaks: BreakService
) -> None:
    sid = wave(sessions)
    breaks.start(sid, "short-walk")
    breaks.finish(sid, BreakFinishIn())
    out = sessions.capsize(None)
    assert out.id == sid and out.outcome is None
    assert [r.position for r in out.break_runs] == [1, 2]
    assert out.active_break is not None and out.active_break.swell_id == "bored"
    assert out.active_break.break_id != "short-walk"


def test_a_double_tap_is_one_run(sessions: SessionService) -> None:
    first = sessions.capsize(None)
    second = sessions.capsize(None)
    assert second.active_break is not None and first.active_break is not None
    assert (second.id, second.active_break.id) == (first.id, first.active_break.id)
    assert len(second.break_runs) == 1


def test_capsize_during_a_chosen_break_stops_it(
    sessions: SessionService, breaks: BreakService
) -> None:
    sid = wave(sessions)
    breaks.start(sid, "short-walk")
    out = sessions.capsize(sid)
    first, second = out.break_runs
    assert first.result is BreakResult.STOPPED
    assert out.active_break is not None and out.active_break.id == second.id


def test_the_pick_can_be_a_break_the_swell_does_not_offer(db: Session, clock: FakeClock) -> None:
    offered = {"short-walk", "call-a-friend", "tidy-one-thing", "hunger-check"}
    picked = set()
    for seed in range(20):
        svc = SessionService(db, clock, random.Random(seed), user_id=owner_of(db).id)
        sid = wave(svc)
        run = svc.capsize(sid).active_break
        assert run is not None
        picked.add(run.break_id)
    assert picked - offered


def test_capsize_is_refused_on_a_closed_wave(sessions: SessionService) -> None:
    sid = wave(sessions)
    sessions.update(sid, SessionUpdate(outcome=RODE))  # type: ignore[arg-type]
    with pytest.raises(SessionClosed):
        sessions.capsize(sid)


# ---- swapping ----------------------------------------------------------------------------------


def test_swap_skips_the_break_and_starts_a_fresh_timer(
    sessions: SessionService, breaks: BreakService, db: Session, clock: FakeClock
) -> None:
    out = sessions.capsize(None)
    old = out.active_break
    assert old is not None
    clock.advance(minutes=1)
    new = breaks.swap(out.id)
    assert new.break_id != old.break_id and new.started_at == clock()
    assert new.ends_at - new.started_at == old.ends_at - old.started_at
    first, _ = sessions.get(out.id).break_runs
    assert first.result is BreakResult.SKIPPED
    [timer] = pending(db)
    assert timer.break_run_id == new.id


def test_swapping_past_the_whole_library_never_repeats_the_break_just_left(
    sessions: SessionService, breaks: BreakService
) -> None:
    out = sessions.capsize(None)
    assert out.active_break is not None
    last = out.active_break.break_id
    for _ in range(20):
        fresh = breaks.swap(out.id)
        assert fresh.break_id != last
        last = fresh.break_id


def test_swap_needs_a_running_capsize_break(sessions: SessionService, breaks: BreakService) -> None:
    sid = wave(sessions)
    with pytest.raises(NoActiveBreak):
        breaks.swap(sid)
    breaks.start(sid, "short-walk")
    with pytest.raises(Invalid):
        breaks.swap(sid)
    sessions.update(sid, SessionUpdate(outcome=RODE))  # type: ignore[arg-type]
    with pytest.raises(SessionClosed):
        breaks.swap(sid)


def test_a_library_with_one_break_cannot_swap(
    db: Session, clock: FakeClock, tmp_path: Path
) -> None:
    lib = tmp_path / "one"
    shutil.copytree(
        FIXTURE, lib, ignore=shutil.ignore_patterns("*.break.*", "*.swell.*", "*.principle.*")
    )
    put(lib, "break", "breathe", {"name": "Breathe", "type": "background-task"})
    put(lib, "swell", "any", {"name": "Anything", "breaks": [{"id": "breathe"}]})
    sync_config(db, validate_dir(lib))
    db.commit()
    user = owner_of(db).id
    svc = SessionService(db, clock, user_id=user)
    out = svc.capsize(None)
    assert out.active_break is not None and not out.active_break.can_swap
    with pytest.raises(Invalid):
        BreakService(db, clock, user_id=user).swap(out.id)
    # Another random break still works: it is the only one there is.
    BreakService(db, clock, user_id=user).finish(out.id, BreakFinishIn())
    again = svc.capsize(out.id).active_break
    assert again is not None and again.break_id == "breathe"


# ---- the questions afterwards ------------------------------------------------------------------


def test_before_and_after_land_on_the_run(
    sessions: SessionService, breaks: BreakService, db: Session
) -> None:
    sid = capsized_and_done(sessions, breaks)
    out = sessions.update(
        sid,
        SessionUpdate(intensity_before=9, intensity_end=5, outcome=RODE),  # type: ignore[arg-type]
    )
    [run] = out.break_runs
    assert (run.intensity_before, run.intensity_after) == (9, 5)
    assert (out.intensity_start, out.intensity_end) == (9, 5)
    assert events(db, sid).count("intensity_rated") == 2


def test_a_later_capsize_leaves_the_opening_rating_alone(
    sessions: SessionService, breaks: BreakService
) -> None:
    sid = wave(sessions, rating=8)
    sessions.capsize(sid)
    breaks.finish(sid, BreakFinishIn())
    out = sessions.still_riding(sid, StillRidingIn(intensity_before=6, intensity=4))
    assert out.intensity_start == 8
    assert (out.break_runs[0].intensity_before, out.break_runs[0].intensity_after) == (6, 4)


def test_a_skipped_run_never_gets_a_rating(sessions: SessionService, breaks: BreakService) -> None:
    sid = sessions.capsize(None).id
    breaks.swap(sid)
    breaks.finish(sid, BreakFinishIn())
    out = sessions.still_riding(sid, StillRidingIn(intensity_before=7, intensity=3))
    skipped, done = out.break_runs
    assert (skipped.intensity_before, skipped.intensity_after) == (None, None)
    assert (done.intensity_before, done.intensity_after) == (7, 3)


def test_a_before_rating_needs_a_finished_break(sessions: SessionService) -> None:
    sid = wave(sessions)
    for call in (
        lambda: sessions.update(sid, SessionUpdate(intensity_before=5)),
        lambda: sessions.still_riding(sid, StillRidingIn(intensity_before=5)),
    ):
        with pytest.raises(Invalid):
            call()


def test_naming_the_swell_fills_it_in_and_keeps_the_ratings(
    sessions: SessionService, breaks: BreakService, db: Session
) -> None:
    sid = capsized_and_done(sessions, breaks)
    out = sessions.still_riding(
        sid, StillRidingIn(swell_id="caught-off-guard", intensity_before=8, intensity=6)
    )
    assert out.swell_id == "caught-off-guard"
    [run] = out.break_runs
    assert (run.swell_id, run.intensity_before, run.intensity_after) == ("caught-off-guard", 8, 6)
    assert "swell_chosen" in events(db, sid)


def test_a_chosen_swell_later_leaves_earlier_runs_alone(
    sessions: SessionService, breaks: BreakService
) -> None:
    sid = wave(sessions)
    sessions.capsize(sid)
    breaks.finish(sid, BreakFinishIn())
    out = sessions.update(sid, SessionUpdate(swell_id="stressed"))
    assert [r.swell_id for r in out.break_runs] == ["bored"]


def test_an_unknown_swell_writes_nothing(sessions: SessionService, breaks: BreakService) -> None:
    sid = capsized_and_done(sessions, breaks)
    with pytest.raises(Invalid):
        sessions.still_riding(sid, StillRidingIn(swell_id="nope", intensity=4))
    out = sessions.get(sid)
    assert out.swell_id is None and out.break_runs[0].intensity_after is None


def test_every_question_can_be_skipped(sessions: SessionService, breaks: BreakService) -> None:
    sid = capsized_and_done(sessions, breaks)
    out = sessions.update(sid, SessionUpdate(outcome=RODE))  # type: ignore[arg-type]
    assert out.outcome is RODE and out.swell_id is None and out.intensity_start is None


def test_a_slip_closes_a_capsize_wave_and_fills_the_swell(
    sessions: SessionService,
) -> None:
    sid = sessions.capsize(None).id
    out = sessions.slip(sid, SlipIn(swell_id="bored"))
    assert out.outcome is SessionOutcome.SLIPPED and out.active_break is None
    assert [r.swell_id for r in out.break_runs] == ["bored"]


# ---- events, reports, chosen breaks -----------------------------------------------------------


def test_viewing_the_capsize_break_needs_no_swell(sessions: SessionService) -> None:
    out = sessions.capsize(None)
    assert out.active_break is not None
    mine = out.active_break.break_id
    ev = sessions.add_event(out.id, EventIn(type="break_viewed", break_id=mine))  # type: ignore[arg-type]
    assert ev is not None and ev.swell_id is None
    other = "short-walk" if mine != "short-walk" else "cold-water"
    with pytest.raises(Invalid):
        sessions.add_event(out.id, EventIn(type="break_viewed", break_id=other))  # type: ignore[arg-type]


def test_a_chosen_break_copies_the_last_number_as_before(
    sessions: SessionService, breaks: BreakService
) -> None:
    sid = wave(sessions, rating=8)
    first = breaks.start(sid, "short-walk")
    breaks.finish(sid, BreakFinishIn())
    sessions.still_riding(sid, StillRidingIn(intensity=5))
    second = breaks.start(sid, "short-walk")
    assert (first.intensity_before, second.intensity_before) == (8, 5)
    assert (first.pick, first.can_swap) == (BreakPick.CHOSEN, False)


def test_a_chosen_break_on_an_unrated_wave_has_no_before(
    sessions: SessionService, breaks: BreakService
) -> None:
    sid = wave(sessions, rating=None)
    assert breaks.start(sid, "short-walk").intensity_before is None


def test_reports_leave_out_a_swapped_break(
    sessions: SessionService, breaks: BreakService, db: Session, clock: FakeClock
) -> None:
    out = sessions.capsize(None)
    assert out.active_break is not None
    swapped = out.active_break.break_id
    sessions.add_event(out.id, EventIn(type="break_viewed", break_id=swapped))  # type: ignore[arg-type]
    kept = breaks.swap(out.id).break_id
    sessions.add_event(out.id, EventIn(type="break_viewed", break_id=kept))  # type: ignore[arg-type]
    breaks.finish(out.id, BreakFinishIn())
    sessions.update(out.id, SessionUpdate(outcome=RODE))  # type: ignore[arg-type]

    stats = StatsService(db, clock, user=owner_of(db))
    assert [i.id for i in stats.breaks(stats.window()).items] == [kept]
    [item] = stats.history().items
    assert item.swell is None and [b.id for b in item.breaks] == [kept]


# ---- over HTTP ---------------------------------------------------------------------------------


def test_capsize_over_http(client: TestClient, db: Session) -> None:
    r = client.post(f"{V1}/capsize")
    assert r.status_code == 201, r.text
    sid, run = r.json()["id"], r.json()["active_break"]
    assert run["pick"] == "capsize" and run["swell_id"] is None and run["can_swap"]
    swapped = client.post(f"{V1}/sessions/{sid}/breaks/active/swap")
    assert swapped.status_code == 201 and swapped.json()["break_id"] != run["break_id"]
    assert client.post(f"{V1}/sessions/{sid}/breaks/active/finish").status_code == 204
    assert client.post(f"{V1}/sessions/{sid}/breaks/active/swap").status_code == 409
    again = client.post(f"{V1}/sessions/{sid}/capsize")
    assert again.status_code == 201 and len(again.json()["break_runs"]) == 3
    client.post(f"{V1}/sessions/{sid}/breaks/active/finish")
    closed = client.patch(
        f"{V1}/sessions/{sid}",
        json={"outcome": "rode_it_out", "intensity_before": 9, "intensity_end": 4},
    )
    assert closed.status_code == 200, closed.text
    assert client.post(f"{V1}/sessions/{sid}/capsize").status_code == 409
    assert db.scalars(select(BreakRun).where(BreakRun.pick == BreakPick.CAPSIZE)).all()
