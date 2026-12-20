"""Read access to the synced config (versions, swells, breaks, principles, greetings, profile)."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from api.crest import models as m
from api.crest.models.enums import PrincipleScope


class ConfigRepo:
    def __init__(self, session: Session):
        self.s = session

    def current_version_id(self) -> int | None:
        return self.s.scalar(
            select(m.ConfigVersion.id)
            .order_by(m.ConfigVersion.activated_at.desc(), m.ConfigVersion.id.desc())
            .limit(1)
        )

    def profile(self) -> m.Profile | None:
        return self.s.get(m.Profile, 1)

    def greetings(self, version_id: int) -> list[str]:
        return list(
            self.s.scalars(
                select(m.Greeting.text)
                .where(m.Greeting.config_version_id == version_id)
                .order_by(m.Greeting.position)
            )
        )

    # ---- swells ------------------------------------------------------------------------------

    def swells(self, version_id: int) -> list[m.Swell]:
        in_version = select(m.SwellBreak.swell_id).where(
            m.SwellBreak.config_version_id == version_id
        )
        return list(
            self.s.scalars(
                select(m.Swell).where(m.Swell.id.in_(in_version)).order_by(m.Swell.position)
            )
        )

    def swell(self, swell_id: str) -> m.Swell | None:
        return self.s.get(m.Swell, swell_id)

    def swell_ids(self, version_id: int) -> set[str]:
        return {s.id for s in self.swells(version_id)}

    def swell_break_ids(self, swell_id: str, version_id: int) -> list[str]:
        return list(
            self.s.scalars(
                select(m.SwellBreak.break_id)
                .where(
                    m.SwellBreak.config_version_id == version_id, m.SwellBreak.swell_id == swell_id
                )
                .order_by(m.SwellBreak.position)
            )
        )

    # ---- breaks ------------------------------------------------------------------------------

    def breaks(self, ids: list[str]) -> list[m.Break]:
        by_id = {b.id: b for b in self.s.scalars(select(m.Break).where(m.Break.id.in_(ids)))}
        return [by_id[i] for i in ids if i in by_id]

    def break_(self, break_id: str) -> m.Break | None:
        return self.s.get(m.Break, break_id)

    def break_ids(self, version_id: int) -> set[str]:
        return set(
            self.s.scalars(
                select(m.SwellBreak.break_id).where(m.SwellBreak.config_version_id == version_id)
            )
        )

    def break_principle_ids(self, break_id: str, version_id: int) -> list[str]:
        return list(
            self.s.scalars(
                select(m.BreakPrinciple.principle_id)
                .where(
                    m.BreakPrinciple.config_version_id == version_id,
                    m.BreakPrinciple.break_id == break_id,
                )
                .order_by(m.BreakPrinciple.position)
            )
        )

    # ---- principles --------------------------------------------------------------------------

    def principles(self, ids: list[str]) -> list[m.Principle]:
        by_id = {
            p.id: p for p in self.s.scalars(select(m.Principle).where(m.Principle.id.in_(ids)))
        }
        return [by_id[i] for i in ids if i in by_id]

    def principle(self, principle_id: str) -> m.Principle | None:
        return self.s.get(m.Principle, principle_id)

    def active_principles(self, scope: PrincipleScope | None = None) -> list[m.Principle]:
        q = select(m.Principle).where(m.Principle.archived_at.is_(None))
        if scope is not None:
            q = q.where(m.Principle.scope == scope)
        return list(self.s.scalars(q.order_by(m.Principle.position)))
