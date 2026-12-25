"""capsize: a break run may start without a swell, and keeps how it was picked and rated before

Revision ID: d4f0a8c2b716
Revises: c7e3a91b5d24
Create Date: 2026-12-25 09:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d4f0a8c2b716"
down_revision: str | None = "c7e3a91b5d24"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PICKS = ("chosen", "capsize")


def _enum(name: str, values: tuple[str, ...]) -> sa.Enum:
    return sa.Enum(*values, name=name, native_enum=False, create_constraint=True, length=32)


def upgrade() -> None:
    # Old runs keep an empty "before": we don't know it was asked.
    with op.batch_alter_table("break_run") as batch:
        batch.alter_column("swell_id", existing_type=sa.String(64), nullable=True)
        batch.add_column(sa.Column("intensity_before", sa.Integer))
        batch.add_column(
            sa.Column("pick", _enum("break_pick", PICKS), nullable=False, server_default="chosen")
        )
        batch.create_check_constraint("intensity_before_range", "intensity_before BETWEEN 1 AND 10")


def downgrade() -> None:
    # The old table cannot hold a run without a swell. Foreign keys are off during migrations,
    # so their check-backs are unlinked by hand first.
    op.execute(
        "UPDATE check_back SET break_run_id = NULL WHERE break_run_id IN "
        "(SELECT id FROM break_run WHERE swell_id IS NULL)"
    )
    op.execute("DELETE FROM break_run WHERE swell_id IS NULL")
    with op.batch_alter_table("break_run") as batch:
        batch.drop_constraint("intensity_before_range", type_="check")
        batch.drop_constraint("break_pick", type_="check")
        batch.drop_column("intensity_before")
        batch.drop_column("pick")
        batch.alter_column("swell_id", existing_type=sa.String(64), nullable=False)
