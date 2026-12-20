from sqlalchemy.orm import Session

from crest.models.enums import SessionEntry, SessionOutcome
from crest.schemas.sessions import EventIn, SessionStart, SessionUpdate, SlipIn
from crest.services.sessions import SessionService
from crest.services.stats import StatsService
from tests.conftest import FakeClock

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
    svc = SessionService(db, clock)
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

    st = StatsService(db, clock)
    summary = st.summary()
    assert (summary.waves_ridden_total, summary.waves_ridden_week) == (2, 2)
    assert (summary.cravings_total, summary.checkins_total, summary.slips_total) == (3, 1, 1)
    assert summary.avg_intensity_drop == 4.5 and summary.days_since_last_slip == 3

    days = {d.date.isoformat(): d for d in st.heatmap(7).days}
    assert len(days) == 7
    assert (days["2026-03-02"].cravings, days["2026-03-02"].ridden) == (2, 1)
    assert days["2026-03-03"].cravings == 1

    hourly = st.hourly().counts
    assert (hourly[0][12], hourly[0][15], hourly[1][15]) == (1, 1, 1)
    assert sum(map(sum, hourly)) == 3

    crest = st.crest()
    assert (crest.n, crest.avg_start, crest.avg_end) == (2, 7.0, 2.5)

    swells = {r.id: r for r in st.swells().items}
    assert (swells["bored"].count, swells["bored"].rate) == (2, 0.5)
    assert swells["stressed"].rate == 1.0 and swells["bored"].name == "Bored and restless"
    breaks = {r.id: r for r in st.breaks().items}
    assert (breaks["short-walk"].count, breaks["short-walk"].rode_it_out) == (3, 2)


def test_stats_on_empty_db(db: Session, clock: FakeClock) -> None:
    st = StatsService(db, clock)
    assert st.summary().waves_ridden_total == 0 and st.summary().avg_intensity_drop is None
    assert st.crest().avg_start is None and st.swells().items == []
