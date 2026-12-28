"""Read access behind the Reports pages (the waves themselves come from `StatsRepo`)."""

from typing import cast

from sqlalchemy import select
from sqlalchemy.orm import Session

from crest.models.break_run import BreakRun
from crest.models.enums.break_result import BreakResult
from crest.models.report_settings import ReportSettings
from crest.models.urge_session import UrgeSession


class ReportRepo:
    def __init__(self, session: Session, user_id: str):
        self.s = session
        self.user_id = user_id

    def settings(self) -> ReportSettings | None:
        return self.s.get(ReportSettings, self.user_id)

    def rated_runs(self) -> list[tuple[str, int, int]]:
        """(break_id, before, after) for every finished, rated run that was not swapped away,
        on this person's real waves."""
        rows = self.s.execute(
            select(BreakRun.break_id, BreakRun.intensity_before, BreakRun.intensity_after)
            .join(UrgeSession, UrgeSession.id == BreakRun.session_id)
            .where(
                UrgeSession.user_id == self.user_id,
                UrgeSession.is_test.is_(False),
                BreakRun.finished_at.is_not(None),
                BreakRun.result != BreakResult.SKIPPED,
                BreakRun.intensity_before.is_not(None),
                BreakRun.intensity_after.is_not(None),
            )
        )
        # The `is_not(None)` filters above mean both numbers are there.
        return [(bid, cast(int, before), cast(int, after)) for bid, before, after in rows]
