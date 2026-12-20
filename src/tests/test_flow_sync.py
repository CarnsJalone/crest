import json
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from crest import models as m
from crest.flow.sync import sync_flow
from crest.flow.validator import validate_bytes
from crest.models.enums import EventTypeCode, Prompt
from tests.conftest import mutate


def _sync(factory: sessionmaker[Session], data: dict[str, Any]):
    with factory() as session:
        result = sync_flow(session, validate_bytes(json.dumps(data).encode()))
        session.commit()
        return result


def _count(session: Session, model: type[m.Base], *where: Any) -> int:
    return session.scalar(select(func.count()).select_from(model).where(*where)) or 0


def test_first_sync_writes_everything(
    factory: sessionmaker[Session], example_data: dict[str, Any]
) -> None:
    result = _sync(factory, example_data)
    assert result.created
    with factory() as s:
        assert _count(s, m.Node) > 10
        assert _count(s, m.NodeEdge, m.NodeEdge.parent_id.is_(None)) == len(example_data["nodes"])
        assert _count(s, m.Greeting) == len(example_data["greetings"])
        assert _count(s, m.Reason) == len(example_data["reasons"])
        assert _count(s, m.EventType) == len(EventTypeCode)
        profile = s.get(m.Profile, 1)
        assert profile is not None and profile.default_timer_seconds == 15 * 60
        halt = s.get(m.Node, "halt-check")
        assert halt is not None and [p.prompt for p in halt.prompts] == [
            Prompt.HALT,
            Prompt.JOURNAL,
        ]
        gated = s.get(m.Node, "gated-urge")
        assert gated is not None and gated.gate_rule_id == "interval-rule"


def test_shared_action_has_many_parents(
    factory: sessionmaker[Session], example_data: dict[str, Any]
) -> None:
    _sync(factory, example_data)
    with factory() as s:
        parents = set(
            s.scalars(select(m.NodeEdge.parent_id).where(m.NodeEdge.child_id == "halt-check"))
        )
        assert parents == {"strong-urge", "basics"}


def test_resync_same_file_is_idempotent(
    factory: sessionmaker[Session], example_data: dict[str, Any]
) -> None:
    first = _sync(factory, example_data)
    with factory() as s:
        before = (
            _count(s, m.Node),
            _count(s, m.NodeEdge),
            _count(s, m.Greeting),
            _count(s, m.FlowVersion),
        )
    second = _sync(factory, example_data)
    assert not second.created
    assert second.flow_version_id == first.flow_version_id
    assert second.archived == {"rules": 0, "nodes": 0, "reasons": 0}
    with factory() as s:
        after = (
            _count(s, m.Node),
            _count(s, m.NodeEdge),
            _count(s, m.Greeting),
            _count(s, m.FlowVersion),
        )
    assert before == after


def test_removed_nodes_are_archived_not_deleted(
    factory: sessionmaker[Session], example_data: dict[str, Any]
) -> None:
    _sync(factory, example_data)
    smaller = mutate(example_data, lambda d: d["nodes"].pop())  # drop low-battery + its 2 actions
    result = _sync(factory, smaller)
    assert result.created
    assert result.archived["nodes"] == 3
    with factory() as s:
        gone = s.get(m.Node, "low-battery")
        assert gone is not None and gone.archived_at is not None
        assert _count(s, m.FlowVersion) == 2
        # history: the old version keeps its edges
        assert _count(s, m.NodeEdge, m.NodeEdge.child_id == "low-battery") == 1

    # bringing it back un-archives it and re-activates the original version (same file hash)
    back = _sync(factory, example_data)
    assert not back.created
    with factory() as s:
        node = s.get(m.Node, "low-battery")
        assert node is not None and node.archived_at is None


def test_edited_fields_and_prompts_update(
    factory: sessionmaker[Session], example_data: dict[str, Any]
) -> None:
    _sync(factory, example_data)

    def fn(d: dict[str, Any]) -> None:
        d["shared_actions"][0]["title"] = "New title"
        d["shared_actions"][0]["prompts"] = ["journal"]

    _sync(factory, mutate(example_data, fn))
    with factory() as s:
        node = s.get(m.Node, "halt-check")
        assert node is not None and node.title == "New title"
        assert [p.prompt for p in node.prompts] == [Prompt.JOURNAL]
        assert _count(s, m.NodePrompt, m.NodePrompt.node_id == "halt-check") == 1
