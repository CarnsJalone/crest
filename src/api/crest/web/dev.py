"""Dev-only pages (never mounted in prod): the component gallery."""

from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from api.crest.web import render

router = APIRouter(prefix="/dev", include_in_schema=False)

DEMO_ITEMS = [
    {"id": "box-breathing", "title": "Box breathing"},
    {"id": "cold-water", "title": "Splash cold water on your face"},
    {"id": "call-someone", "title": "Text or call someone you trust"},
]

DEMO_PRINCIPLES = [
    {
        "id": "urges-pass",
        "name": "Urges pass",
        "description": "Every wave rises, crests and falls.",
    },
    {"id": "be-kind", "name": "Be kind to yourself", "description": None},
]


@router.get("/components", response_class=HTMLResponse)
def gallery() -> HTMLResponse:
    return HTMLResponse(
        render("dev.Gallery", demo_items=DEMO_ITEMS, demo_principles=DEMO_PRINCIPLES)
    )
