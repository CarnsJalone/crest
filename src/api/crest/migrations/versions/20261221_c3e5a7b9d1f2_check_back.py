"""check_back: when to ask "how did it go?", owned by the server

Revision ID: c3e5a7b9d1f2
Revises: b2d4f6a8c0e1
Create Date: 2026-12-21 18:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

import crest.models.base

revision: str = "c3e5a7b9d1f2"
down_revision: str | None = "b2d4f6a8c0e1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "check_back",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("session_id", sa.String(length=36), nullable=False),
        sa.Column(
            "reason",
            sa.Enum(
                "break_timer",
                "wave_open",
                name="check_back_reason",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column("break_id", sa.String(length=64), nullable=True),
        sa.Column("due_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("created_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("seen_at", crest.models.base.UTCDateTime(), nullable=True),
        sa.Column("dispatched_at", crest.models.base.UTCDateTime(), nullable=True),
        sa.Column("resolved_at", crest.models.base.UTCDateTime(), nullable=True),
        sa.Column(
            "status",
            sa.Enum(
                "pending",
                "dispatched",
                "resolved",
                "cancelled",
                name="check_back_status",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column("snoozes", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["break_id"], ["brk.id"], name=op.f("fk_check_back_break_id_brk")),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["session.id"],
            name=op.f("fk_check_back_session_id_session"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_check_back")),
    )
    with op.batch_alter_table("check_back", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_check_back_due_at"), ["due_at"], unique=False)
        batch_op.create_index(batch_op.f("ix_check_back_session_id"), ["session_id"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("check_back", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_check_back_session_id"))
        batch_op.drop_index(batch_op.f("ix_check_back_due_at"))
    op.drop_table("check_back")
