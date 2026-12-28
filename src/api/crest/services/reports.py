"""What the four Reports tabs say, for one person.

Days and hours are the person's own; a wave belongs to the day it started, everywhere on these
pages; test waves never count.
"""

import threading
from collections import Counter, defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from fractions import Fraction
from statistics import fmean
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from crest.models.base import utcnow
from crest.models.enums.session_entry import SessionEntry
from crest.models.enums.session_outcome import SessionOutcome
from crest.models.report_settings import ReportSettings
from crest.models.urge_session import UrgeSession
from crest.models.user import User
from crest.repositories.config import ConfigRepo
from crest.repositories.notes import NoteRepo
from crest.repositories.reports import ReportRepo
from crest.repositories.stats import StatsRepo
from crest.schemas.reports.clear_days import ClearDays
from crest.schemas.reports.comparison_out import (
    ComparisonBaseline,
    ComparisonKind,
    ComparisonOut,
)
from crest.schemas.reports.days_out import DaysOut
from crest.schemas.reports.eased_break import EasedBreak
from crest.schemas.reports.growth_point import GrowthPoint
from crest.schemas.reports.helps_out import HelpsOut
from crest.schemas.reports.learning_break import LearningBreak
from crest.schemas.reports.next_check import NextCheck
from crest.schemas.reports.overview_out import OverviewOut
from crest.schemas.reports.part_count import PartCount
from crest.schemas.reports.part_name import PartName
from crest.schemas.reports.patterns_out import PatternsOut
from crest.schemas.reports.ranked_break import RankedBreak
from crest.schemas.reports.report_settings_out import ReportSettingsOut
from crest.schemas.reports.report_settings_update import ReportSettingsUpdate
from crest.schemas.reports.swell_count import SwellCount
from crest.schemas.reports.window_avg import WindowAvg
from crest.services.config import ConfigService
from crest.services.errors import Invalid
from crest.services.plans import PlanService, next_due, when
from crest.services.stats import StatsService

GROWTH_POINTS = 60
WINDOW = 28  # days: the comparison's months
MIN_RATED = 8  # rated waves a window needs
CHANGE = Fraction(1, 2)  # points; less than this is "steady"
EARLY_DAYS = 56  # until then there cannot be two months to compare
MIN_RUNS = 5  # rated runs before a break is ranked
EASES = 0.5  # points off before a break is suggested
PATTERN_DAYS = 90
MIN_PATTERN = 8  # waves before a part of the day, or a swell, can stand out
PLAN_CHOICES = 3

# (part, first hour, the hour a planned check-in comes). A part ends where the next begins.
PARTS: tuple[tuple[PartName, int], ...] = (
    ("morning", 5),
    ("midday", 11),
    ("afternoon", 14),
    ("evening", 17),
    ("night", 21),
)
CHECK_HOURS: dict[PartName, int] = {
    "morning": 7,
    "midday": 11,
    "afternoon": 14,
    "evening": 17,
    "night": 21,
}

_WRITES = threading.Lock()  # one instance only: two first saves cannot both insert


def part_of(hour: int) -> PartName:
    for name, start in reversed(PARTS):
        if hour >= start:
            return name
    return "night"  # before 5


@dataclass(frozen=True)
class _Window:
    """The rated waves (their starting strength) inside a run of days."""

    ratings: list[int]

    @property
    def usable(self) -> bool:
        return len(self.ratings) >= MIN_RATED

    @property
    def mean(self) -> Fraction:
        return Fraction(sum(self.ratings), len(self.ratings))

    def out(self) -> WindowAvg:
        return WindowAvg(avg=round(float(self.mean), 2), n=len(self.ratings))


class ReportService:
    def __init__(self, session: Session, now: Callable[[], datetime] = utcnow, *, user: User):
        self.s, self.now, self.user_id = session, now, user.id
        self.timezone, self.created_at = user.timezone, user.created_at
        self.waves = StatsRepo(session, user.id)
        self.repo, self.config_repo = ReportRepo(session, user.id), ConfigRepo(session)
        self.config = ConfigService(session, now, user_id=user.id)
        self.notes = NoteRepo(session, user.id)
        self.stats = StatsService(session, now, user=user)
        self.plans = PlanService(session, now, user=user)

    # ---- helpers -----------------------------------------------------------------------------

    def _tz(self) -> ZoneInfo:
        return ZoneInfo(self.timezone)

    def _day(self, ts: datetime) -> date:
        return ts.astimezone(self._tz()).date()

    def _today(self) -> date:
        return self._day(self.now())

    def _cravings(self) -> list[UrgeSession]:
        return [s for s in self.waves.sessions() if s.entry is SessionEntry.CRAVING]

    def _first_day(self, waves: list[UrgeSession]) -> date:
        """The earlier of the account's first day and the first wave's."""
        found = [self._day(self.created_at), self._today()]
        if waves:
            found.append(self._day(waves[0].started_at))
        return min(found)

    def _slip_days(self, waves: list[UrgeSession]) -> set[date]:
        return {self._day(s.started_at) for s in waves if s.outcome is SessionOutcome.SLIPPED}

    # ---- overview ----------------------------------------------------------------------------

    def _growth(self, ridden: list[date], today: date) -> list[GrowthPoint]:
        if not ridden:
            return []
        first, span = ridden[0], (today - ridden[0]).days
        count = min(span + 1, GROWTH_POINTS)
        steps = max(count - 1, 1)
        per_day = Counter(ridden)
        total, at, out = 0, first, []
        for i in range(count):
            day = first + timedelta(days=round(i * span / steps))
            while at <= day:
                total += per_day[at]
                at += timedelta(days=1)
            out.append(GrowthPoint(date=day, total=total))
        return out

    def _window(self, waves: list[UrgeSession], start: date) -> _Window:
        end = start + timedelta(days=WINDOW - 1)
        return _Window(
            [
                s.intensity_start
                for s in waves
                if s.intensity_start is not None and start <= self._day(s.started_at) <= end
            ]
        )

    def _comparison(self, waves: list[UrgeSession], today: date) -> ComparisonOut | None:
        last_start = today - timedelta(days=WINDOW - 1)
        last = self._window(waves, last_start)
        if not last.usable:
            return None
        before: _Window | None = self._window(waves, last_start - timedelta(days=WINDOW))
        before = before if before.usable else None
        first: _Window | None = None
        start = self._day(waves[0].started_at)
        if start + timedelta(days=WINDOW - 1) < last_start:
            window = self._window(waves, start)
            first = window if window.usable else None

        def say(kind: ComparisonKind, baseline: ComparisonBaseline, past: _Window):
            return ComparisonOut(kind=kind, baseline=baseline, from_=past.out(), to=last.out())

        if before and last.mean - before.mean >= CHANGE:
            return say("rougher", "before", before)
        if first and first.mean - last.mean >= CHANGE:
            return say("smaller", "first", first)
        if before and before.mean - last.mean >= CHANGE:
            return say("smaller", "before", before)
        if before:
            return say("steady", "before", before)
        if first and abs(first.mean - last.mean) < CHANGE:
            return say("steady", "first", first)
        return None

    def _clear(self, start: date, end: date, slips: set[date]) -> ClearDays:
        days = (end - start).days + 1
        return ClearDays(days=days, clear=days - sum(start <= d <= end for d in slips))

    def overview(self) -> OverviewOut:
        waves, today = self._cravings(), self._today()
        first_day = self._first_day(waves)
        slips = self._slip_days(waves)
        ridden = sorted(
            self._day(s.started_at) for s in waves if s.outcome is SessionOutcome.RODE_IT_OUT
        )
        comparison = self._comparison(waves, today) if waves else None
        early = bool(waves) and (today - self._day(waves[0].started_at)).days < EARLY_DAYS
        recent_start = max(today - timedelta(days=29), first_day)
        earlier_start = today - timedelta(days=59)
        settings = self.repo.settings()
        counted = settings is not None and settings.show_days_since_slip
        return OverviewOut(
            ridden_total=len(ridden),
            since=ridden[0] if ridden else None,
            growth=self._growth(ridden, today),
            comparison=comparison,
            first_days=comparison is None and early,
            recent=self._clear(recent_start, today, slips),
            earlier=self._clear(earlier_start, today - timedelta(days=30), slips)
            if first_day <= earlier_start
            else None,
            suggestion=self._best(self._ranked()[0]),
            days_since_last_slip=(today - max(slips)).days if counted and slips else None,
        )

    def days(self) -> DaysOut:
        today = self._today()
        monday = today - timedelta(days=today.weekday(), weeks=52)
        start = max(monday, self._first_day(self._cravings()))
        return DaysOut(days=self.stats.heatmap(self.stats.window(start, today)).days)

    # ---- what helps --------------------------------------------------------------------------

    def _ranked(self) -> tuple[list[RankedBreak], list[LearningBreak]]:
        drops: dict[str, list[int]] = defaultdict(list)
        for break_id, before, after in self.repo.rated_runs():
            drops[break_id].append(before - after)
        names = {b.id: b.name for b in self.config_repo.breaks(list(drops))}
        ranked = sorted(
            (
                (fmean(found), len(found), break_id)
                for break_id, found in drops.items()
                if len(found) >= MIN_RUNS
            ),
            key=lambda r: (-r[0], -r[1], r[2]),
        )
        learning = sorted(
            ((len(found), bid) for bid, found in drops.items() if len(found) < MIN_RUNS),
            key=lambda r: (-r[0], r[1]),
        )
        return (
            [
                RankedBreak(id=bid, name=names.get(bid, bid), eases=round(mean, 2), n=n)
                for mean, n, bid in ranked
            ],
            [LearningBreak(id=bid, name=names.get(bid, bid), n=n) for n, bid in learning],
        )

    def _best(self, ranked: list[RankedBreak]) -> EasedBreak | None:
        """The best ranked break this person can still start, if it eases enough to suggest."""
        pool = set(self.config.break_pool()) if ranked else set()
        found = next((r for r in ranked if r.id in pool), None)
        if found is None or found.eases < EASES:
            return None
        settings = self.repo.settings()
        first = settings.first_break_id if settings else None
        return EasedBreak(
            id=found.id, name=found.name, eases=found.eases, is_first=first == found.id
        )

    def helps(self) -> HelpsOut:
        ranked, learning = self._ranked()
        settings = self.repo.settings()
        return HelpsOut(
            ranked=ranked,
            learning=learning,
            best=self._best(ranked),
            first_break_id=settings.first_break_id if settings else None,
            notes=len(self.notes.all()),
        )

    # ---- patterns ----------------------------------------------------------------------------

    @staticmethod
    def _top[T](counts: list[tuple[T, int]]) -> T | None:
        """The one that stands out: enough waves in all, and strictly more than any other."""
        ordered = sorted(counts, key=lambda c: -c[1])
        if sum(n for _, n in ordered) < MIN_PATTERN:
            return None
        if len(ordered) > 1 and ordered[0][1] == ordered[1][1]:
            return None
        return ordered[0][0]

    def patterns(self) -> PatternsOut:
        today, tz, now = self._today(), self._tz(), self.now()
        start = today - timedelta(days=PATTERN_DAYS - 1)
        waves = [s for s in self._cravings() if start <= self._day(s.started_at) <= today]
        hours = [[0] * 24 for _ in range(7)]
        parts: dict[PartName, int] = {name: 0 for name, _ in PARTS}
        swells: Counter[str] = Counter()
        for s in waves:
            local = s.started_at.astimezone(tz)
            hours[local.weekday()][local.hour] += 1
            parts[part_of(local.hour)] += 1
            if s.swell_id:
                swells[s.swell_id] += 1
        names = self.waves.swell_names(set(swells))
        by_swell = [
            SwellCount(id=sid, name=names.get(sid, sid), count=n)
            for sid, n in sorted(swells.items(), key=lambda c: (-c[1], c[0]))
        ]
        top_part = self._top(list(parts.items()))
        next_check = None
        if top_part is not None:
            hour = CHECK_HOURS[top_part]
            due = next_due(hour, now, tz)
            next_check = NextCheck(hour=hour, due_at=due, when=when(due, now, tz))
        return PatternsOut(
            total=len(waves),
            parts=[PartCount(part=name, count=parts[name]) for name, _ in PARTS],
            top_part=top_part,
            swells=by_swell,
            top_swell=self._top([(s, s.count) for s in by_swell]),
            hours=hours,
            plan=self.plans.current(),
            next_check=next_check,
            plan_choices=self._plan_choices(),
        )

    def _plan_choices(self) -> list[RankedBreak]:
        """The breaks a plan can have ready: the best this person can start that ease a point."""
        ranked = self._ranked()[0]
        pool = set(self.config.break_pool()) if ranked else set()
        return [r for r in ranked if r.id in pool and r.eases >= 0.5][:PLAN_CHOICES]

    # ---- choices -----------------------------------------------------------------------------

    def settings(self) -> ReportSettingsOut:
        row = self.repo.settings()
        return ReportSettingsOut(
            show_days_since_slip=bool(row and row.show_days_since_slip),
            first_break_id=row.first_break_id if row else None,
        )

    def update_settings(self, data: ReportSettingsUpdate) -> ReportSettingsOut:
        sets_first = "first_break_id" in data.model_fields_set
        wanted = data.first_break_id
        if sets_first and wanted is not None and wanted not in self.config.break_pool():
            raise Invalid(f"first_break_id: {wanted!r} is not a break")
        with _WRITES:
            row = self.repo.settings()
            if row is None:
                row = ReportSettings(user_id=self.user_id, show_days_since_slip=False)
                self.s.add(row)
            if data.show_days_since_slip is not None:
                row.show_days_since_slip = data.show_days_since_slip
            if sets_first:
                row.first_break_id = data.first_break_id
            self.s.commit()
        return self.settings()
