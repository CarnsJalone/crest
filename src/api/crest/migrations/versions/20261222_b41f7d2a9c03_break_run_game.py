"""break_run.game: the game a game break picked

Revision ID: b41f7d2a9c03
Revises: 9c2d46c674a5
Create Date: 2026-12-22 15:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b41f7d2a9c03"
down_revision: str | None = "9c2d46c674a5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("break_run", sa.Column("game", sa.String(length=64), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("break_run") as batch:
        batch.drop_column("game")
