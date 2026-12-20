from fastapi import APIRouter, status

from crest.api.v1.deps import Sessions
from crest.schemas.sessions import (
    EventIn,
    EventOut,
    OpenSessionOut,
    SessionOut,
    SessionStart,
    SessionUpdate,
    SlipIn,
)

router = APIRouter(tags=["sessions"])
CREATED = status.HTTP_201_CREATED


@router.post("/sessions", response_model=SessionOut, status_code=CREATED)
def start_session(data: SessionStart, svc: Sessions) -> SessionOut:
    """Start a check-in (closed at once, outcome `ok`) or a craving session.

    Any other open real session is marked `abandoned`.
    """
    return svc.start(data)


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


@router.post("/sessions/{session_id}/events", response_model=EventOut, status_code=CREATED)
def add_event(session_id: str, data: EventIn, svc: Sessions) -> EventOut:
    ev = svc.add_event(session_id, data)
    assert ev is not None  # only `once=True` can skip, and the API never asks for it
    return ev


@router.post("/sessions/{session_id}/slip", response_model=SessionOut, status_code=CREATED)
def log_slip(session_id: str, data: SlipIn, svc: Sessions) -> SessionOut:
    return svc.slip(session_id, data)


@router.post("/slips", response_model=SessionOut, status_code=CREATED)
def log_slip_without_session(data: SlipIn, svc: Sessions) -> SessionOut:
    """Log "I slipped" from anywhere: on the open craving session, or on a new one."""
    return svc.slip(None, data)
