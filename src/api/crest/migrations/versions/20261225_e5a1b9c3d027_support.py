"""support: trusted contacts, support settings, and the trusted-contact break type

Revision ID: e5a1b9c3d027
Revises: d4f0a8c2b716
Create Date: 2026-12-25 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e5a1b9c3d027"
down_revision: str | None = "d4f0a8c2b716"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_TYPES = ("guided-instructions", "game", "background-task")
NEW_TYPES = (*OLD_TYPES, "trusted-contact")


def _check(values: tuple[str, ...]) -> str:
    return "type IN (" + ", ".join(f"'{v}'" for v in values) + ")"


def _widen(values: tuple[str, ...]) -> None:
    with op.batch_alter_table("brk") as batch:
        batch.drop_constraint("break_type", type_="check")
        batch.create_check_constraint("break_type", _check(values))


def upgrade() -> None:
    op.create_table(
        "trusted_contact",
        sa.Column("id", sa.String(36), nullable=False),
        sa.Column("user_id", sa.String(36), nullable=False),
        sa.Column("name", sa.String(64), nullable=False),
        sa.Column("phone", sa.String(32), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["user_account.id"],
            name="fk_trusted_contact_user_id_user_account",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_trusted_contact"),
    )
    op.create_index("ix_trusted_contact_user_id", "trusted_contact", ["user_id"])
    op.create_table(
        "support_settings",
        sa.Column("user_id", sa.String(36), nullable=False),
        sa.Column("reach_out_enabled", sa.Boolean(), nullable=False),
        sa.Column("prepopulate", sa.Boolean(), nullable=False),
        sa.Column("message", sa.String(300)),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["user_account.id"],
            name="fk_support_settings_user_id_user_account",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name="pk_support_settings"),
    )
    _widen(NEW_TYPES)


def downgrade() -> None:
    # The old CHECK cannot hold the new type. Foreign keys are off during migrations, so what
    # points at those breaks is removed by hand first.
    gone = "(SELECT id FROM brk WHERE type = 'trusted-contact')"
    op.execute(
        "UPDATE check_back SET break_run_id = NULL WHERE break_run_id IN "
        f"(SELECT id FROM break_run WHERE break_id IN {gone})"
    )
    for table in ("check_back", "session_event", "break_run", "swell_break", "break_principle"):
        op.execute(f"DELETE FROM {table} WHERE break_id IN {gone}")
    op.execute("DELETE FROM brk WHERE type = 'trusted-contact'")
    _widen(OLD_TYPES)
    op.drop_table("support_settings")
    op.drop_table("trusted_contact")
