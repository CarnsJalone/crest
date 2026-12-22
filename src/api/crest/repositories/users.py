"""Read access to accounts and their provider identities."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from crest.models.enums.user_role import UserRole
from crest.models.integration import Integration
from crest.models.user import User
from crest.models.user_identity import UserIdentity


class UserRepo:
    def __init__(self, session: Session):
        self.s = session

    def get(self, user_id: str) -> User | None:
        return self.s.get(User, user_id)

    def by_username(self, username: str) -> User | None:
        return self.s.scalar(select(User).where(User.username == username.strip().lower()))

    def by_email(self, email: str) -> list[User]:
        return list(self.s.scalars(select(User).where(func.lower(User.email) == email.lower())))

    def all(self) -> list[User]:
        return list(self.s.scalars(select(User).order_by(User.created_at, User.username)))

    def count(self) -> int:
        return self.s.scalar(select(func.count()).select_from(User)) or 0

    def count_active_admins(self) -> int:
        return (
            self.s.scalar(
                select(func.count())
                .select_from(User)
                .where(User.role == UserRole.ADMIN, User.disabled.is_(False))
            )
            or 0
        )

    def identity(self, provider_id: str, subject: str) -> UserIdentity | None:
        return self.s.scalar(
            select(UserIdentity).where(
                UserIdentity.provider_id == provider_id, UserIdentity.subject == subject
            )
        )

    def identity_by_id(self, user_id: str, identity_id: str) -> UserIdentity | None:
        return self.s.scalar(
            select(UserIdentity).where(
                UserIdentity.id == identity_id, UserIdentity.user_id == user_id
            )
        )

    def identities_for(self, user_id: str) -> list[UserIdentity]:
        return list(
            self.s.scalars(
                select(UserIdentity)
                .where(UserIdentity.user_id == user_id)
                .order_by(UserIdentity.created_at)
            )
        )

    def identity_views(self, user_id: str) -> list[tuple[UserIdentity, str]]:
        """Each connection with the name of its provider."""
        rows = self.s.execute(
            select(UserIdentity, Integration.name)
            .join(Integration, Integration.id == UserIdentity.provider_id)
            .where(UserIdentity.user_id == user_id)
            .order_by(UserIdentity.created_at)
        )
        return [(i, name) for i, name in rows]

    def enabled_providers(self) -> list[Integration]:
        return list(
            self.s.scalars(
                select(Integration)
                .where(Integration.category == "auth", Integration.enabled.is_(True))
                .order_by(Integration.created_at)
            )
        )
