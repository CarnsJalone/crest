"""Tables derived from flow.json. The file is the source of truth; these rows are its synced copy.

Nodes, reasons and rules are upserted by their stable slug and *archived* (never deleted) when they
leave the file, so historical events keep resolving. Structure (edges) and greetings are stored per
flow_version, so the tree you saw on any past day can be reconstructed.
"""

from datetime import datetime

from sqlalchemy import CheckConstraint, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from crest.models.base import Base, UTCDateTime, str_enum, utcnow
from crest.models.enums import FlowSource, NodeKind, Prompt

SLUG = String(64)


class FlowVersion(Base):
    __tablename__ = "flow_version"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sha256: Mapped[str] = mapped_column(String(64), unique=True)
    source: Mapped[FlowSource] = mapped_column(str_enum(FlowSource, "flow_source"))
    loaded_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    # The live version is the one activated most recently (re-loading an old file re-activates it).
    activated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)


class Profile(Base):
    """Single row (id=1): who the app talks to and how it buckets days."""

    __tablename__ = "profile"
    __table_args__ = (CheckConstraint("id = 1", name="single_row"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    name: Mapped[str] = mapped_column(String(64))
    timezone: Mapped[str] = mapped_column(String(64))
    default_timer_seconds: Mapped[int] = mapped_column(Integer)
    check_back_minutes: Mapped[int] = mapped_column(Integer)


class Rule(Base):
    """A gate such as "at least N days between marks on counter X"."""

    __tablename__ = "rule"

    id: Mapped[str] = mapped_column(SLUG, primary_key=True)
    label: Mapped[str] = mapped_column(String(120))
    counter: Mapped[str] = mapped_column(SLUG, index=True)
    min_interval_days: Mapped[int] = mapped_column(Integer)
    archived_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class Node(Base):
    __tablename__ = "node"

    id: Mapped[str] = mapped_column(SLUG, primary_key=True)
    kind: Mapped[NodeKind] = mapped_column(str_enum(NodeKind, "node_kind"))
    title: Mapped[str] = mapped_column(String(200))
    detail: Mapped[str | None] = mapped_column(Text)
    icon: Mapped[str | None] = mapped_column(String(64))
    timer_seconds: Mapped[int | None] = mapped_column(Integer)
    gate_rule_id: Mapped[str | None] = mapped_column(ForeignKey("rule.id"))
    archived_at: Mapped[datetime | None] = mapped_column(UTCDateTime)

    prompts: Mapped[list["NodePrompt"]] = relationship(
        cascade="all, delete-orphan", order_by="NodePrompt.position", lazy="selectin"
    )


class NodePrompt(Base):
    __tablename__ = "node_prompt"

    node_id: Mapped[str] = mapped_column(
        ForeignKey("node.id", ondelete="CASCADE"), primary_key=True
    )
    prompt: Mapped[Prompt] = mapped_column(str_enum(Prompt, "prompt"), primary_key=True)
    position: Mapped[int] = mapped_column(Integer)


class NodeEdge(Base):
    """Tree structure for one flow_version. parent_id NULL = a top-level trigger.

    A DAG, not a tree: a shared action (or a referenced group) can have several parents.
    """

    __tablename__ = "node_edge"
    __table_args__ = (UniqueConstraint("flow_version_id", "parent_id", "position"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    flow_version_id: Mapped[int] = mapped_column(
        ForeignKey("flow_version.id", ondelete="CASCADE"), index=True
    )
    parent_id: Mapped[str | None] = mapped_column(ForeignKey("node.id"), index=True)
    child_id: Mapped[str] = mapped_column(ForeignKey("node.id"))
    position: Mapped[int] = mapped_column(Integer)


class Reason(Base):
    """The "why" deck."""

    __tablename__ = "reason"

    id: Mapped[str] = mapped_column(SLUG, primary_key=True)
    text: Mapped[str] = mapped_column(Text)
    position: Mapped[int] = mapped_column(Integer)
    archived_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class Greeting(Base):
    __tablename__ = "greeting"
    __table_args__ = (UniqueConstraint("flow_version_id", "position"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    flow_version_id: Mapped[int] = mapped_column(
        ForeignKey("flow_version.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(String(200))
