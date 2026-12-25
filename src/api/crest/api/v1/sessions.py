from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from crest.api.v1.deps import Breaks, CheckBacks, Sessions, Stats
from crest.models.enums.session_entry import SessionEntry
from crest.schemas.sessions.break_extend_in import BreakExtendIn
from crest.schemas.sessions.break_finish_in import BreakFinishIn
from crest.schemas.sessions.break_run_out import BreakRunOut
from crest.schemas.sessions.check_back_out import CheckBackOut
from crest.schemas.sessions.event_in import EventIn
from crest.schemas.sessions.event_out import EventOut
from crest.schemas.sessions.open_session_out import OpenSessionOut
from crest.schemas.sessions.session_out import SessionOut
from crest.schemas.sessions.session_start import SessionStart
from crest.schemas.sessions.session_update import SessionUpdate
from crest.schemas.sessions.slip_in import SlipIn
from crest.schemas.sessions.snooze_in import SnoozeIn
from crest.schemas.sessions.still_riding_in import StillRidingIn
from crest.schemas.stats import HistoryOut

router = APIRouter(tags=["sessions"])
CREATED = status.HTTP_201_CREATED


@router.post("/sessions", response_model=SessionOut, status_code=CREATED)
def start_session(data: SessionStart, svc: Sessions) -> SessionOut:
    """Start a check-in (closed at once, outcome `ok`) or a craving session.

    Any other open real session is marked `abandoned`.
    """
    return svc.start(data)


@router.get("/sessions", response_model=HistoryOut)
def list_sessions(
    svc: Stats,
    from_: Annotated[date | None, Query(alias="from")] = None,
    to: date | None = None,
    kind: SessionEntry | None = None,
    cursor: Annotated[str | None, Query(max_length=100)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> HistoryOut:
    """History, newest first. Pass the previous `next_cursor` as `cursor` for the next page."""
    return svc.history(start=from_, end=to, kind=kind, cursor=cursor, limit=limit)


@router.get("/sessions/open", response_model=OpenSessionOut)
def get_open_session(svc: Sessions) -> OpenSessionOut:
    return svc.open()


@router.get("/sessions/{session_id}", response_model=SessionOut)
def get_session(session_id: str, svc: Sessions) -> SessionOut:
    return svc.get(session_id)


@router.patch("/sessions/{session_id}", response_model=SessionOut)
def update_session(session_id: str, data: SessionUpdate, svc: Sessions) -> SessionOut:
    """Choose the swell, rate intensity, and/or close with an outcome."""
    return svc.update(session_id, data)


@router.post(
    "/sessions/{session_id}/events",
    response_model=EventOut | None,
    status_code=CREATED,
    responses={200: {"description": "Skipped a repeat (`once`): the body is null"}},
)
def add_event(session_id: str, data: EventIn, svc: Sessions, response: Response) -> EventOut | None:
    """Record an event: 201 with the event, or 200 with `null` when `once` skipped a repeat."""
    ev = svc.add_event(session_id, data)
    if ev is None:
        response.status_code = status.HTTP_200_OK
    return ev


@router.post(
    "/sessions/{session_id}/breaks/{break_id}/start",
    response_model=BreakRunOut,
    status_code=CREATED,
)
def start_break(session_id: str, break_id: str, svc: Breaks) -> BreakRunOut:
    """Start a break: it locks the wave and starts its timer. 409 `break_active` if one runs."""
    return svc.start(session_id, break_id)


@router.post("/sessions/{session_id}/breaks/active/extend", response_model=BreakRunOut)
def extend_break(session_id: str, data: BreakExtendIn, svc: Breaks) -> BreakRunOut:
    """Add 1, 3, 5 or 10 minutes (at most 120 from the start). 409 `no_active_break`."""
    return svc.extend(session_id, data.minutes)


@router.post("/sessions/{session_id}/breaks/active/finish", status_code=status.HTTP_204_NO_CONTENT)
def finish_break(session_id: str, svc: Breaks, data: BreakFinishIn | None = None) -> None:
    """The Done button: free the wave. `result` is `done` (default) or `stopped`."""
    svc.finish(session_id, data or BreakFinishIn())


@router.post("/sessions/{session_id}/still-riding", response_model=SessionOut)
def still_riding(session_id: str, svc: Sessions, data: StillRidingIn | None = None) -> SessionOut:
    """ "I'm still riding": the wave stays open; pick another break.

    The rating belongs to the break just finished.
    """
    return svc.still_riding(session_id, data or StillRidingIn())


@router.post("/sessions/{session_id}/slip", response_model=SessionOut, status_code=CREATED)
def log_slip(session_id: str, data: SlipIn, svc: Sessions) -> SessionOut:
    return svc.slip(session_id, data)


@router.post("/slips", response_model=SessionOut, status_code=CREATED)
def log_slip_without_session(data: SlipIn, svc: Sessions) -> SessionOut:
    """Log "I slipped" from anywhere: on the open craving session, or on a new one."""
    return svc.slip(None, data)


@router.post("/capsize", response_model=SessionOut, status_code=CREATED)
def capsize(svc: Sessions) -> SessionOut:
    """ "I'm about to capsize": start a random break at once, on the open wave or a new one.
    `active_break` is always set."""
    return svc.capsize(None)


@router.post("/sessions/{session_id}/capsize", response_model=SessionOut, status_code=CREATED)
def capsize_session(session_id: str, svc: Sessions) -> SessionOut:
    """ "Another random break" on this wave. 409 `session_closed` if it ended."""
    return svc.capsize(session_id)


@router.post(
    "/sessions/{session_id}/breaks/active/swap",
    response_model=BreakRunOut,
    status_code=CREATED,
)
def swap_break(session_id: str, svc: Breaks) -> BreakRunOut:
    """ "Try a different one": swap a running capsize break for another. 409 `no_active_break`;
    422 if it was chosen or there is no other break."""
    return svc.swap(session_id)


@router.get("/check-backs/pending", response_model=list[CheckBackOut])
def pending_check_backs(svc: CheckBacks) -> list[CheckBackOut]:
    """Moments waiting to ask "how did it go?" on the open wave, soonest first."""
    return svc.pending()


@router.post("/check-backs/{check_back_id}/seen", response_model=CheckBackOut)
def check_back_seen(check_back_id: str, svc: CheckBacks) -> CheckBackOut:
    """The app showed it; nothing else needs to send it. Safe to call twice."""
    return svc.seen(check_back_id)


@router.post("/check-backs/{check_back_id}/snooze", response_model=CheckBackOut)
def snooze_check_back(check_back_id: str, data: SnoozeIn, svc: CheckBacks) -> CheckBackOut:
    """Ask again in 3, 5 or 10 minutes (a break timer moves the break's end instead)."""
    return svc.snooze(check_back_id, data)
