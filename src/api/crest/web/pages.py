"""The app's HTML pages: thin adapters over the same services as /api/v1 (in-process, no HTTP).

Every route renders a full page (htmx boosts links/forms and swaps <body>), so refresh, deep
links and the system back button all work. Writes are POST -> 303 redirect -> GET, and a POST
against a session that has already closed just redirects somewhere sensible instead of failing.
"""

from typing import Annotated

from fastapi import APIRouter, Form, Query
from fastapi.responses import HTMLResponse, RedirectResponse

from api.crest.api.v1.deps import Config, Sessions, Stats
from api.crest.models.enums import EventTypeCode, PrincipleScope, SessionEntry, SessionOutcome
from api.crest.schemas.sessions import EventIn, SessionOut, SessionStart, SessionUpdate, SlipIn
from api.crest.web import render

router = APIRouter(include_in_schema=False)
Resp = HTMLResponse | RedirectResponse
SLUG = r"^[a-z0-9]+(-[a-z0-9]+)*$"


def page(name: str, status: int = 200, **kw: object) -> HTMLResponse:
    return HTMLResponse(render(f"pages.{name}", **kw), status_code=status)


def go(url: str) -> RedirectResponse:
    return RedirectResponse(url, status_code=303)


def _blank(v: str | None) -> str | None:
    return v.strip() or None if v else None


def _live(sessions: Sessions, sid: str) -> SessionOut | None:
    """The session if it is an open craving; None means "nothing to do here, go home"."""
    s = sessions.get(sid)
    return s if s.outcome is None and s.entry is SessionEntry.CRAVING else None


# ---- home, check-in ----------------------------------------------------------------------


@router.get("/")
def home(config: Config, sessions: Sessions) -> HTMLResponse:
    return page("Home", greeting=config.greeting().text, open=sessions.open())


@router.post("/checkin")
def checkin(sessions: Sessions) -> RedirectResponse:
    sessions.start(SessionStart(entry=SessionEntry.OK_CHECKIN))
    return go("/checked-in")


@router.get("/checked-in")
def checked_in(stats: Stats) -> HTMLResponse:
    return page("CheckedIn", summary=stats.summary())


# ---- the craving path: swell -> (rate) -> breaks -> close ----------------------------------


@router.post("/wave")
def start_wave(sessions: Sessions) -> RedirectResponse:
    return go(f"/s/{sessions.start(SessionStart(entry=SessionEntry.CRAVING)).id}")


@router.get("/s/{sid}", response_model=None)
def swells(sid: str, config: Config, sessions: Sessions) -> Resp:
    if not _live(sessions, sid):
        return go("/")
    return page("Swells", sid=sid, swells=config.swells().swells)


@router.post("/s/{sid}/swell")
def choose_swell(
    sid: str,
    config: Config,
    sessions: Sessions,
    swell_id: Annotated[str, Form(pattern=SLUG)],
) -> RedirectResponse:
    if not _live(sessions, sid):
        return go("/")
    sessions.update(sid, SessionUpdate(swell_id=swell_id))
    return go(f"/s/{sid}/rate" if config.swell(swell_id).swell.intensity else f"/s/{sid}/w")


@router.get("/s/{sid}/rate", response_model=None)
def rate(sid: str, config: Config, sessions: Sessions) -> Resp:
    s = _live(sessions, sid)
    if not s:
        return go("/")
    if not s.swell_id or not config.swell(s.swell_id).swell.intensity:
        return go(f"/s/{sid}/w" if s.swell_id else f"/s/{sid}")
    return page("Rate", sid=sid, value=s.intensity_start)


@router.post("/s/{sid}/rate")
def save_rating(
    sid: str,
    sessions: Sessions,
    intensity: Annotated[int | None, Form(ge=1, le=10)] = None,
) -> RedirectResponse:
    if not _live(sessions, sid):
        return go("/")
    if intensity is not None:
        sessions.update(sid, SessionUpdate(intensity_start=intensity))
    return go(f"/s/{sid}/w")


@router.get("/s/{sid}/w", response_model=None)
def swell(sid: str, config: Config, sessions: Sessions) -> Resp:
    s = _live(sessions, sid)
    if not s:
        return go("/")
    if not s.swell_id:
        return go(f"/s/{sid}")
    detail = config.swell(s.swell_id)
    picks = [{"id": b.id, "title": b.name} for b in detail.breaks]
    return page(
        "Swell",
        sid=sid,
        swell=detail.swell,
        breaks=detail.breaks,
        picks=picks,
        remember=config.principles(PrincipleScope.GLOBAL),
    )


@router.post("/s/{sid}/pick")
def pick(
    sid: str,
    sessions: Sessions,
    break_id: Annotated[str, Form(pattern=SLUG)],
    candidates: Annotated[int, Form(ge=1, le=500)],
) -> RedirectResponse:
    if not _live(sessions, sid):
        return go("/")
    event = EventIn(
        type=EventTypeCode.RANDOM_PICK, break_id=break_id, payload={"candidates": candidates}
    )
    sessions.add_event(sid, event)
    return go(f"/s/{sid}/b/{break_id}")


@router.get("/s/{sid}/b/{break_id}", response_model=None)
def break_page(sid: str, break_id: str, config: Config, sessions: Sessions) -> Resp:
    s = _live(sessions, sid)
    if not s:
        return go("/")
    if not s.swell_id:
        return go(f"/s/{sid}")
    if not config.offers_break(s.swell_id, break_id, s.config_version_id):
        return go(f"/s/{sid}/w")
    detail = config.break_(break_id)
    sessions.add_event(sid, EventIn(type=EventTypeCode.BREAK_VIEWED, break_id=break_id, once=True))
    return page(
        "Break",
        sid=sid,
        chosen=detail.chosen,
        principles=detail.principles,
        remember=config.principles(PrincipleScope.GLOBAL),
    )


# ---- close-out -----------------------------------------------------------------------------


@router.get("/s/{sid}/close", response_model=None)
def close(sid: str, config: Config, sessions: Sessions) -> Resp:
    s = _live(sessions, sid)
    if not s:
        return go("/")
    rating = config.swell(s.swell_id).swell.intensity if s.swell_id else True
    return page("Close", sid=sid, rating=rating)


@router.post("/s/{sid}/close")
def close_out(
    sid: str, sessions: Sessions, intensity: Annotated[int | None, Form(ge=1, le=10)] = None
) -> RedirectResponse:
    s = sessions.get(sid)
    if s.outcome is not None or s.entry is not SessionEntry.CRAVING:  # double tap, or back button
        return go(f"/s/{sid}/ridden" if s.outcome is SessionOutcome.RODE_IT_OUT else "/")
    sessions.update(sid, SessionUpdate(intensity_end=intensity, outcome=SessionOutcome.RODE_IT_OUT))
    return go(f"/s/{sid}/ridden")


@router.get("/s/{sid}/ridden", response_model=None)
def ridden(sid: str, sessions: Sessions, stats: Stats) -> Resp:
    s = sessions.get(sid)
    if s.outcome is not SessionOutcome.RODE_IT_OUT:
        return go("/")
    return page("Ridden", session=s, summary=stats.summary())


# ---- "I slipped" (always reachable) --------------------------------------------------------


@router.get("/slip")
def slip(
    config: Config,
    sessions: Sessions,
    sid: Annotated[str | None, Query(pattern=r"^[0-9a-f-]{36}$")] = None,
) -> HTMLResponse:
    current = _live(sessions, sid) if sid else None  # only an open wave can take the slip
    return page(
        "Slip",
        sid=current.id if current else None,
        current=current,
        swells=config.swells().swells,
    )


@router.post("/slip")
def log_slip(
    sessions: Sessions,
    sid: Annotated[str | None, Form(pattern=r"^[0-9a-f-]{36}$")] = None,
    swell_id: Annotated[str | None, Form()] = None,
    next_time_note: Annotated[str | None, Form(max_length=2000)] = None,
) -> RedirectResponse:
    target = _blank(sid)
    if target:
        current = sessions.get(target)
        if current.outcome is SessionOutcome.SLIPPED:  # resubmitted: it's already logged
            return go("/slip/logged")
        if current.outcome is not None or current.entry is not SessionEntry.CRAVING:
            target = None  # that wave is over; this is a new slip
    data = SlipIn(swell_id=_blank(swell_id), next_time_note=_blank(next_time_note))
    sessions.slip(target, data)
    return go("/slip/logged")


@router.get("/slip/logged")
def slip_logged() -> HTMLResponse:
    return page("SlipLogged")
