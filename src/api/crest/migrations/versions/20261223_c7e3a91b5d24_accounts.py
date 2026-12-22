"""accounts: users, identities, sign-in sessions, owners on the journal

Revision ID: c7e3a91b5d24
Revises: b41f7d2a9c03
Create Date: 2026-12-23 09:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c7e3a91b5d24"
down_revision: str | None = "b41f7d2a9c03"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ROLES = ("admin", "member")
METHODS = ("password", "oidc")


def _enum(name: str, values: tuple[str, ...]) -> sa.Enum:
    return sa.Enum(*values, name=name, native_enum=False, create_constraint=True, length=32)


def upgrade() -> None:
    op.create_table(
        "user_account",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("username", sa.String(64), nullable=False),
        sa.Column("display_name", sa.String(64), nullable=False),
        sa.Column("email", sa.String(254)),
        sa.Column("role", _enum("user_role", ROLES), nullable=False),
        sa.Column("password_hash", sa.String(255)),
        sa.Column("timezone", sa.String(64), nullable=False),
        sa.Column("disabled", sa.Boolean, nullable=False),
        sa.Column("created_at", sa.DateTime, nullable=False),
        sa.Column("updated_at", sa.DateTime, nullable=False),
        sa.Column("last_login_at", sa.DateTime),
        sa.UniqueConstraint("username"),
    )
    op.create_table(
        "user_identity",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("user_account.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "provider_id",
            sa.String(36),
            sa.ForeignKey("integration.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("subject", sa.String(255), nullable=False),
        sa.Column("issuer", sa.String(500), nullable=False),
        sa.Column("email", sa.String(254)),
        sa.Column("created_at", sa.DateTime, nullable=False),
        sa.Column("last_login_at", sa.DateTime),
        sa.UniqueConstraint("provider_id", "subject"),
        sa.UniqueConstraint("user_id", "provider_id"),
    )
    op.create_index("ix_user_identity_user_id", "user_identity", ["user_id"])
    op.create_table(
        "auth_session",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("user_account.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("method", _enum("auth_method", METHODS), nullable=False),
        sa.Column(
            "provider_id", sa.String(36), sa.ForeignKey("integration.id", ondelete="SET NULL")
        ),
        sa.Column("id_token", sa.Text),
        sa.Column("label", sa.String(100), nullable=False),
        sa.Column("created_at", sa.DateTime, nullable=False),
        sa.Column("last_seen_at", sa.DateTime, nullable=False),
        sa.Column("expires_at", sa.DateTime, nullable=False),
        sa.UniqueConstraint("token_hash"),
    )
    op.create_index("ix_auth_session_user_id", "auth_session", ["user_id"])
    op.create_index("ix_auth_session_expires_at", "auth_session", ["expires_at"])
    op.create_table(
        "auth_flow",
        sa.Column("state", sa.String(64), primary_key=True),
        sa.Column(
            "provider_id",
            sa.String(36),
            sa.ForeignKey("integration.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("nonce", sa.String(64), nullable=False),
        sa.Column("code_verifier", sa.String(128), nullable=False),
        sa.Column("next_path", sa.String(500), nullable=False),
        sa.Column(
            "link_user_id", sa.String(36), sa.ForeignKey("user_account.id", ondelete="CASCADE")
        ),
        sa.Column("created_at", sa.DateTime, nullable=False),
        sa.Column("expires_at", sa.DateTime, nullable=False),
    )
    op.create_index("ix_auth_flow_expires_at", "auth_flow", ["expires_at"])
    op.create_table(
        "auth_settings",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("local_login", sa.Boolean, nullable=False, server_default="1"),
    )
    op.execute("INSERT INTO auth_settings (id, local_login) VALUES (1, 1)")

    for table in ("session", "integration", "push_subscription"):
        with op.batch_alter_table(table) as batch:
            batch.add_column(
                sa.Column(
                    "user_id",
                    sa.String(36),
                    sa.ForeignKey("user_account.id", ondelete="CASCADE"),
                )
            )
            batch.create_index(f"ix_{table}_user_id", ["user_id"])
    with op.batch_alter_table("integration") as batch:
        batch.add_column(sa.Column("origin", sa.String(16), nullable=False, server_default="app"))


def downgrade() -> None:
    with op.batch_alter_table("integration") as batch:
        batch.drop_column("origin")
    for table in ("push_subscription", "integration", "session"):
        with op.batch_alter_table(table) as batch:
            batch.drop_index(f"ix_{table}_user_id")
            batch.drop_column("user_id")
    for table in ("auth_settings", "auth_flow", "auth_session", "user_identity", "user_account"):
        op.drop_table(table)
