"""The app's HTML pages: thin adapters over the same services as /api/v1 (in-process, no HTTP).

Every route renders a full page (htmx boosts links/forms and swaps <body>), so refresh, deep
links and the system back button all work. Writes are POST -> 303 redirect -> GET.
"""

import re
from typing import Annotated

from fastapi import APIRouter, Form, Query
from fastapi.responses import HTMLResponse, RedirectResponse

from crest.api.v1.deps import Flow, Rules, Sessions, Stats
from crest.models.enums import EventTypeCode, SessionEntry, SessionOutcome
from crest.schemas.sessions import EventIn, HaltIn, NoteIn, SessionStart, SessionUpdate, SlipIn
from crest.web import render

router = APIRouter(include_in_schema=False)
SAFE_BACK = re.compile(r"^/s/[0-9a-f-]{36}(/[a-z0-9/-]*)?(\?[a-z0-9=&-]*)?$")
OptText = Annotated[str | None, Form(max_length=2000)]


def page(name: str, status: int = 200, **kw: object) -> HTMLResponse:
    return HTMLResponse(render(f"pages.{name}", **kw), status_code=status)


def go(url: str) -> RedirectResponse:
    return RedirectResponse(url, status_code=303)


def back_to(url: str | None, default: str) -> str:
    """Only ever redirect inside a session's own pages (no open redirects)."""
    return url if url and SAFE_BACK.match(url) else default


def _blank(v: str | None) -> str | None:
    return v.strip() or None if v else None


# ---- home, check-in ----------------------------------------------------------------------


@router.get("/")
def home(flow: Flow, sessions: Sessions) -> HTMLResponse:
    opened = sessions.open()
    return page("Home", greeting=flow.greeting().text, open=opened)


@router.post("/checkin")
def checkin(sessions: Sessions) -> RedirectResponse:
    sessions.start(SessionStart(entry=SessionEntry.OK_CHECKIN))
    return go("/checked-in")


@router.get("/checked-in")
def checked_in(stats: Stats) -> HTMLResponse:
    return page("CheckedIn", summary=stats.summary())


# ---- the craving path ----------------------------------------------------------------------


@router.get("/wave")
def wave() -> HTMLResponse:
    return page("Wave")


@router.post("/wave")
def start_wave(
    sessions: Sessions, intensity: Annotated[int | None, Form(ge=1, le=10)] = None
) -> RedirectResponse:
    s = sessions.start(SessionStart(entry=SessionEntry.CRAVING, intensity_start=intensity))
    return go(f"/s/{s.id}")


def _live(sessions: Sessions, sid: str) -> bool:
    return sessions.get(sid).outcome is None


@router.get("/s/{sid}", response_model=None)
def triggers(sid: str, flow: Flow, sessions: Sessions) -> HTMLResponse | RedirectResponse:
    if not _live(sessions, sid):
        return go("/")
    return page("Triggers", sid=sid, triggers=flow.tree().triggers)


@router.post("/s/{sid}/trigger")
def choose_trigger(
    sid: str, sessions: Sessions, node_id: Annotated[str, Form()]
) -> RedirectResponse:
    sessions.update(sid, SessionUpdate(trigger_node_id=node_id))
    return go(f"/s/{sid}/n/{node_id}")


@router.get("/s/{sid}/n/{node_id}", response_model=None)
def node(sid: str, node_id: str, flow: Flow, sessions: Sessions) -> HTMLResponse | RedirectResponse:
    if not _live(sessions, sid):
        return go("/")
    detail = flow.node(node_id)
    sessions.add_event(sid, EventIn(type=EventTypeCode.NODE_VIEWED, node_id=node_id))
    picks = [{"id": a.id, "title": a.title} for a in detail.actions]
    return page("Node", sid=sid, node=detail.node, pick_items=picks)


@router.get("/s/{sid}/a/{action_id}", response_model=None)
def action(
    sid: str,
    action_id: str,
    flow: Flow,
    sessions: Sessions,
    parent: Annotated[str | None, Query(alias="from", pattern=r"^[a-z0-9-]+$")] = None,
    r: Annotated[int | None, Query(ge=1, le=500)] = None,
    saved: Annotated[str | None, Query(pattern=r"^[a-z]+$")] = None,
) -> HTMLResponse | RedirectResponse:
    if not _live(sessions, sid):
        return go("/")
    act = flow.node(action_id).node
    if saved is None:  # first visit, not the redirect after saving a prompt
        if r is not None:
            sessions.add_event(
                sid,
                EventIn(
                    type=EventTypeCode.RANDOM_PICK, node_id=action_id, payload={"candidates": r}
                ),
            )
        sessions.add_event(sid, EventIn(type=EventTypeCode.ACTION_CHOSEN, node_id=action_id))
    here = f"/s/{sid}/a/{action_id}" + (f"?from={parent}" if parent else "")
    return page(
        "Action",
        sid=sid,
        action=act,
        parent=parent,
        here=here,
        saved=saved,
        reasons=flow.reasons(),
    )


@router.post("/s/{sid}/halt")
def halt(
    sid: str,
    sessions: Sessions,
    back: Annotated[str, Form()],
    hungry: Annotated[bool, Form()] = False,
    angry: Annotated[bool, Form()] = False,
    lonely: Annotated[bool, Form()] = False,
    tired: Annotated[bool, Form()] = False,
) -> RedirectResponse:
    sessions.halt(sid, HaltIn(hungry=hungry, angry=angry, lonely=lonely, tired=tired))
    return go(_with(back_to(back, f"/s/{sid}"), "saved=halt"))


@router.post("/s/{sid}/note")
def note(
    sid: str,
    sessions: Sessions,
    back: Annotated[str, Form()],
    body: OptText = None,
    node_id: Annotated[str | None, Form()] = None,
) -> RedirectResponse:
    if text := _blank(body):
        sessions.note(sid, NoteIn(body=text, node_id=node_id))
    return go(_with(back_to(back, f"/s/{sid}"), "saved=note"))


@router.post("/s/{sid}/rate")
def rate(
    sid: str,
    sessions: Sessions,
    back: Annotated[str, Form()],
    intensity: Annotated[int | None, Form(ge=1, le=10)] = None,
) -> RedirectResponse:
    if intensity is not None:
        sessions.update(sid, SessionUpdate(intensity_end=intensity))
    return go(_with(back_to(back, f"/s/{sid}"), "saved=rating"))


@router.post("/s/{sid}/mark")
def mark(
    sid: str, rules: Rules, counter: Annotated[str, Form()], back: Annotated[str, Form()]
) -> RedirectResponse:
    rules.mark(counter, sid)
    return go(back_to(back, f"/s/{sid}"))


def _with(url: str, query: str) -> str:
    base = url.split("saved=")[0].rstrip("?&")
    return f"{base}{'&' if '?' in base else '?'}{query}"


# ---- close-out -------------------------------------------------------------------------------


@router.get("/s/{sid}/close", response_model=None)
def close(sid: str, sessions: Sessions) -> HTMLResponse | RedirectResponse:
    if not _live(sessions, sid):
        return go("/")
    return page("Close", sid=sid)


@router.post("/s/{sid}/close")
def close_out(
    sid: str, sessions: Sessions, intensity: Annotated[int | None, Form(ge=1, le=10)] = None
) -> RedirectResponse:
    sessions.update(sid, SessionUpdate(intensity_end=intensity, outcome=SessionOutcome.RODE_IT_OUT))
    return go(f"/s/{sid}/ridden")


@router.get("/s/{sid}/ridden")
def ridden(sid: str, sessions: Sessions, stats: Stats) -> HTMLResponse:
    return page("Ridden", session=sessions.get(sid), summary=stats.summary())


# ---- "I slipped" (always reachable) --------------------------------------------------------


@router.get("/slip")
def slip(
    flow: Flow,
    sessions: Sessions,
    sid: Annotated[str | None, Query(pattern=r"^[0-9a-f-]{36}$")] = None,
) -> HTMLResponse:
    current = sessions.get(sid) if sid else None
    return page("Slip", sid=sid, current=current, triggers=flow.tree().triggers)


@router.post("/slip")
def log_slip(
    sessions: Sessions,
    sid: Annotated[str | None, Form()] = None,
    trigger_node_id: Annotated[str | None, Form()] = None,
    next_time_note: OptText = None,
) -> RedirectResponse:
    data = SlipIn(trigger_node_id=_blank(trigger_node_id), next_time_note=_blank(next_time_note))
    sessions.slip(_blank(sid), data)
    return go("/slip/logged")


@router.get("/slip/logged")
def slip_logged() -> HTMLResponse:
    return page("SlipLogged")
