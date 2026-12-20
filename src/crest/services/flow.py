"""The live flow as the app shows it: tree, node screens, random pick, greeting, reasons."""

import json
import random
from collections.abc import Callable
from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from crest import models as m
from crest.flow.model import json_schema
from crest.flow.validator import FlowValidationError, validate_bytes
from crest.models.enums import NodeKind
from crest.repositories.flow import FlowRepo
from crest.schemas.flow import (
    FlowIssueOut,
    GreetingOut,
    NodeDetail,
    NodeOut,
    ProfileOut,
    RandomPick,
    ReasonOut,
    TreeOut,
    ValidationOut,
)
from crest.services.errors import NotFound, require
from crest.services.rules import RuleService


class FlowService:
    def __init__(
        self,
        session: Session,
        now: Callable[[], datetime] = m.utcnow,
        rng: random.Random | None = None,
    ):
        self.repo = FlowRepo(session)
        self.rules = RuleService(session, now)
        self.rng = rng or random.Random()

    # ---- structure ---------------------------------------------------------------------------

    def _graph(self, version_id: int | None = None) -> tuple[dict[str | None, list[str]], dict]:
        vid = (
            version_id
            if version_id is not None
            else require(self.repo.current_version_id(), "flow")
        )
        children: dict[str | None, list[str]] = {}
        for e in self.repo.edges(vid):
            children.setdefault(e.parent_id, []).append(e.child_id)
        ids = {c for cs in children.values() for c in cs}
        return children, self.repo.nodes(ids)

    def _build(self, node: m.Node, children: dict, nodes: dict, gates: dict) -> NodeOut:
        gate = None
        if node.gate_rule_id:
            if node.gate_rule_id not in gates:
                rule = self.repo.rule(node.gate_rule_id)
                gates[node.gate_rule_id] = self.rules.status_of(rule) if rule else None
            gate = gates[node.gate_rule_id]
        return NodeOut(
            id=node.id,
            kind=node.kind,
            title=node.title,
            detail=node.detail,
            icon=node.icon,
            timer_seconds=node.timer_seconds,
            prompts=[p.prompt for p in node.prompts],
            gate=gate,
            children=[
                self._build(nodes[c], children, nodes, gates) for c in children.get(node.id, [])
            ],
        )

    def tree(self) -> TreeOut:
        vid = require(self.repo.current_version_id(), "flow")
        children, nodes = self._graph(vid)
        gates: dict = {}
        return TreeOut(
            flow_version_id=vid,
            triggers=[
                self._build(nodes[t], children, nodes, gates) for t in children.get(None, [])
            ],
        )

    def top_level_ids(self, version_id: int) -> set[str]:
        return set(self._graph(version_id)[0].get(None, []))

    def in_version(self, node_id: str, version_id: int | None = None) -> bool:
        """Is the node part of that flow version (default: the live one)?"""
        return node_id in self._graph(version_id)[1]

    def node(self, node_id: str) -> NodeDetail:
        children, nodes = self._graph()
        if node_id not in nodes:
            raise NotFound(f"node {node_id!r} is not in the current flow")
        out = self._build(nodes[node_id], children, nodes, {})
        actions: dict[str, NodeOut] = {}

        def collect(n: NodeOut) -> None:
            if n.kind is NodeKind.ACTION:
                actions.setdefault(n.id, n.model_copy(update={"children": []}))
            for c in n.children:
                collect(c)

        collect(out)
        return NodeDetail(node=out, actions=list(actions.values()))

    def random_action(self, node_id: str) -> RandomPick:
        detail = self.node(node_id)
        if not detail.actions:
            raise NotFound(f"node {node_id!r} has no actions")
        return RandomPick(action=self.rng.choice(detail.actions), candidates=len(detail.actions))

    # ---- copy --------------------------------------------------------------------------------

    def profile(self) -> ProfileOut:
        return ProfileOut.model_validate(require(self.repo.profile(), "profile"))

    def greeting(self) -> GreetingOut:
        texts = self.repo.greetings(require(self.repo.current_version_id(), "flow"))
        name = require(self.repo.profile(), "profile").name
        return GreetingOut(text=self.rng.choice(texts).replace("{name}", name))

    def reasons(self) -> list[ReasonOut]:
        return [ReasonOut.model_validate(r) for r in self.repo.reasons()]

    # ---- the file ----------------------------------------------------------------------------

    @staticmethod
    def schema() -> dict[str, Any]:
        return json_schema()

    @staticmethod
    def validate(data: Any) -> ValidationOut:
        """Validate a flow document (as parsed JSON). Never raises for a bad flow."""
        try:
            loaded = validate_bytes(json.dumps(data).encode())
        except FlowValidationError as e:
            errs = [FlowIssueOut(pointer=i.pointer, message=i.message) for i in e.issues]
            return ValidationOut(valid=False, errors=errs, warnings=[])
        warns = [FlowIssueOut(pointer=i.pointer, message=i.message) for i in loaded.warnings]
        return ValidationOut(valid=True, errors=[], warnings=warns)
