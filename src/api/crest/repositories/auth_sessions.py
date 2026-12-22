"""Read access to signed-in browsers."""

from datetime import datetime

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from crest.models.auth_session import AuthSession


class AuthSessionRepo:
    def __init__(self, session: Session):
        self.s = session

    def by_token_hash(self, token_hash: str) -> AuthSession | None:
        return self.s.scalar(select(AuthSession).where(AuthSession.token_hash == token_hash))

    def get(self, user_id: str, session_id: str) -> AuthSession | None:
        return self.s.scalar(
            select(AuthSession).where(AuthSession.id == session_id, AuthSession.user_id == user_id)
        )

    def for_user(self, user_id: str) -> list[AuthSession]:
        return list(
            self.s.scalars(
                select(AuthSession)
                .where(AuthSession.user_id == user_id)
                .order_by(AuthSession.last_seen_at.desc())
            )
        )

    def delete_for_user(self, user_id: str, except_id: str | None = None) -> None:
        stmt = delete(AuthSession).where(AuthSession.user_id == user_id)
        if except_id is not None:
            stmt = stmt.where(AuthSession.id != except_id)
        self.s.execute(stmt)

    def delete_expired(self, now: datetime) -> None:
        self.s.execute(delete(AuthSession).where(AuthSession.expires_at <= now))
