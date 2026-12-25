"""Read/write access to break runs and the check-back that belongs to one."""

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from crest.models.break_run import BreakRun
from crest.models.check_back import CheckBack
from crest.models.enums.break_result import BreakResult
from crest.models.enums.check_back_reason import CheckBackReason
from crest.models.enums.check_back_status import CheckBackStatus
from crest.models.urge_session import UrgeSession


class BreakRunRepo:
    def __init__(self, session: Session, user_id: str | None):
        self.s = session
        self.user_id = user_id  # whose waves `last_game` looks at; None is everyone

    def add_run(self, run: BreakRun) -> None:
        self.s.add(run)

    def active_run(self, session_id: str) -> BreakRun | None:
        """The unfinished run on a wave (there is at most one)."""
        return self.s.scalar(
            select(BreakRun).where(
                BreakRun.session_id == session_id, BreakRun.finished_at.is_(None)
            )
        )

    def next_position(self, session_id: str) -> int:
        """The place the next break takes in this wave's order (1-based)."""
        top = self.s.scalar(
            select(func.max(BreakRun.position)).where(BreakRun.session_id == session_id)
        )
        return (top or 0) + 1

    def runs(self, session_id: str) -> list[BreakRun]:
        """Every break of a wave, in the order they were started."""
        return list(
            self.s.scalars(
                select(BreakRun)
                .where(BreakRun.session_id == session_id)
                .order_by(BreakRun.position)
            )
        )

    def last_game(self) -> str | None:
        """The game of the most recently started run that had one, across this user's waves."""
        q = select(BreakRun.game).where(BreakRun.game.is_not(None))
        if self.user_id is not None:
            q = q.join(UrgeSession, UrgeSession.id == BreakRun.session_id).where(
                UrgeSession.user_id == self.user_id
            )
        return self.s.scalar(
            q.order_by(BreakRun.started_at.desc(), BreakRun.position.desc()).limit(1)
        )

    def game_plays(self, run: BreakRun) -> int:
        """How many runs of the same game this user started before this one (this one excluded)."""
        if run.game is None:
            return 0
        q = (
            select(func.count())
            .select_from(BreakRun)
            .where(
                BreakRun.game == run.game,
                BreakRun.id != run.id,
                or_(
                    BreakRun.started_at < run.started_at,
                    and_(BreakRun.started_at == run.started_at, BreakRun.id < run.id),
                ),
            )
        )
        if self.user_id is not None:
            q = q.join(UrgeSession, UrgeSession.id == BreakRun.session_id).where(
                UrgeSession.user_id == self.user_id
            )
        return self.s.scalar(q) or 0

    def latest_finished(self, session_id: str) -> BreakRun | None:
        """The latest finished run that was not swapped away (`skipped`)."""
        return self.s.scalar(
            select(BreakRun)
            .where(
                BreakRun.session_id == session_id,
                BreakRun.finished_at.is_not(None),
                BreakRun.result != BreakResult.SKIPPED,
            )
            .order_by(BreakRun.position.desc())
            .limit(1)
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
