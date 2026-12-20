from typing import Any

from fastapi import APIRouter, Body

from crest.api.v1.deps import Flow
from crest.schemas.flow import (
    GreetingOut,
    NodeDetail,
    ProfileOut,
    RandomPick,
    ReasonOut,
    TreeOut,
    ValidationOut,
)

router = APIRouter(tags=["flow"])


@router.get("/profile", response_model=ProfileOut)
def get_profile(svc: Flow) -> ProfileOut:
    return svc.profile()


@router.get("/greeting", response_model=GreetingOut)
def get_greeting(svc: Flow) -> GreetingOut:
    return svc.greeting()


@router.get("/reasons", response_model=list[ReasonOut])
def get_reasons(svc: Flow) -> list[ReasonOut]:
    return svc.reasons()


@router.get("/flow/tree", response_model=TreeOut)
def get_tree(svc: Flow) -> TreeOut:
    return svc.tree()


@router.get("/flow/nodes/{node_id}", response_model=NodeDetail)
def get_node(node_id: str, svc: Flow) -> NodeDetail:
    return svc.node(node_id)


@router.get("/flow/nodes/{node_id}/random", response_model=RandomPick)
def get_random_action(node_id: str, svc: Flow) -> RandomPick:
    """The "I can't decide" pick. Log it with a `random_pick` event if you show it."""
    return svc.random_action(node_id)


@router.get("/flow/schema")
def get_schema(svc: Flow) -> dict[str, Any]:
    return svc.schema()


@router.post("/flow/validate", response_model=ValidationOut)
def validate_flow(svc: Flow, document: dict[str, Any] = Body(...)) -> ValidationOut:  # noqa: B008
    return svc.validate(document)
