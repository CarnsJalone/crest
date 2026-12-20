"""Persist a validated flow into the DB. Idempotent: syncing the same file twice changes nothing.

- nodes / rules / reasons: upserted by slug; ones missing from the file are archived (never
  deleted), and ones that come back are un-archived.
- structure (edges) and greetings: written once per distinct file (flow_version), keeping history.
- the profile row is overwritten.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from crest import models as m
from crest.flow.model import Action, FlowFile, Group, Ref, Trigger
from crest.flow.validator import LoadedFlow
from crest.models.enums import EventTypeCode, FlowSource, NodeKind


@dataclass(frozen=True)
class SyncResult:
    flow_version_id: int
    created: bool
    archived: dict[str, int]


Defined = Action | Group | Trigger


def _defined_nodes(flow: FlowFile) -> list[Defined]:
    out: list[Defined] = []

    def walk(items: Iterable[Action | Group | Ref | Trigger]) -> None:
        for item in items:
            if isinstance(item, Ref):
                continue
            out.append(item)
            if isinstance(item, Trigger | Group):
                walk(item.children)

    walk(flow.nodes)
    out.extend(flow.shared_actions)
    return out


def _archive_missing[T: (m.Node, m.Rule, m.Reason)](
    session: Session, model: type[T], keep: set[str], now: datetime
) -> int:
    result = session.execute(
        update(model)
        .where(model.id.not_in(keep), model.archived_at.is_(None))
        .values(archived_at=now)
        .execution_options(synchronize_session=False)
    )
    return result.rowcount  # type: ignore[attr-defined]


def _upsert_rules(session: Session, flow: FlowFile) -> None:
    for rule in flow.rules:
        row = session.get(m.Rule, rule.id) or m.Rule(id=rule.id)
        row.label, row.counter = rule.label, rule.counter
        row.min_interval_days = rule.min_interval_days
        row.archived_at = None
        session.add(row)


def _upsert_nodes(session: Session, nodes: list[Defined]) -> None:
    for node in nodes:
        row = session.get(m.Node, node.id) or m.Node(id=node.id)
        row.kind = NodeKind(node.kind)
        row.title, row.detail, row.icon = node.title, node.detail, node.icon
        row.archived_at = None
        if isinstance(node, Action):
            row.timer_seconds = node.timer_seconds
            row.gate_rule_id = None
            wanted = list(node.prompts)
        else:
            row.timer_seconds = None
            row.gate_rule_id = node.gate.rule if node.gate else None
            wanted = []
        if [p.prompt for p in row.prompts] != wanted:
            row.prompts.clear()
            session.flush()  # delete old prompt rows before re-inserting the same PKs
            row.prompts.extend(m.NodePrompt(prompt=p, position=i) for i, p in enumerate(wanted))
        session.add(row)


def _upsert_reasons(session: Session, flow: FlowFile) -> None:
    for i, reason in enumerate(flow.reasons):
        row = session.get(m.Reason, reason.id) or m.Reason(id=reason.id)
        row.text, row.position, row.archived_at = reason.text, i, None
        session.add(row)


def _write_structure(session: Session, flow: FlowFile, version_id: int) -> None:
    for i, trig in enumerate(flow.nodes):
        session.add(
            m.NodeEdge(flow_version_id=version_id, parent_id=None, child_id=trig.id, position=i)
        )
    for node in _defined_nodes(flow):
        if isinstance(node, Trigger | Group):
            for i, child in enumerate(node.children):
                child_id = child.ref if isinstance(child, Ref) else child.id
                session.add(
                    m.NodeEdge(
                        flow_version_id=version_id, parent_id=node.id, child_id=child_id, position=i
                    )
                )
    for i, text in enumerate(flow.greetings):
        session.add(m.Greeting(flow_version_id=version_id, position=i, text=text))


def ensure_event_types(session: Session) -> None:
    """The event_type lookup mirrors EventTypeCode; add any new codes (never remove old ones)."""
    have = set(session.scalars(select(m.EventType.code)))
    for code in EventTypeCode:
        if code.value not in have:
            session.add(m.EventType(code=code.value))


def sync_flow(
    session: Session,
    loaded: LoadedFlow,
    source: FlowSource = FlowSource.FILE,
    now: datetime | None = None,
) -> SyncResult:
    now = now or m.utcnow()
    flow = loaded.flow

    version = session.scalar(select(m.FlowVersion).where(m.FlowVersion.sha256 == loaded.sha256))
    created = version is None
    if version is None:
        version = m.FlowVersion(sha256=loaded.sha256, source=source, loaded_at=now)
        session.add(version)
    version.activated_at = now
    session.flush()

    profile = session.get(m.Profile, 1) or m.Profile(id=1)
    profile.name, profile.timezone = flow.profile.name, flow.profile.timezone
    profile.default_timer_seconds = flow.settings.default_timer_minutes * 60
    profile.check_back_minutes = flow.settings.check_back_minutes
    session.add(profile)

    _upsert_rules(session, flow)
    session.flush()  # rules must exist before nodes reference them
    nodes = _defined_nodes(flow)
    _upsert_nodes(session, nodes)
    _upsert_reasons(session, flow)
    session.flush()

    archived = {
        "rules": _archive_missing(session, m.Rule, {r.id for r in flow.rules}, now),
        "nodes": _archive_missing(session, m.Node, {n.id for n in nodes}, now),
        "reasons": _archive_missing(session, m.Reason, {r.id for r in flow.reasons}, now),
    }
    if created:
        _write_structure(session, flow, version.id)
    ensure_event_types(session)
    session.flush()
    return SyncResult(flow_version_id=version.id, created=created, archived=archived)
