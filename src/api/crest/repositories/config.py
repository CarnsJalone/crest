"""Read access to the synced config (versions, swells, breaks, principles, greetings, profile)."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from crest.models.break_ import Break
from crest.models.break_principle import BreakPrinciple
from crest.models.config_version import ConfigVersion
from crest.models.enums.break_type import BreakType
from crest.models.enums.principle_scope import PrincipleScope
from crest.models.greeting import Greeting
from crest.models.principle import Principle
from crest.models.profile import Profile
from crest.models.swell import Swell
from crest.models.swell_break import SwellBreak


class ConfigRepo:
    def __init__(self, session: Session):
        self.s = session

    def current_version_id(self) -> int | None:
        return self.s.scalar(
            select(ConfigVersion.id)
            .order_by(ConfigVersion.activated_at.desc(), ConfigVersion.id.desc())
            .limit(1)
        )

    def profile(self) -> Profile | None:
        return self.s.get(Profile, 1)

    def greetings(self, version_id: int) -> list[str]:
        return list(
            self.s.scalars(
                select(Greeting.text)
                .where(Greeting.config_version_id == version_id)
                .order_by(Greeting.position)
            )
        )

    # ---- swells ------------------------------------------------------------------------------

    def swells(self, version_id: int) -> list[Swell]:
        in_version = select(SwellBreak.swell_id).where(SwellBreak.config_version_id == version_id)
        return list(
            self.s.scalars(select(Swell).where(Swell.id.in_(in_version)).order_by(Swell.position))
        )

    def swell(self, swell_id: str) -> Swell | None:
        return self.s.get(Swell, swell_id)

    def swell_ids(self, version_id: int) -> set[str]:
        return {s.id for s in self.swells(version_id)}

    def swell_break_ids(self, swell_id: str, version_id: int) -> list[str]:
        return list(
            self.s.scalars(
                select(SwellBreak.break_id)
                .where(SwellBreak.config_version_id == version_id, SwellBreak.swell_id == swell_id)
                .order_by(SwellBreak.position)
            )
        )

    # ---- breaks ------------------------------------------------------------------------------

    def breaks(self, ids: list[str]) -> list[Break]:
        by_id = {b.id: b for b in self.s.scalars(select(Break).where(Break.id.in_(ids)))}
        return [by_id[i] for i in ids if i in by_id]

    def break_(self, break_id: str) -> Break | None:
        return self.s.get(Break, break_id)

    def breaks_of_type(self, type_: BreakType) -> list[Break]:
        """The unarchived breaks of a type, linked to a swell or not."""
        return list(
            self.s.scalars(
                select(Break)
                .where(Break.type == type_, Break.archived_at.is_(None))
                .order_by(Break.position, Break.id)
            )
        )

    def break_ids(self, version_id: int) -> set[str]:
        return set(
            self.s.scalars(
                select(SwellBreak.break_id).where(SwellBreak.config_version_id == version_id)
            )
        )

    def break_principle_ids(self, break_id: str, version_id: int) -> list[str]:
        return list(
            self.s.scalars(
                select(BreakPrinciple.principle_id)
                .where(
                    BreakPrinciple.config_version_id == version_id,
                    BreakPrinciple.break_id == break_id,
                )
                .order_by(BreakPrinciple.position)
            )
        )

    # ---- principles --------------------------------------------------------------------------

    def principles(self, ids: list[str]) -> list[Principle]:
        by_id = {p.id: p for p in self.s.scalars(select(Principle).where(Principle.id.in_(ids)))}
        return [by_id[i] for i in ids if i in by_id]

    def principle(self, principle_id: str) -> Principle | None:
        return self.s.get(Principle, principle_id)

    def active_principles(self, scope: PrincipleScope | None = None) -> list[Principle]:
        q = select(Principle).where(Principle.archived_at.is_(None))
        if scope is not None:
            q = q.where(Principle.scope == scope)
        return list(self.s.scalars(q.order_by(Principle.position)))
