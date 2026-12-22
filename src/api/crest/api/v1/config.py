from typing import Annotated, Any

from fastapi import APIRouter, Body, Query

from crest.api.v1.deps import Config, CurrentUser
from crest.models.enums.principle_scope import PrincipleScope
from crest.schemas.config import (
    BreakDetail,
    GreetingOut,
    PrincipleOut,
    ProfileOut,
    RandomPick,
    SwellDetail,
    SwellsOut,
    ValidationOut,
)

router = APIRouter(tags=["config"])  # members
admin_router = APIRouter(tags=["config"])  # admins


@router.get("/profile", response_model=ProfileOut)
def profile(svc: Config) -> ProfileOut:
    return svc.profile()


@router.get("/greeting", response_model=GreetingOut)
def greeting(svc: Config, user: CurrentUser) -> GreetingOut:
    return svc.greeting(user.display_name)


@router.get("/swells", response_model=SwellsOut)
def swells(svc: Config) -> SwellsOut:
    return svc.swells()


@router.get("/swells/{swell_id}", response_model=SwellDetail)
def swell(swell_id: str, svc: Config) -> SwellDetail:
    """A swell and the breaks it offers, in order."""
    return svc.swell(swell_id)


@router.get("/swells/{swell_id}/random", response_model=RandomPick)
def random_break(swell_id: str, svc: Config) -> RandomPick:
    """ "I can't decide": one of the swell's breaks, picked at random."""
    return svc.random_break(swell_id)


@router.get("/breaks/{break_id}", response_model=BreakDetail)
def break_(break_id: str, svc: Config) -> BreakDetail:
    return svc.break_(break_id)


@router.get("/principles", response_model=list[PrincipleOut])
def principles(
    svc: Config, scope: Annotated[PrincipleScope | None, Query()] = None
) -> list[PrincipleOut]:
    return svc.principles(scope)


@admin_router.get("/config/schema/{kind}")
def schema(kind: str, svc: Config) -> dict[str, Any]:
    """JSON Schema for crest | swell | break | principle files."""
    return svc.schema(kind)


@admin_router.post("/config/validate", response_model=ValidationOut)
def validate(data: Annotated[Any, Body()], svc: Config) -> ValidationOut:
    """Validate `{crest, swells[], breaks[], principles[]}` without saving anything."""
    return svc.validate(data)
