"""The four Reports tabs, rule by rule."""

import itertools
import random
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import delete
from sqlalchemy.orm import Session

from api.conftest import FakeClock
from api.report_helpers import NOW, RODE, SLIPPED, ago, run, runs, user, wave
from crest.models.enums.break_result import BreakResult
from crest.models.enums.note_source import NoteSource
from crest.models.enums.session_entry import SessionEntry
from crest.models.next_time_note import NextTimeNote
from crest.models.swell_break import SwellBreak
from crest.models.user import User
from crest.repositories.config import ConfigRepo
from crest.schemas.reports.report_settings_update import ReportSettingsUpdate
from crest.services.config import ConfigService
from crest.services.errors import Invalid
from crest.services.reports import ReportService, part_of

TODAY = NOW.date()


@pytest.fixture
def who(db: Session) -> User:
    return user(db)


def reports(db: Session, clock: FakeClock, who: User) -> ReportService:
    return ReportService(db, clock, user=who)


def rated(db: Session, who: User, days: int, values: list[int]) -> None:
    """`values` as the starting strength of waves `days` ago, a minute apart."""
    for i, value in enumerate(values):
        wave(db, who, ago(days, 8, i), start=value)


# ---- overview ----------------------------------------------------------------------------------


def test_an_empty_journal_says_nothing(db: Session, clock: FakeClock, who: User) -> None:
    out = reports(db, clock, who).overview()
    assert (out.ridden_total, out.since, out.growth) == (0, None, [])
    assert out.comparison is None and not out.first_days and out.suggestion is None
    assert (out.recent.days, out.recent.clear) == (30, 30)


def test_ridden_total_leaves_out_tests_slips_and_check_ins(
    db: Session, clock: FakeClock, who: User
) -> None:
    wave(db, who, ago(4))
    wave(db, who, ago(2))
    wave(db, who, ago(1), outcome=SLIPPED)
    wave(db, who, ago(1), test=True)
    wave(db, who, ago(1), entry=SessionEntry.OK_CHECKIN, outcome=RODE)
    out = reports(db, clock, who).overview()
    assert (out.ridden_total, out.since) == (2, TODAY - timedelta(days=4))
    assert [p.total for p in out.growth] == [1, 1, 2, 2, 2]


def test_growth_is_at_most_sixty_even_points_that_never_fall(
    db: Session, clock: FakeClock, who: User
) -> None:
    for d in (200, 150, 149, 40, 0):
        wave(db, who, ago(d, 8))
    growth = reports(db, clock, who).overview().growth
    assert len(growth) == 60
    assert (growth[0].date, growth[0].total) == (TODAY - timedelta(days=200), 1)
    assert (growth[-1].date, growth[-1].total) == (TODAY, 5)
    assert all(a.total <= b.total and a.date < b.date for a, b in itertools.pairwise(growth))


def test_growth_of_a_single_day_is_one_point(db: Session, clock: FakeClock, who: User) -> None:
    wave(db, who, ago(0, 8))
    assert [(p.date, p.total) for p in reports(db, clock, who).overview().growth] == [(TODAY, 1)]


@pytest.mark.parametrize("last", [7, 8])
def test_a_window_needs_eight_rated_waves(
    db: Session, clock: FakeClock, who: User, last: int
) -> None:
    rated(db, who, 30, [5] * 8)
    rated(db, who, 2, [5] * last)
    found = reports(db, clock, who).overview().comparison
    assert (found is None) == (last == 7)


def test_an_earlier_window_needs_eight_too(db: Session, clock: FakeClock, who: User) -> None:
    rated(db, who, 30, [9] * 7)
    rated(db, who, 2, [5] * 8)
    assert reports(db, clock, who).overview().comparison is None


def kind_of(db: Session, clock: FakeClock, who: User) -> tuple[str, str] | None:
    found = reports(db, clock, who).overview().comparison
    return (found.kind, found.baseline) if found else None


@pytest.mark.parametrize(
    ("before", "last", "expected"),
    [
        ([5] * 8, [5] * 4 + [6] * 4, ("rougher", "before")),  # exactly +0.5
        ([5] * 8, [5] * 5 + [6] * 3, ("steady", "before")),  # +0.375
        ([5] * 4 + [6] * 4, [5] * 8, ("smaller", "before")),  # exactly -0.5
        ([5] * 5 + [6] * 3, [5] * 8, ("steady", "before")),
    ],
)
def test_the_month_before(
    db: Session, clock: FakeClock, who: User, before: list[int], last: list[int], expected
) -> None:
    rated(db, who, 30, before)
    rated(db, who, 2, last)
    assert kind_of(db, clock, who) == expected


def test_the_first_month_wins_over_a_smaller_month_before(
    db: Session, clock: FakeClock, who: User
) -> None:
    rated(db, who, 100, [8] * 8)
    rated(db, who, 30, [7] * 8)
    rated(db, who, 2, [5] * 8)
    found = reports(db, clock, who).overview().comparison
    assert found is not None
    assert (found.kind, found.baseline) == ("smaller", "first")
    assert (found.from_.avg, found.from_.n, found.to.avg, found.to.n) == (8, 8, 5, 8)


def test_a_rougher_month_wins_over_a_smaller_one_than_the_first(
    db: Session, clock: FakeClock, who: User
) -> None:
    rated(db, who, 100, [8] * 8)
    rated(db, who, 30, [4] * 8)
    rated(db, who, 2, [5] * 8)
    assert kind_of(db, clock, who) == ("rougher", "before")


@pytest.mark.parametrize(
    ("first", "last", "expected"),
    [
        (5, 5, ("steady", "first")),
        (6, 5, ("smaller", "first")),
        (5, 6, None),  # rougher than long ago is not a rougher month
    ],
)
def test_with_only_the_first_month(
    db: Session, clock: FakeClock, who: User, first: int, last: int, expected
) -> None:
    rated(db, who, 100, [first] * 8)
    rated(db, who, 2, [last] * 8)
    assert kind_of(db, clock, who) == expected


@pytest.mark.parametrize(("start", "usable"), [(55, True), (54, False)])
def test_the_first_month_must_end_before_the_last_begins(
    db: Session, clock: FakeClock, who: User, start: int, usable: bool
) -> None:
    wave(db, who, ago(start, 8), start=9)
    rated(db, who, start - 1, [9] * 7)
    rated(db, who, 2, [5] * 8)
    found = reports(db, clock, who).overview().comparison
    assert (found is not None and found.baseline == "first") == usable


@pytest.mark.parametrize(("age", "first_days"), [(55, True), (56, False)])
def test_the_first_days_last_eight_weeks(
    db: Session, clock: FakeClock, who: User, age: int, first_days: bool
) -> None:
    wave(db, who, ago(age, 8))
    out = reports(db, clock, who).overview()
    assert out.comparison is None and out.first_days == first_days


@pytest.mark.parametrize(
    ("age", "recent", "earlier"), [(9, 9, None), (30, 30, None), (59, 30, None), (60, 30, 30)]
)
def test_clear_days_only_count_days_inside_the_journal(
    db: Session, clock: FakeClock, age: int, recent: int, earlier: int | None
) -> None:
    who = user(db, created=ago(age - 1))  # `age` days including today
    out = reports(db, clock, who).overview()
    assert out.recent.days == recent
    assert (out.earlier.days if out.earlier else None) == earlier


def test_a_slip_day_counts_once_and_belongs_to_the_day_the_wave_started(db: Session) -> None:
    who = user(db, timezone="America/New_York")
    clock = FakeClock(datetime(2026, 3, 2, 18, 0, tzinfo=UTC))  # 13:00 in New York
    # 23:50 on March 1 in New York: it slips after midnight, and is still March 1's.
    late = wave(db, who, datetime(2026, 3, 2, 4, 50, tzinfo=UTC), outcome=SLIPPED)
    late.ended_at = datetime(2026, 3, 2, 5, 30, tzinfo=UTC)
    db.commit()
    wave(db, who, datetime(2026, 3, 1, 20, 0, tzinfo=UTC), outcome=SLIPPED)
    out = reports(db, clock, who)
    days = {d.date: d for d in out.days().days}
    assert days[date(2026, 3, 1)].slipped == 2 and days[date(2026, 3, 2)].slipped == 0
    overview = out.overview()
    assert (overview.recent.days, overview.recent.clear) == (30, 29)


def test_days_since_the_last_slip_shows_only_when_switched_on(
    db: Session, clock: FakeClock, who: User
) -> None:
    out = reports(db, clock, who)
    wave(db, who, ago(8), outcome=SLIPPED)
    assert out.overview().days_since_last_slip is None
    out.update_settings(ReportSettingsUpdate(show_days_since_slip=True))
    assert out.overview().days_since_last_slip == 8
    wave(db, who, ago(0, 8), outcome=SLIPPED)
    assert out.overview().days_since_last_slip == 0
    out.update_settings(ReportSettingsUpdate(show_days_since_slip=False))
    assert out.overview().days_since_last_slip is None


def test_the_count_is_null_without_a_slip(db: Session, clock: FakeClock, who: User) -> None:
    out = reports(db, clock, who)
    out.update_settings(ReportSettingsUpdate(show_days_since_slip=True))
    assert out.overview().days_since_last_slip is None


# ---- day by day --------------------------------------------------------------------------------


def test_days_start_on_the_monday_52_weeks_back(db: Session, clock: FakeClock) -> None:
    who = user(db, created=ago(800))
    days = reports(db, clock, who).days().days
    assert days[0].date == TODAY - timedelta(weeks=52) and days[0].date.weekday() == 0
    assert days[-1].date == TODAY and len(days) == 52 * 7 + 1


def test_days_of_a_young_journal_start_with_it(db: Session, clock: FakeClock) -> None:
    who = user(db, created=ago(2))
    wave(db, who, ago(5))  # an earlier wave than the account starts the journal
    wave(db, who, ago(1))
    wave(db, who, ago(1), outcome=None)
    wave(db, who, ago(1), test=True, outcome=SLIPPED)
    days = reports(db, clock, who).days().days
    assert [d.date for d in days] == [TODAY - timedelta(days=i) for i in range(5, -1, -1)]
    assert (days[4].cravings, days[4].ridden, days[4].slipped) == (2, 1, 0)


# ---- what helps --------------------------------------------------------------------------------


def test_a_break_needs_five_rated_runs(db: Session, clock: FakeClock, who: User) -> None:
    runs(db, who, "short-walk", 4, 8, 4)
    runs(db, who, "cold-water", 5, 8, 6)
    out = reports(db, clock, who).helps()
    assert [(r.id, r.eases, r.n) for r in out.ranked] == [("cold-water", 2, 5)]
    assert [(r.id, r.n) for r in out.learning] == [("short-walk", 4)]
    assert out.ranked[0].name != "cold-water"  # named


def test_skipped_unfinished_unrated_and_test_runs_do_not_count(
    db: Session, clock: FakeClock, who: User
) -> None:
    sess = wave(db, who, ago(1))
    run(db, sess, "short-walk", 8, 4, result=BreakResult.SKIPPED, position=1)
    run(db, sess, "short-walk", None, 4, position=2)
    run(db, sess, "short-walk", 8, None, position=3)
    run(db, sess, "short-walk", 8, 4, result=None, position=4)
    run(db, wave(db, who, ago(1), test=True), "short-walk", 8, 4)
    out = reports(db, clock, who).helps()
    assert out.ranked == [] and out.learning == []


def test_ties_go_to_more_runs_then_the_id(db: Session, clock: FakeClock, who: User) -> None:
    runs(db, who, "short-walk", 5, 8, 6)
    runs(db, who, "cold-water", 6, 8, 6)
    runs(db, who, "box-breathing", 5, 8, 6)
    runs(db, who, "write-it-down", 5, 8, 4)
    ids = [r.id for r in reports(db, clock, who).helps().ranked]
    assert ids == ["write-it-down", "cold-water", "box-breathing", "short-walk"]


def test_the_best_break_must_ease_half_a_point(db: Session, clock: FakeClock, who: User) -> None:
    runs(db, who, "short-walk", 4, 8, 8)
    run(db, wave(db, who, ago(2)), "short-walk", 8, 6)  # 0.4 over five
    assert reports(db, clock, who).helps().best is None
    run(db, wave(db, who, ago(2, 13)), "short-walk", 8, 7)  # 0.5 over six
    best = reports(db, clock, who).helps().best
    assert best is not None and (best.id, best.eases, best.is_first) == ("short-walk", 0.5, False)


def test_a_break_that_left_the_library_is_listed_and_never_best(
    db: Session, clock: FakeClock, who: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    runs(db, who, "short-walk", 5, 9, 2)
    runs(db, who, "cold-water", 5, 8, 6)
    pool = ConfigService.break_pool
    monkeypatch.setattr(
        ConfigService, "break_pool", lambda self: [b for b in pool(self) if b != "short-walk"]
    )
    out = reports(db, clock, who).helps()
    assert [r.id for r in out.ranked] == ["short-walk", "cold-water"]
    assert out.best is not None and out.best.id == "cold-water"
    suggestion = reports(db, clock, who).overview().suggestion
    assert suggestion is not None and suggestion.id == "cold-water"


def test_notes_are_counted(db: Session, clock: FakeClock, who: User) -> None:
    for i in range(3):
        sess = wave(db, who, ago(i + 1))
        db.add(NextTimeNote(user_id=who.id, session_id=sess.id, text="x", source=NoteSource.RIDDEN))
    db.commit()
    assert reports(db, clock, who).helps().notes == 3


# ---- the choice of which break leads -------------------------------------------------------------


def ids(db: Session, clock: FakeClock, user_id: str, swell: str = "bored") -> list[str]:
    return [b.id for b in ConfigService(db, clock, user_id=user_id).swell(swell).breaks]


def test_the_chosen_break_leads_for_that_person_only(
    db: Session, clock: FakeClock, who: User
) -> None:
    from crest.services.users import UserService

    other = UserService(db).create("jo", password=None)
    original = ids(db, clock, who.id)
    out = reports(db, clock, who)
    assert out.update_settings(ReportSettingsUpdate(first_break_id="hunger-check")).first_break_id
    rest = [b for b in original if b != "hunger-check"]
    assert ids(db, clock, who.id) == ["hunger-check", *rest]
    assert ids(db, clock, other.id) == original
    assert ids(db, clock, who.id, "late-night")[0] == "hunger-check"
    assert set(ids(db, clock, who.id, "stressed")) == set(ids(db, clock, other.id, "stressed"))
    # Choosing again replaces it; null clears it; leaving it out keeps it.
    out.update_settings(ReportSettingsUpdate(show_days_since_slip=True))
    assert out.settings().first_break_id == "hunger-check"
    out.update_settings(ReportSettingsUpdate(first_break_id=None))
    assert ids(db, clock, who.id) == original and out.settings().show_days_since_slip


def test_an_unknown_first_break_is_refused(db: Session, clock: FakeClock, who: User) -> None:
    with pytest.raises(Invalid):
        reports(db, clock, who).update_settings(ReportSettingsUpdate(first_break_id="nope"))
    assert reports(db, clock, who).settings().first_break_id is None


def test_reading_writes_no_settings_row(db: Session, clock: FakeClock, who: User) -> None:
    from crest.models.report_settings import ReportSettings

    out = reports(db, clock, who)
    for read in (out.overview, out.days, out.helps, out.patterns, out.settings):
        read()
    assert db.get(ReportSettings, who.id) is None


# ---- patterns ----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("hour", "part"),
    [
        (4, "night"),
        (5, "morning"),
        (10, "morning"),
        (11, "midday"),
        (13, "midday"),
        (14, "afternoon"),
        (16, "afternoon"),
        (17, "evening"),
        (20, "evening"),
        (21, "night"),
        (0, "night"),
    ],
)
def test_the_parts_of_a_day(hour: int, part: str) -> None:
    assert part_of(hour) == part


def at_hours(db: Session, who: User, hour: int, n: int, swell: str | None = None) -> None:
    for i in range(n):
        wave(db, who, ago(3, hour, i), swell=swell)


@pytest.mark.parametrize(("n", "top"), [(7, None), (8, "night")])
def test_a_part_stands_out_from_eight_waves(
    db: Session, clock: FakeClock, who: User, n: int, top: str | None
) -> None:
    at_hours(db, who, 22, n)
    out = reports(db, clock, who).patterns()
    assert (out.total, out.top_part) == (n, top)
    assert (out.next_check is None) == (top is None)


def test_a_tie_has_no_top(db: Session, clock: FakeClock, who: User) -> None:
    at_hours(db, who, 6, 4, swell="bored")
    at_hours(db, who, 22, 4, swell="stressed")
    out = reports(db, clock, who).patterns()
    assert out.top_part is None and out.top_swell is None


def test_parts_swells_and_the_grid(db: Session, clock: FakeClock, who: User) -> None:
    at_hours(db, who, 22, 5, swell="bored")
    at_hours(db, who, 12, 3, swell="stressed")
    at_hours(db, who, 7, 1)
    wave(db, who, ago(89, 7))  # the first day of the 90
    wave(db, who, ago(90, 7))  # too old
    wave(db, who, ago(1, 7), test=True)
    out = reports(db, clock, who).patterns()
    assert out.total == 10
    assert [(p.part, p.count) for p in out.parts] == [
        ("morning", 2),
        ("midday", 3),
        ("afternoon", 0),
        ("evening", 0),
        ("night", 5),
    ]
    assert out.top_part == "night"
    assert [(s.id, s.count) for s in out.swells] == [("bored", 5), ("stressed", 3)]
    assert out.top_swell is not None and out.top_swell.name == "Bored and restless"
    assert sum(map(sum, out.hours)) == 10 and out.hours[ago(3).weekday()][22] == 5


@pytest.mark.parametrize(("now_hour", "when"), [(20, "today"), (21, "tomorrow")])
def test_the_next_check_in_follows_the_clock(
    db: Session, who: User, now_hour: int, when: str
) -> None:
    at_hours(db, who, 23, 8)
    clock = FakeClock(NOW.replace(hour=now_hour))
    check = reports(db, clock, who).patterns().next_check
    assert check is not None and (check.hour, check.when) == (21, when)
    assert check.due_at.hour == 21


def test_the_patterns_use_the_persons_time_zone(db: Session, clock: FakeClock) -> None:
    who = user(db, timezone="Asia/Tokyo")  # UTC+9
    at_hours(db, who, 13, 8)  # 22:00 there
    out = reports(db, clock, who).patterns()
    assert out.top_part == "night"


def test_a_plan_offers_up_to_three_breaks_that_start_and_ease(
    db: Session, clock: FakeClock, who: User
) -> None:
    eased = {
        "box-breathing": 4,
        "cold-water": 3,
        "short-walk": 2,
        "write-it-down": 1,
        "tidy-one-thing": 0,
    }
    for break_id, drop in eased.items():
        runs(db, who, break_id, 5, 8, 8 - drop)
    service = ReportService(db, clock, user=who)
    pool = set(service.config.break_pool())
    expected = [bid for bid, drop in eased.items() if bid in pool and drop][:3]
    assert [c.id for c in service.patterns().plan_choices] == expected
    assert len(expected) == 3


def test_the_chosen_break_leaves_random_picks_alone(
    db: Session, clock: FakeClock, who: User
) -> None:
    def picks() -> list[tuple[str, str]]:
        config = ConfigService(db, clock, random.Random(7), user_id=who.id)
        return [
            (config.random_break("bored").chosen.id, config.random_break_id()) for _ in range(20)
        ]

    before = picks()
    reports(db, clock, who).update_settings(ReportSettingsUpdate(first_break_id="hunger-check"))
    assert picks() == before


def test_a_first_break_that_left_the_library_is_ignored(
    db: Session, clock: FakeClock, who: User
) -> None:
    original = ids(db, clock, who.id)
    out = reports(db, clock, who)
    out.update_settings(ReportSettingsUpdate(first_break_id="hunger-check"))
    brk = ConfigRepo(db).break_("hunger-check")
    assert brk is not None
    db.execute(delete(SwellBreak).where(SwellBreak.break_id == "hunger-check"))
    brk.archived_at = clock()
    db.commit()
    assert ids(db, clock, who.id) == [b for b in original if b != "hunger-check"]
