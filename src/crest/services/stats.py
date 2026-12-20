"""Insights. Days and hours are bucketed in the profile timezone; test sessions never count."""

from collections import defaultdict
from collections.abc import Callable, Iterable
from datetime import datetime, timedelta
from statistics import fmean
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from crest import models as m
from crest.models.enums import SessionEntry, SessionOutcome
from crest.repositories.flow import FlowRepo
from crest.repositories.stats import StatsRepo
from crest.schemas.stats import (
    CrestOut,
    DayCount,
    HaltOut,
    HeatmapOut,
    HourlyOut,
    NodeRate,
    RatesOut,
    SummaryOut,
)
from crest.services.errors import require

RODE, SLIPPED = SessionOutcome.RODE_IT_OUT, SessionOutcome.SLIPPED


def _avg(xs: list[float]) -> float | None:
    return round(fmean(xs), 2) if xs else None


def _rates(rows: Iterable[tuple[str, str, m.UrgeSession]]) -> RatesOut:
    count: dict[str, int] = defaultdict(int)
    rode: dict[str, int] = defaultdict(int)
    closed: dict[str, int] = defaultdict(int)
    titles: dict[str, str] = {}
    for nid, title, sess in rows:
        titles[nid] = title
        count[nid] += 1
        rode[nid] += sess.outcome is RODE
        closed[nid] += sess.outcome in (RODE, SLIPPED)
    items = [
        NodeRate(
            node_id=nid,
            title=titles[nid],
            count=count[nid],
            rode_it_out=rode[nid],
            rate=round(rode[nid] / closed[nid], 3) if closed[nid] else None,
        )
        for nid in count
    ]
    items.sort(key=lambda r: (-r.count, r.node_id))
    return RatesOut(items=items)


class StatsService:
    def __init__(self, session: Session, now: Callable[[], datetime] = m.utcnow):
        self.repo, self.flow, self.now = StatsRepo(session), FlowRepo(session), now

    def _tz(self) -> ZoneInfo:
        return ZoneInfo(require(self.flow.profile(), "profile").timezone)

    def _cravings(self) -> list[m.UrgeSession]:
        return [s for s in self.repo.sessions() if s.entry is SessionEntry.CRAVING]

    def summary(self) -> SummaryOut:
        tz, now = self._tz(), self.now()
        sessions = self.repo.sessions()
        cravings = [s for s in sessions if s.entry is SessionEntry.CRAVING]
        today = now.astimezone(tz).date()
        monday = today - timedelta(days=today.weekday())
        ridden = [s for s in cravings if s.outcome is RODE]
        slips = [s for s in cravings if s.outcome is SLIPPED]
        last_slip = max((s.ended_at or s.started_at for s in slips), default=None)
        drops = [
            float(s.intensity_start - s.intensity_end)
            for s in cravings
            if s.intensity_start is not None and s.intensity_end is not None
        ]
        return SummaryOut(
            waves_ridden_total=len(ridden),
            waves_ridden_week=sum(s.started_at.astimezone(tz).date() >= monday for s in ridden),
            cravings_total=len(cravings),
            checkins_total=sum(s.entry is SessionEntry.OK_CHECKIN for s in sessions),
            slips_total=len(slips),
            avg_intensity_drop=_avg(drops),
            last_slip_at=last_slip,
            days_since_last_slip=(today - last_slip.astimezone(tz).date()).days
            if last_slip
            else None,
        )

    def heatmap(self, days: int = 84) -> HeatmapOut:
        tz = self._tz()
        today = self.now().astimezone(tz).date()
        start = today - timedelta(days=days - 1)
        cravings: dict = defaultdict(int)
        ridden: dict = defaultdict(int)
        for s in self._cravings():
            d = s.started_at.astimezone(tz).date()
            cravings[d] += 1
            ridden[d] += s.outcome is RODE
        out = [start + timedelta(days=i) for i in range(days)]
        return HeatmapOut(
            days=[DayCount(date=d, cravings=cravings[d], ridden=ridden[d]) for d in out]
        )

    def hourly(self) -> HourlyOut:
        tz = self._tz()
        counts = [[0] * 24 for _ in range(7)]
        for s in self._cravings():
            local = s.started_at.astimezone(tz)
            counts[local.weekday()][local.hour] += 1
        return HourlyOut(counts=counts)

    def crest(self) -> CrestOut:
        pairs = [
            (s.intensity_start, s.intensity_end)
            for s in self._cravings()
            if s.intensity_start is not None and s.intensity_end is not None
        ]
        return CrestOut(
            n=len(pairs),
            avg_start=_avg([float(a) for a, _ in pairs]),
            avg_end=_avg([float(b) for _, b in pairs]),
        )

    def triggers(self) -> RatesOut:
        rows = [(s.trigger_node_id, s) for s in self._cravings() if s.trigger_node_id]
        titles = self.repo.node_titles({nid for nid, _ in rows})
        return _rates((nid, titles.get(nid, nid), s) for nid, s in rows)

    def actions(self) -> RatesOut:
        return _rates(self.repo.chosen_actions())

    def halt(self) -> HaltOut:
        checks = self.repo.halt_checks()
        return HaltOut(
            n=len(checks),
            hungry=sum(c.hungry for c in checks),
            angry=sum(c.angry for c in checks),
            lonely=sum(c.lonely for c in checks),
            tired=sum(c.tired for c in checks),
        )
