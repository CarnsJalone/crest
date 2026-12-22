"""break_run order: position, swell and re-rating per break; waves no longer chain

Revision ID: a7c9e1b3d5f6
Revises: f6b8d0a2c4e5
Create Date: 2026-12-24 09:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a7c9e1b3d5f6"
down_revision: str | None = "f6b8d0a2c4e5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("break_run", schema=None) as batch_op:
        batch_op.add_column(sa.Column("position", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("swell_id", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("intensity_after", sa.Integer(), nullable=True))

    # Runs of one wave, oldest first; equal start times are told apart by id.
    op.execute(
        "UPDATE break_run SET position = ("
        "SELECT COUNT(*) FROM break_run b2 WHERE b2.session_id = break_run.session_id "
        "AND (b2.started_at < break_run.started_at "
        "OR (b2.started_at = break_run.started_at AND b2.id <= break_run.id)))"
    )
    # Starting a run always needed a swell, so this is never null.
    op.execute(
        "UPDATE break_run SET swell_id = "
        "(SELECT swell_id FROM session WHERE session.id = break_run.session_id)"
    )

    with op.batch_alter_table("break_run", schema=None) as batch_op:
        batch_op.alter_column("position", existing_type=sa.Integer(), nullable=False)
        batch_op.alter_column("swell_id", existing_type=sa.String(length=64), nullable=False)
        batch_op.create_index(batch_op.f("ix_break_run_swell_id"), ["swell_id"], unique=False)
        batch_op.create_foreign_key(
            batch_op.f("fk_break_run_swell_id_swell"), "swell", ["swell_id"], ["id"]
        )
        batch_op.create_unique_constraint("uq_break_run_position", ["session_id", "position"])
        batch_op.create_check_constraint(op.f("ck_break_run_position_positive"), "position >= 1")
        batch_op.create_check_constraint(
            op.f("ck_break_run_intensity_after_range"),
            "intensity_after BETWEEN 1 AND 10",
        )

    with op.batch_alter_table("session", schema=None) as batch_op:
        batch_op.drop_constraint(
            batch_op.f("fk_session_continued_from_id_session"), type_="foreignkey"
        )
        batch_op.drop_index(batch_op.f("ix_session_continued_from_id"))
        batch_op.drop_column("continued_from_id")


def downgrade() -> None:
    with op.batch_alter_table("session", schema=None) as batch_op:
        batch_op.add_column(sa.Column("continued_from_id", sa.String(length=36), nullable=True))
        batch_op.create_index(
            batch_op.f("ix_session_continued_from_id"), ["continued_from_id"], unique=False
        )
        batch_op.create_foreign_key(
            batch_op.f("fk_session_continued_from_id_session"),
            "session",
            ["continued_from_id"],
            ["id"],
            ondelete="SET NULL",
        )

    with op.batch_alter_table("break_run", schema=None) as batch_op:
        batch_op.drop_constraint(batch_op.f("ck_break_run_intensity_after_range"), type_="check")
        batch_op.drop_constraint(batch_op.f("ck_break_run_position_positive"), type_="check")
        batch_op.drop_constraint("uq_break_run_position", type_="unique")
        batch_op.drop_constraint(batch_op.f("fk_break_run_swell_id_swell"), type_="foreignkey")
        batch_op.drop_index(batch_op.f("ix_break_run_swell_id"))
        batch_op.drop_column("intensity_after")
        batch_op.drop_column("swell_id")
        batch_op.drop_column("position")
