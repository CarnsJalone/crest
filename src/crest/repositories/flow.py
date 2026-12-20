"""Read access to the synced flow (versions, nodes, edges, greetings, reasons, rules, profile)."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from crest import models as m


class FlowRepo:
    def __init__(self, session: Session):
        self.s = session

    def current_version_id(self) -> int | None:
        return self.s.scalar(
            select(m.FlowVersion.id)
            .order_by(m.FlowVersion.activated_at.desc(), m.FlowVersion.id.desc())
            .limit(1)
        )

    def profile(self) -> m.Profile | None:
        return self.s.get(m.Profile, 1)

    def edges(self, version_id: int) -> list[m.NodeEdge]:
        return list(
            self.s.scalars(
                select(m.NodeEdge)
                .where(m.NodeEdge.flow_version_id == version_id)
                .order_by(m.NodeEdge.position)
            )
        )

    def nodes(self, ids: set[str]) -> dict[str, m.Node]:
        rows = self.s.scalars(select(m.Node).where(m.Node.id.in_(ids)))
        return {n.id: n for n in rows}

    def node(self, node_id: str) -> m.Node | None:
        return self.s.get(m.Node, node_id)

    def greetings(self, version_id: int) -> list[str]:
        return list(
            self.s.scalars(
                select(m.Greeting.text)
                .where(m.Greeting.flow_version_id == version_id)
                .order_by(m.Greeting.position)
            )
        )

    def reasons(self) -> list[m.Reason]:
        return list(
            self.s.scalars(
                select(m.Reason).where(m.Reason.archived_at.is_(None)).order_by(m.Reason.position)
            )
        )

    def reason(self, reason_id: str) -> m.Reason | None:
        return self.s.get(m.Reason, reason_id)

    def rule(self, rule_id: str) -> m.Rule | None:
        return self.s.get(m.Rule, rule_id)

    def rules(self) -> list[m.Rule]:
        return list(
            self.s.scalars(select(m.Rule).where(m.Rule.archived_at.is_(None)).order_by(m.Rule.id))
        )
