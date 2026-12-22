"""Looking up a session for a service: the one place that raises "not found" and "closed"."""

from crest.models.urge_session import UrgeSession
from crest.repositories.tracking import TrackingRepo
from crest.services.errors import NotFound, SessionClosed


def get_session(repo: TrackingRepo, session_id: str) -> UrgeSession:
    sess = repo.get_session(session_id)
    if sess is None:
        raise NotFound(f"session {session_id!r} not found")
    return sess


def open_session(repo: TrackingRepo, session_id: str) -> UrgeSession:
    sess = get_session(repo, session_id)
    if sess.outcome is not None:
        raise SessionClosed(f"session {session_id!r} is already closed ({sess.outcome})")
    return sess
