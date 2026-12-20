"""Dev-only pages (never mounted in prod): the component gallery."""

from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from crest.schemas.flow import RuleStatus
from crest.web import render

router = APIRouter(prefix="/dev", include_in_schema=False)

SAMPLE_GATES = {
    "open": RuleStatus(
        rule_id="interval-rule",
        label="Interval rule",
        counter="marked-day",
        min_interval_days=3,
        last_mark_at=None,
        days_since=None,
        allowed=True,
        next_allowed_on=None,
    ),
    "closed": RuleStatus(
        rule_id="interval-rule",
        label="Interval rule",
        counter="marked-day",
        min_interval_days=3,
        last_mark_at=None,
        days_since=2,
        allowed=False,
        next_allowed_on=None,
    ),
}

DEMO_ITEMS = [
    {"id": "box-breathing", "title": "Box breathing"},
    {"id": "cold-water", "title": "Splash cold water on your face"},
    {"id": "call-someone", "title": "Text or call someone you trust"},
]

DEMO_REASONS = [
    {"id": "waves-pass", "text": "Urges rise, peak and fade. This one will too."},
    {"id": "values", "text": "You're choosing the life you actually want."},
]


@router.get("/components", response_class=HTMLResponse)
def gallery() -> HTMLResponse:
    return HTMLResponse(
        render("dev.Gallery", gates=SAMPLE_GATES, demo_items=DEMO_ITEMS, demo_reasons=DEMO_REASONS)
    )
