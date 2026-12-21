"""break type: how a break is done, and its type-specific settings

Revision ID: b2d4f6a8c0e1
Revises: a1c3f5e7b9d2
Create Date: 2026-12-21 17:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b2d4f6a8c0e1"
down_revision: str | None = "a1c3f5e7b9d2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("brk", schema=None) as batch_op:
        # A plain column plus a named CHECK: batch mode loses the column when the CHECK is attached
        # to an Enum column added in the same step.
        batch_op.add_column(
            sa.Column(
                "type",
                sa.String(length=32),
                server_default="guided-instructions",
                nullable=False,
            )
        )
        batch_op.add_column(sa.Column("settings", sa.JSON(), nullable=True))
        batch_op.create_check_constraint(
            op.f("ck_brk_break_type"),
            "type IN ('guided-instructions', 'game', 'background-task')",
        )


def downgrade() -> None:
    with op.batch_alter_table("brk", schema=None) as batch_op:
        batch_op.drop_constraint(op.f("ck_brk_break_type"), type_="check")
        batch_op.drop_column("settings")
        batch_op.drop_column("type")
