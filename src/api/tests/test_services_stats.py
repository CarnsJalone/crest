from datetime import date

import pytest
from sqlalchemy.orm import Session

from crest.models.enums.session_entry import SessionEntry
from crest.models.enums.session_outcome import SessionOutcome
from crest.schemas.sessions.event_in import EventIn
from crest.schemas.sessions.session_start import SessionStart
from crest.schemas.sessions.session_update import SessionUpdate
from crest.schemas.sessions.slip_in import SlipIn
from crest.services.errors import Invalid
from crest.services.sessions import SessionService
from crest.services.stats import StatsService
from tests.conftest import FakeClock, owner_of

CRAVING = SessionEntry.CRAVING


def _view(svc: SessionService, sid: str, break_id: str) -> None:
    svc.add_event(sid, EventIn(type="break_viewed", break_id=break_id))  # type: ignore[arg-type]


def _ride(
    svc: SessionService, start: int, end: int, swell: str, brk: str, *, test: bool = False
) -> None:
    s = svc.start(SessionStart(entry=CRAVING, intensity_start=start, is_test=test))
    svc.update(s.id, SessionUpdate(swell_id=swell))
    _view(svc, s.id, brk)
    svc.update(s.id, SessionUpdate(intensity_end=end, outcome=SessionOutcome.RODE_IT_OUT))


def test_stats_from_seeded_sessions(db: Session, clock: FakeClock) -> None:
    svc = SessionService(db, clock, user_id=owner_of(db).id)
    _ride(svc, 8, 3, "bored", "short-walk")  # Mon 12:00 UTC
    clock.advance(hours=3)
    s = svc.start(SessionStart(entry=CRAVING, intensity_start=9))
    svc.update(s.id, SessionUpdate(swell_id="bored"))
    _view(svc, s.id, "short-walk")
    svc.slip(s.id, SlipIn())  # Mon 15:00
    clock.advance(days=1)
    _ride(svc, 6, 2, "stressed", "short-walk")  # Tue 15:00
    svc.start(SessionStart(entry=SessionEntry.OK_CHECKIN))
    _ride(svc, 10, 1, "bored", "short-walk", test=True)  # excluded everywhere
    clock.advance(days=2)  # Thu

    st = StatsService(db, clock, user=owner_of(db))
    w = st.window()
    summary = st.summary()
    assert (summary.waves_ridden_total, summary.waves_ridden_week) == (2, 2)
    assert (summary.cravings_total, summary.checkins_total, summary.slips_total) == (3, 1, 1)
    assert summary.avg_intensity_drop == 4.5 and summary.days_since_last_slip == 3

    days = {d.date.isoformat(): d for d in st.heatmap(st.window(date(2026, 2, 27))).days}
    assert len(days) == 7
    assert (days["2026-03-02"].cravings, days["2026-03-02"].ridden) == (2, 1)
    assert days["2026-03-03"].cravings == 1

    hourly = st.hourly(w).counts
    assert (hourly[0][12], hourly[0][15], hourly[1][15]) == (1, 1, 1)
    assert sum(map(sum, hourly)) == 3

    crest = st.crest(w)
    assert (crest.n, crest.avg_start, crest.avg_end) == (2, 7.0, 2.5)

    swells = {r.id: r for r in st.swells(w).items}
    assert (swells["bored"].count, swells["bored"].rate) == (2, 0.5)
    assert swells["stressed"].rate == 1.0 and swells["bored"].name == "Bored and restless"
    breaks = {r.id: r for r in st.breaks(w).items}
    assert (breaks["short-walk"].count, breaks["short-walk"].rode_it_out) == (3, 2)


def test_stats_on_empty_db(db: Session, clock: FakeClock) -> None:
    st = StatsService(db, clock, user=owner_of(db))
    w = st.window()
    assert st.summary().waves_ridden_total == 0 and st.summary().avg_intensity_drop is None
    assert st.crest(w).avg_start is None and st.swells(w).items == []
    assert len(st.trend(w, "day").buckets) == 90 and st.outcomes(w).open == 0
    assert st.history().items == [] and st.history().next_cursor is None


def _week(db: Session, clock: FakeClock) -> StatsService:
    """Mon 12:00 ride, Mon 15:00 slip, Tue ride, a check-in; clock ends on Thu 2026-03-05."""
    svc = SessionService(db, clock, user_id=owner_of(db).id)
    _ride(svc, 8, 3, "bored", "short-walk")
    clock.advance(hours=3)
    s = svc.start(SessionStart(entry=CRAVING, intensity_start=9))
    svc.update(s.id, SessionUpdate(swell_id="bored"))
    _view(svc, s.id, "short-walk")
    svc.slip(s.id, SlipIn())
    clock.advance(days=1)
    _ride(svc, 6, 2, "stressed", "short-walk")
    clock.advance(minutes=5)
    svc.start(SessionStart(entry=SessionEntry.OK_CHECKIN))
    clock.advance(days=2)
    return StatsService(db, clock, user=owner_of(db))


def test_range_filters_and_range_counts(db: Session, clock: FakeClock) -> None:
    st = _week(db, clock)
    tue = st.window(date(2026, 3, 3), date(2026, 3, 3))
    assert st.summary(tue).range.model_dump() == {
        "cravings": 1, "ridden": 1, "slipped": 0, "checkins": 1,
    }  # fmt: skip
    assert st.summary(tue).waves_ridden_total == 2  # the headline stays all-time
    assert sum(d.cravings for d in st.heatmap(tue).days) == 1
    assert sum(map(sum, st.hourly(tue).counts)) == 1
    assert [r.id for r in st.swells(tue).items] == ["stressed"]
    assert st.breaks(tue).items[0].count == 1
    assert st.outcomes(st.window()).model_dump() == {
        "rode_it_out": 2, "slipped": 1, "abandoned": 0, "open": 0,
    }  # fmt: skip


def test_trend_and_crest_buckets_include_empty_ones(db: Session, clock: FakeClock) -> None:
    st = _week(db, clock)
    w = st.window(date(2026, 2, 23), date(2026, 3, 5))
    weeks = st.trend(w, "week").buckets
    assert [b.start.isoformat() for b in weeks] == ["2026-02-23", "2026-03-02"]
    assert (weeks[0].cravings, weeks[1].cravings, weeks[1].ridden, weeks[1].slipped) == (0, 3, 2, 1)
    assert weeks[1].checkins == 1
    months = st.trend(w, "month").buckets
    assert [b.start.isoformat() for b in months] == ["2026-02-01", "2026-03-01"]
    assert len(st.trend(w, "day").buckets) == 11
    series = st.crest(w, "week").series
    assert (series[0].n, series[0].avg_start) == (0, None)
    assert (series[1].n, series[1].avg_start, series[1].avg_end) == (2, 7.0, 2.5)


def test_window_defaults_clamps_and_refuses(db: Session, clock: FakeClock) -> None:
    st = _week(db, clock)
    default = st.window()
    assert default.end == date(2026, 3, 5) and (default.end - default.start).days == 89
    with pytest.raises(Invalid):
        st.window(date(2026, 3, 5), date(2026, 3, 1))
    # "all time": an ancient `from` is pulled up to the first session, so it works
    assert st.window(date(2000, 1, 1)).start == date(2026, 3, 2)
    clock.advance(days=4 * 366)
    with pytest.raises(Invalid):
        st.window(date(2000, 1, 1))  # the first session is now more than the cap away


def test_history_pages_newest_first_and_filters(db: Session, clock: FakeClock) -> None:
    st = _week(db, clock)
    page = st.history(limit=2)
    assert [i.kind.value for i in page.items] == ["ok_checkin", "craving"]
    assert page.items[1].swell is not None and page.items[1].swell.id == "stressed"
    assert [b.id for b in page.items[1].breaks] == ["short-walk"]
    assert page.next_cursor is not None
    rest = st.history(limit=5, cursor=page.next_cursor)
    assert len(rest.items) == 2 and rest.next_cursor is None
    assert {i.outcome.value for i in rest.items if i.outcome} == {"rode_it_out", "slipped"}
    only = st.history(kind=SessionEntry.OK_CHECKIN)
    assert len(only.items) == 1
    day = st.history(start=date(2026, 3, 3), end=date(2026, 3, 3))
    assert len(day.items) == 2


def test_history_cursor_survives_identical_timestamps(db: Session, clock: FakeClock) -> None:
    svc = SessionService(db, clock, user_id=owner_of(db).id)
    for _ in range(3):  # the clock never moves: all three share one started_at
        svc.start(SessionStart(entry=SessionEntry.OK_CHECKIN))
    st = StatsService(db, clock, user=owner_of(db))
    first = st.history(limit=2)
    second = st.history(limit=2, cursor=first.next_cursor)
    ids = [i.id for i in first.items + second.items]
    assert len(ids) == len(set(ids)) == 3 and second.next_cursor is None
    for bad in ("nonsense", "2026-03-01T10:00:00|x", "2026-03-01T10:00:00+00:00|"):
        with pytest.raises(Invalid):
            st.history(cursor=bad)
