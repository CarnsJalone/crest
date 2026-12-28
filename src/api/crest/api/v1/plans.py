"""Planned check-ins."""

from fastapi import APIRouter, Response, status

from crest.api.v1.deps import Plans
from crest.schemas.plans.plan_in import PlanIn
from crest.schemas.plans.plan_out import PlanOut
from crest.schemas.sessions.session_out import SessionOut

router = APIRouter(prefix="/plans", tags=["plans"])  # members
NO_CONTENT = status.HTTP_204_NO_CONTENT


@router.get("/next", response_model=PlanOut | None)
def next_plan(svc: Plans) -> PlanOut | None:
    """The pending plan, or null."""
    return svc.current()


@router.put("/next", response_model=PlanOut)
def plan_next(data: PlanIn, svc: Plans) -> PlanOut:
    """Ask for a check-in the next time it is `hour` o'clock. Replaces any pending plan."""
    return svc.put(data)


@router.delete("/next", status_code=NO_CONTENT)
def cancel_plan(svc: Plans) -> Response:
    svc.cancel()
    return Response(status_code=NO_CONTENT)


@router.post("/{plan_id}/seen", status_code=NO_CONTENT)
def plan_seen(plan_id: str, svc: Plans) -> Response:
    """The app showed it; nothing else needs to send it. Safe to call twice."""
    svc.seen(plan_id)
    return Response(status_code=NO_CONTENT)


@router.post("/{plan_id}/calm", status_code=NO_CONTENT)
def plan_calm(plan_id: str, svc: Plans) -> Response:
    """Waters are calm: answer the plan and record nothing."""
    svc.calm(plan_id)
    return Response(status_code=NO_CONTENT)


@router.post("/{plan_id}/start", response_model=SessionOut, status_code=status.HTTP_201_CREATED)
def plan_start(plan_id: str, svc: Plans) -> SessionOut:
    """Ride it: the open wave or a new one, with the planned break running. 409 `conflict` if the
    plan was already answered."""
    return svc.start(plan_id)
