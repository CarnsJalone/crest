"""next-time notes: their own table, filled from the notes stored with slips

Revision ID: f6b2c8d4a139
Revises: e5a1b9c3d027
Create Date: 2026-12-27 12:00:00.000000
"""

import uuid
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f6b2c8d4a139"
down_revision: str | None = "e5a1b9c3d027"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

MAX_TEXT = 2000
INSERT = sa.text(
    "INSERT INTO next_time_note "
    "(id, user_id, session_id, swell_id, text, source, hidden, created_at) "
    "VALUES (:id, :user_id, :session_id, :swell_id, :text, 'slip', 0, :created_at)"
)


def upgrade() -> None:
    op.create_table(
        "next_time_note",
        sa.Column("id", sa.String(36), nullable=False),
        sa.Column("user_id", sa.String(36)),
        sa.Column("session_id", sa.String(36), nullable=False),
        sa.Column("swell_id", sa.String(64)),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column(
            "source",
            sa.Enum(
                "ridden",
                "slip",
                name="note_source",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column("hidden", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["user_account.id"],
            name="fk_next_time_note_user_id_user_account",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["session.id"],
            name="fk_next_time_note_session_id_session",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["swell_id"], ["swell.id"], name="fk_next_time_note_swell_id_swell"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_next_time_note"),
        sa.UniqueConstraint("session_id", name="uq_next_time_note_session_id"),
    )
    op.create_index("ix_next_time_note_user_id", "next_time_note", ["user_id"])
    op.create_index("ix_next_time_note_swell_id", "next_time_note", ["swell_id"])

    db = op.get_bind()
    rows = db.execute(
        sa.text(
            "SELECT slip.session_id, session.user_id, "
            "coalesce(slip.swell_id, session.swell_id), slip.next_time_note, slip.ts "
            "FROM slip JOIN session ON session.id = slip.session_id "
            "WHERE slip.next_time_note IS NOT NULL"
        )
    ).all()
    for session_id, user_id, swell_id, note, ts in rows:
        text = note.strip()[:MAX_TEXT]
        if not text:
            continue
        db.execute(
            INSERT,
            {
                "id": str(uuid.uuid4()),
                "user_id": user_id,
                "session_id": session_id,
                "swell_id": swell_id,
                "text": text,
                "created_at": ts,
            },
        )

    with op.batch_alter_table("slip") as batch:
        batch.drop_column("next_time_note")


def downgrade() -> None:
    with op.batch_alter_table("slip") as batch:
        batch.add_column(sa.Column("next_time_note", sa.Text()))
    op.execute(
        "UPDATE slip SET next_time_note = (SELECT text FROM next_time_note "
        "WHERE next_time_note.session_id = slip.session_id AND source = 'slip')"
    )
    op.drop_table("next_time_note")
