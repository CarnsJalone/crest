"""Read/write access to break runs and the check-back that belongs to one."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from crest.models.break_run import BreakRun
from crest.models.check_back import CheckBack
from crest.models.enums.check_back_reason import CheckBackReason
from crest.models.enums.check_back_status import CheckBackStatus


class BreakRunRepo:
    def __init__(self, session: Session):
        self.s = session

    def add_run(self, run: BreakRun) -> None:
        self.s.add(run)

    def get_run(self, run_id: str) -> BreakRun | None:
        return self.s.get(BreakRun, run_id)

    def active_run(self, session_id: str) -> BreakRun | None:
        """The unfinished run on a wave (there is at most one)."""
        return self.s.scalar(
            select(BreakRun).where(
                BreakRun.session_id == session_id, BreakRun.finished_at.is_(None)
            )
        )

    def timer_check_backs(self, run_id: str, *, pending_only: bool = False) -> list[CheckBack]:
        """The break-timer check-backs of a run that are still unresolved, newest last."""
        wanted = (
            [CheckBackStatus.PENDING]
            if pending_only
            else [CheckBackStatus.PENDING, CheckBackStatus.DISPATCHED]
        )
        return list(
            self.s.scalars(
                select(CheckBack)
                .where(
                    CheckBack.break_run_id == run_id,
                    CheckBack.reason == CheckBackReason.BREAK_TIMER,
                    CheckBack.status.in_(wanted),
                )
                .order_by(CheckBack.created_at)
            )
        )
