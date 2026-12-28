"""Insights, for one user. Days and hours use their timezone; test sessions never count."""

from collections import defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from statistics import fmean
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from crest.models.base import utcnow
from crest.models.enums.session_entry import SessionEntry
from crest.models.enums.session_outcome import SessionOutcome
from crest.models.urge_session import UrgeSession
from crest.models.user import User
from crest.repositories.config import ConfigRepo
from crest.repositories.stats import StatsRepo
from crest.schemas.stats import (
    Bucket,
    CrestOut,
    CrestPoint,
    DayCount,
    HeatmapOut,
    HistoryItem,
    HistoryOut,
    HourlyOut,
    IdName,
    ItemRate,
    OutcomesOut,
    RangeCounts,
    RatesOut,
    SummaryOut,
    TrendBucket,
    TrendOut,
)
from crest.services.errors import Invalid

RODE, SLIPPED = SessionOutcome.RODE_IT_OUT, SessionOutcome.SLIPPED
DEFAULT_DAYS = 90
MAX_DAYS = 3 * 366  # the longest range a report may ask for
PAGE_MAX = 200


@dataclass(frozen=True)
class DateRange:
    """Inclusive local dates (the user's timezone)."""

    start: date
    end: date


def bucket_start(d: date, bucket: Bucket) -> date:
    if bucket == "week":
        return d - timedelta(days=d.weekday())
    if bucket == "month":
        return d.replace(day=1)
    return d


def _next_bucket(d: date, bucket: Bucket) -> date:
    if bucket == "day":
        return d + timedelta(days=1)
    if bucket == "week":
        return d + timedelta(days=7)
    return date(d.year + d.month // 12, d.month % 12 + 1, 1)


def bucket_starts(window: DateRange, bucket: Bucket) -> list[date]:
    out, d = [], bucket_start(window.start, bucket)
    while d <= window.end:
        out.append(d)
        d = _next_bucket(d, bucket)
    return out


def _avg(xs: list[float]) -> float | None:
    return round(fmean(xs), 2) if xs else None


def _rates(rows: Iterable[tuple[str, str, UrgeSession]]) -> RatesOut:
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
        ItemRate(
            id=nid,
            name=titles[nid],
            count=count[nid],
            rode_it_out=rode[nid],
            rate=round(rode[nid] / closed[nid], 3) if closed[nid] else None,
        )
        for nid in count
    ]
    items.sort(key=lambda r: (-r.count, r.id))
    return RatesOut(items=items)


def _cursor(s: UrgeSession) -> str:
    return f"{s.started_at.astimezone(UTC).isoformat()}|{s.id}"


def _parse_cursor(cursor: str) -> tuple[datetime, str]:
    ts, _, sid = cursor.partition("|")
    try:
        when = datetime.fromisoformat(ts)
    except ValueError:
        when = None
    if when is None or when.tzinfo is None or not sid:
        raise Invalid("cursor: not a cursor from a previous page")
    return when, sid


class StatsService:
    def __init__(self, session: Session, now: Callable[[], datetime] = utcnow, *, user: User):
        self.repo, self.config, self.now = StatsRepo(session, user.id), ConfigRepo(session), now
        self.timezone = user.timezone

    def _tz(self) -> ZoneInfo:
        """Days and hours are the user's own, wherever they live."""
        return ZoneInfo(self.timezone)

    def _day(self, ts: datetime) -> date:
        return ts.astimezone(self._tz()).date()

    def window(self, start: date | None = None, end: date | None = None) -> DateRange:
        """Resolve optional `from`/`to`: default is the last 90 days ending today.

        A start older than the cap is first pulled up to the first recorded session (so an
        "all time" request works); a range that is still too long is refused.
        """
        end = end or self._day(self.now())
        start = start or end - timedelta(days=DEFAULT_DAYS - 1)
        if start > end:
            raise Invalid("from must not be after to")
        if (end - start).days >= MAX_DAYS:
            first = self.repo.first_started_at()
            start = max(start, self._day(first)) if first else end
            start = min(start, end)
            if (end - start).days >= MAX_DAYS:
                raise Invalid(f"the range can be at most {MAX_DAYS} days")
        return DateRange(start, end)

    def _in(self, sessions: Iterable[UrgeSession], w: DateRange) -> list[UrgeSession]:
        return [s for s in sessions if w.start <= self._day(s.started_at) <= w.end]

    def _cravings(self, w: DateRange | None = None) -> list[UrgeSession]:
        found = [s for s in self.repo.sessions() if s.entry is SessionEntry.CRAVING]
        return self._in(found, w) if w else found

    @staticmethod
    def _counts(sessions: Iterable[UrgeSession]) -> RangeCounts:
        found = list(sessions)
        cravings = [s for s in found if s.entry is SessionEntry.CRAVING]
        return RangeCounts(
            cravings=len(cravings),
            ridden=sum(s.outcome is RODE for s in cravings),
            slipped=sum(s.outcome is SLIPPED for s in cravings),
            checkins=sum(s.entry is SessionEntry.OK_CHECKIN for s in found),
        )

    def summary(self, window: DateRange | None = None) -> SummaryOut:
        tz, now = self._tz(), self.now()
        window = window or self.window()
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
            range=self._counts(self._in(sessions, window)),
        )

    def trend(self, window: DateRange, bucket: Bucket = "week") -> TrendOut:
        groups: dict[date, list[UrgeSession]] = defaultdict(list)
        for s in self._in(self.repo.sessions(), window):
            groups[bucket_start(self._day(s.started_at), bucket)].append(s)
        return TrendOut(
            bucket=bucket,
            buckets=[
                TrendBucket(start=d, **self._counts(groups[d]).model_dump())
                for d in bucket_starts(window, bucket)
            ],
        )

    def outcomes(self, window: DateRange) -> OutcomesOut:
        cravings = self._cravings(window)
        return OutcomesOut(
            rode_it_out=sum(s.outcome is RODE for s in cravings),
            slipped=sum(s.outcome is SLIPPED for s in cravings),
            abandoned=sum(s.outcome is SessionOutcome.ABANDONED for s in cravings),
            open=sum(s.outcome is None for s in cravings),
        )

    def heatmap(self, window: DateRange) -> HeatmapOut:
        cravings: dict[date, int] = defaultdict(int)
        ridden: dict[date, int] = defaultdict(int)
        slipped: dict[date, int] = defaultdict(int)
        for s in self._cravings(window):
            d = self._day(s.started_at)
            cravings[d] += 1
            ridden[d] += s.outcome is RODE
            slipped[d] += s.outcome is SLIPPED
        days = (window.end - window.start).days + 1
        return HeatmapOut(
            days=[
                DayCount(date=d, cravings=cravings[d], ridden=ridden[d], slipped=slipped[d])
                for d in (window.start + timedelta(days=i) for i in range(days))
            ]
        )

    def hourly(self, window: DateRange) -> HourlyOut:
        tz = self._tz()
        counts = [[0] * 24 for _ in range(7)]
        for s in self._cravings(window):
            local = s.started_at.astimezone(tz)
            counts[local.weekday()][local.hour] += 1
        return HourlyOut(counts=counts)

    def crest(self, window: DateRange, bucket: Bucket = "week") -> CrestOut:
        def rated(sessions: Iterable[UrgeSession]) -> list[tuple[int, int]]:
            return [
                (s.intensity_start, s.intensity_end)
                for s in sessions
                if s.intensity_start is not None and s.intensity_end is not None
            ]

        def stats(pairs: list[tuple[int, int]]) -> tuple[int, float | None, float | None]:
            return (
                len(pairs),
                _avg([float(a) for a, _ in pairs]),
                _avg([float(b) for _, b in pairs]),
            )

        cravings = self._cravings(window)
        groups: dict[date, list[UrgeSession]] = defaultdict(list)
        for s in cravings:
            groups[bucket_start(self._day(s.started_at), bucket)].append(s)
        n, avg_start, avg_end = stats(rated(cravings))
        series = []
        for d in bucket_starts(window, bucket):
            bn, bs, be = stats(rated(groups[d]))
            series.append(CrestPoint(start=d, n=bn, avg_start=bs, avg_end=be))
        return CrestOut(n=n, avg_start=avg_start, avg_end=avg_end, bucket=bucket, series=series)

    def swells(self, window: DateRange) -> RatesOut:
        rows = [(s.swell_id, s) for s in self._cravings(window) if s.swell_id]
        names = self.repo.swell_names({sid for sid, _ in rows})
        return _rates((sid, names.get(sid, sid), s) for sid, s in rows)

    def breaks(self, window: DateRange) -> RatesOut:
        return _rates(
            r
            for r in self.repo.viewed_breaks()
            if window.start <= self._day(r[2].started_at) <= window.end
        )

    def history(
        self,
        *,
        start: date | None = None,
        end: date | None = None,
        kind: SessionEntry | None = None,
        cursor: str | None = None,
        limit: int = 50,
    ) -> HistoryOut:
        """Newest first, paged by an opaque `cursor`. No default date range."""
        if start and end and start > end:
            raise Invalid("from must not be after to")
        tz = self._tz()

        def midnight(d: date) -> datetime:
            return datetime.combine(d, time.min, tzinfo=tz).astimezone(UTC)

        limit = max(1, min(limit, PAGE_MAX))
        found = self.repo.page(
            entry=kind,
            start=midnight(start) if start else None,
            end=midnight(end + timedelta(days=1)) if end else None,
            after=_parse_cursor(cursor) if cursor else None,
            limit=limit + 1,
        )
        more, page = len(found) > limit, found[:limit]
        names = self.repo.swell_names({s.swell_id for s in page if s.swell_id})
        viewed = self.repo.break_names_for([s.id for s in page])
        return HistoryOut(
            items=[
                HistoryItem(
                    id=s.id,
                    started_at=s.started_at,
                    kind=s.entry,
                    swell=IdName(id=s.swell_id, name=names.get(s.swell_id, s.swell_id))
                    if s.swell_id
                    else None,
                    outcome=s.outcome,
                    intensity_start=s.intensity_start,
                    intensity_end=s.intensity_end,
                    breaks=[IdName(id=b, name=n) for b, n in viewed.get(s.id, [])],
                )
                for s in page
            ],
            next_cursor=_cursor(page[-1]) if more else None,
        )
