"""reports: settings, planned check-ins, planned breaks

Revision ID: c4d8e2a1b7f3
Revises: f6b2c8d4a139
Create Date: 2026-12-28 12:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

import crest.models.base

revision: str = "c4d8e2a1b7f3"
down_revision: str | None = "f6b2c8d4a139"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PICK_CHECK = "ck_break_run_break_pick"
SUBJECT_CHECK = "ck_notification_delivery_one_subject"
PLAN_FK = "fk_notification_delivery_plan_id_wave_plan"


def _allow_picks(*picks: str) -> None:
    """SQLite cannot change a CHECK in place, so the table is rebuilt (batch mode)."""
    values = ", ".join(f"'{p}'" for p in picks)
    with op.batch_alter_table("break_run", recreate="always") as batch_op:
        batch_op.drop_constraint(op.f(PICK_CHECK), type_="check")
        batch_op.create_check_constraint(op.f(PICK_CHECK), f"pick IN ({values})")


def upgrade() -> None:
    op.create_table(
        "report_settings",
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("show_days_since_slip", sa.Boolean(), nullable=False),
        sa.Column("first_break_id", sa.String(length=64), nullable=True),
        sa.ForeignKeyConstraint(
            ["first_break_id"],
            ["brk.id"],
            name=op.f("fk_report_settings_first_break_id_brk"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["user_account.id"],
            name=op.f("fk_report_settings_user_id_user_account"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_report_settings")),
    )
    op.create_table(
        "wave_plan",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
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
                name="wave_plan_status",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["break_id"], ["brk.id"], name=op.f("fk_wave_plan_break_id_brk")),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["user_account.id"],
            name=op.f("fk_wave_plan_user_id_user_account"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_wave_plan")),
    )
    op.create_index(op.f("ix_wave_plan_user_id"), "wave_plan", ["user_id"])
    op.create_index(op.f("ix_wave_plan_due_at"), "wave_plan", ["due_at"])
    op.create_index(
        "uq_wave_plan_pending",
        "wave_plan",
        ["user_id"],
        unique=True,
        sqlite_where=sa.text("status = 'pending'"),
    )

    with op.batch_alter_table("notification_delivery") as batch_op:
        batch_op.alter_column("check_back_id", existing_type=sa.String(36), nullable=True)
        batch_op.add_column(sa.Column("plan_id", sa.String(length=36), nullable=True))
        batch_op.create_foreign_key(
            op.f(PLAN_FK), "wave_plan", ["plan_id"], ["id"], ondelete="CASCADE"
        )
        batch_op.create_index(op.f("ix_notification_delivery_plan_id"), ["plan_id"])
        batch_op.create_check_constraint(
            op.f(SUBJECT_CHECK), "(check_back_id IS NULL) != (plan_id IS NULL)"
        )

    _allow_picks("chosen", "capsize", "planned")


def downgrade() -> None:
    # The older app knows no planned breaks: the nearest thing is a capsize one.
    op.execute("UPDATE break_run SET pick = 'capsize' WHERE pick = 'planned'")
    _allow_picks("chosen", "capsize")

    op.execute("DELETE FROM notification_delivery WHERE check_back_id IS NULL")
    with op.batch_alter_table("notification_delivery") as batch_op:
        batch_op.drop_constraint(op.f(SUBJECT_CHECK), type_="check")
        batch_op.drop_index(op.f("ix_notification_delivery_plan_id"))
        batch_op.drop_constraint(op.f(PLAN_FK), type_="foreignkey")
        batch_op.drop_column("plan_id")
        batch_op.alter_column("check_back_id", existing_type=sa.String(36), nullable=False)

    op.drop_table("wave_plan")
    op.drop_table("report_settings")
