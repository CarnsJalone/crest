"""Read access to planned check-ins."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from crest.models.enums.check_back_status import CheckBackStatus
from crest.models.wave_plan import WavePlan


class PlanRepo:
    """One account's plans. `user_id` of None is everyone's, which only the worker asks for."""

    def __init__(self, session: Session, user_id: str | None):
        self.s = session
        self.user_id = user_id

    def get(self, plan_id: str) -> WavePlan | None:
        """Someone else's plan is simply not found."""
        row = self.s.get(WavePlan, plan_id)
        if row is None or (self.user_id is not None and row.user_id != self.user_id):
            return None
        return row

    def pending(self) -> list[WavePlan]:
        """Unresolved plans, soonest first."""
        q = select(WavePlan).where(WavePlan.status == CheckBackStatus.PENDING)
        if self.user_id is not None:
            q = q.where(WavePlan.user_id == self.user_id)
        return list(self.s.scalars(q.order_by(WavePlan.due_at, WavePlan.created_at)))
