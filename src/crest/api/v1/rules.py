from typing import Annotated

from fastapi import APIRouter, Path, status

from crest.api.v1.deps import Rules
from crest.schemas.flow import RuleStatus
from crest.schemas.sessions import CounterMarkIn, CounterMarkOut

router = APIRouter(tags=["rules"])
Counter = Annotated[str, Path(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=64)]


@router.get("/rules", response_model=list[RuleStatus])
def list_rules(svc: Rules) -> list[RuleStatus]:
    return svc.statuses()


@router.get("/rules/{rule_id}/status", response_model=RuleStatus)
def rule_status(rule_id: str, svc: Rules) -> RuleStatus:
    return svc.status(rule_id)


@router.post(
    "/counters/{counter}/marks", response_model=CounterMarkOut, status_code=status.HTTP_201_CREATED
)
def mark_counter(counter: Counter, data: CounterMarkIn, svc: Rules) -> CounterMarkOut:
    return svc.mark(counter, data.session_id, data.ts)
