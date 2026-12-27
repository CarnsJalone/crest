"""baseline

Revision ID: f6b2c8d4a139
Revises:
Create Date: 2026-12-27 14:55:03.708452
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

import crest.models.base

revision: str = "f6b2c8d4a139"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "auth_settings",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("local_login", sa.Boolean(), server_default="1", nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_auth_settings")),
    )
    # The one settings row: local sign-in starts on.
    op.execute("INSERT INTO auth_settings (id, local_login) VALUES (1, 1)")

    op.create_table(
        "brk",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("icon", sa.String(length=64), nullable=True),
        sa.Column(
            "type",
            sa.Enum(
                "guided-instructions",
                "game",
                "background-task",
                "trusted-contact",
                name="break_type",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            server_default="guided-instructions",
            nullable=False,
        ),
        sa.Column("settings", sa.JSON(), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("archived_at", crest.models.base.UTCDateTime(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_brk")),
    )
    op.create_table(
        "config_item",
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
        sa.Column("created_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("updated_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.PrimaryKeyConstraint("kind", "id", name=op.f("pk_config_item")),
    )
    op.create_table(
        "config_version",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column(
            "source",
            sa.Enum(
                "file",
                "editor-export",
                "builtin",
                name="config_source",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column("loaded_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("activated_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_config_version")),
        sa.UniqueConstraint("sha256", name=op.f("uq_config_version_sha256")),
    )
    with op.batch_alter_table("config_version", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_config_version_activated_at"), ["activated_at"], unique=False
        )

    op.create_table(
        "event_type",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_event_type")),
        sa.UniqueConstraint("code", name=op.f("uq_event_type_code")),
    )
    op.create_table(
        "principle",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "scope",
            sa.Enum(
                "break",
                "global",
                name="principle_scope",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("archived_at", crest.models.base.UTCDateTime(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_principle")),
    )
    op.create_table(
        "profile",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=64), nullable=False),
        sa.Column("timezone", sa.String(length=64), nullable=False),
        sa.Column("check_back_minutes", sa.Integer(), nullable=False),
        sa.Column("break_minutes", sa.Integer(), server_default="3", nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_profile")),
    )
    op.create_table(
        "swell",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("icon", sa.String(length=64), nullable=True),
        sa.Column("intensity_enabled", sa.Boolean(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("archived_at", crest.models.base.UTCDateTime(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_swell")),
    )
    op.create_table(
        "user_account",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("username", sa.String(length=64), nullable=False),
        sa.Column("display_name", sa.String(length=64), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=True),
        sa.Column(
            "role",
            sa.Enum(
                "admin",
                "member",
                name="user_role",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column("password_hash", sa.String(length=255), nullable=True),
        sa.Column("timezone", sa.String(length=64), nullable=False),
        sa.Column("disabled", sa.Boolean(), nullable=False),
        sa.Column("created_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("updated_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("last_login_at", crest.models.base.UTCDateTime(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_user_account")),
        sa.UniqueConstraint("username", name=op.f("uq_user_account_username")),
    )
    op.create_table(
        "vapid_key",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("private_pem", sa.Text(), nullable=False),
        sa.Column("public_b64url", sa.String(length=128), nullable=False),
        sa.Column("created_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_vapid_key")),
    )
    op.create_table(
        "break_principle",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("config_version_id", sa.Integer(), nullable=False),
        sa.Column("break_id", sa.String(length=64), nullable=False),
        sa.Column("principle_id", sa.String(length=64), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["break_id"], ["brk.id"], name=op.f("fk_break_principle_break_id_brk")
        ),
        sa.ForeignKeyConstraint(
            ["config_version_id"],
            ["config_version.id"],
            name=op.f("fk_break_principle_config_version_id_config_version"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["principle_id"],
            ["principle.id"],
            name=op.f("fk_break_principle_principle_id_principle"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_break_principle")),
        sa.UniqueConstraint(
            "config_version_id",
            "break_id",
            "position",
            name=op.f("uq_break_principle_config_version_id"),
        ),
    )
    with op.batch_alter_table("break_principle", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_break_principle_break_id"), ["break_id"], unique=False)
        batch_op.create_index(
            batch_op.f("ix_break_principle_config_version_id"), ["config_version_id"], unique=False
        )

    op.create_table(
        "greeting",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("config_version_id", sa.Integer(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("text", sa.String(length=200), nullable=False),
        sa.ForeignKeyConstraint(
            ["config_version_id"],
            ["config_version.id"],
            name=op.f("fk_greeting_config_version_id_config_version"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_greeting")),
        sa.UniqueConstraint(
            "config_version_id", "position", name=op.f("uq_greeting_config_version_id")
        ),
    )
    with op.batch_alter_table("greeting", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_greeting_config_version_id"), ["config_version_id"], unique=False
        )

    op.create_table(
        "integration",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("category", sa.String(length=32), nullable=False),
        sa.Column("kind", sa.String(length=32), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=True),
        sa.Column("origin", sa.String(length=16), server_default="app", nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("config", sa.JSON(), nullable=False),
        sa.Column("created_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("updated_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("last_test_at", crest.models.base.UTCDateTime(), nullable=True),
        sa.Column("last_error", sa.String(length=300), nullable=True),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["user_account.id"],
            name=op.f("fk_integration_user_id_user_account"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_integration")),
    )
    with op.batch_alter_table("integration", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_integration_user_id"), ["user_id"], unique=False)

    op.create_table(
        "push_subscription",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=True),
        sa.Column("endpoint", sa.String(length=1000), nullable=False),
        sa.Column("p256dh", sa.String(length=200), nullable=False),
        sa.Column("auth", sa.String(length=100), nullable=False),
        sa.Column("label", sa.String(length=100), nullable=False),
        sa.Column("origin", sa.String(length=200), nullable=True),
        sa.Column("created_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("last_ok_at", crest.models.base.UTCDateTime(), nullable=True),
        sa.Column("failures", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["user_account.id"],
            name=op.f("fk_push_subscription_user_id_user_account"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_push_subscription")),
        sa.UniqueConstraint("endpoint", name=op.f("uq_push_subscription_endpoint")),
    )
    with op.batch_alter_table("push_subscription", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_push_subscription_user_id"), ["user_id"], unique=False)

    op.create_table(
        "session",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("started_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("ended_at", crest.models.base.UTCDateTime(), nullable=True),
        sa.Column(
            "entry",
            sa.Enum(
                "ok_checkin",
                "craving",
                name="session_entry",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column("intensity_start", sa.Integer(), nullable=True),
        sa.Column("intensity_end", sa.Integer(), nullable=True),
        sa.Column(
            "outcome",
            sa.Enum(
                "ok",
                "rode_it_out",
                "slipped",
                "abandoned",
                name="session_outcome",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            nullable=True,
        ),
        sa.Column("swell_id", sa.String(length=64), nullable=True),
        sa.Column("config_version_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=True),
        sa.Column("is_test", sa.Boolean(), nullable=False),
        sa.CheckConstraint(
            "ended_at IS NULL OR ended_at >= started_at", name=op.f("ck_session_ended_after_start")
        ),
        sa.CheckConstraint(
            "intensity_end BETWEEN 1 AND 10", name=op.f("ck_session_intensity_end_range")
        ),
        sa.CheckConstraint(
            "intensity_start BETWEEN 1 AND 10", name=op.f("ck_session_intensity_start_range")
        ),
        sa.ForeignKeyConstraint(
            ["config_version_id"],
            ["config_version.id"],
            name=op.f("fk_session_config_version_id_config_version"),
        ),
        sa.ForeignKeyConstraint(["swell_id"], ["swell.id"], name=op.f("fk_session_swell_id_swell")),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["user_account.id"],
            name=op.f("fk_session_user_id_user_account"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_session")),
    )
    with op.batch_alter_table("session", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_session_started_at"), ["started_at"], unique=False)
        batch_op.create_index(batch_op.f("ix_session_swell_id"), ["swell_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_session_user_id"), ["user_id"], unique=False)

    op.create_table(
        "support_settings",
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("reach_out_enabled", sa.Boolean(), nullable=False),
        sa.Column("prepopulate", sa.Boolean(), nullable=False),
        sa.Column("message", sa.String(length=300), nullable=True),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["user_account.id"],
            name=op.f("fk_support_settings_user_id_user_account"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_support_settings")),
    )
    op.create_table(
        "swell_break",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("config_version_id", sa.Integer(), nullable=False),
        sa.Column("swell_id", sa.String(length=64), nullable=False),
        sa.Column("break_id", sa.String(length=64), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["break_id"], ["brk.id"], name=op.f("fk_swell_break_break_id_brk")),
        sa.ForeignKeyConstraint(
            ["config_version_id"],
            ["config_version.id"],
            name=op.f("fk_swell_break_config_version_id_config_version"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["swell_id"], ["swell.id"], name=op.f("fk_swell_break_swell_id_swell")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_swell_break")),
        sa.UniqueConstraint(
            "config_version_id",
            "swell_id",
            "position",
            name=op.f("uq_swell_break_config_version_id"),
        ),
    )
    with op.batch_alter_table("swell_break", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_swell_break_config_version_id"), ["config_version_id"], unique=False
        )
        batch_op.create_index(batch_op.f("ix_swell_break_swell_id"), ["swell_id"], unique=False)

    op.create_table(
        "trusted_contact",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=64), nullable=False),
        sa.Column("phone", sa.String(length=32), nullable=False),
        sa.Column("created_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["user_account.id"],
            name=op.f("fk_trusted_contact_user_id_user_account"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_trusted_contact")),
    )
    with op.batch_alter_table("trusted_contact", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_trusted_contact_user_id"), ["user_id"], unique=False)

    op.create_table(
        "auth_flow",
        sa.Column("state", sa.String(length=64), nullable=False),
        sa.Column("provider_id", sa.String(length=36), nullable=False),
        sa.Column("nonce", sa.String(length=64), nullable=False),
        sa.Column("code_verifier", sa.String(length=128), nullable=False),
        sa.Column("next_path", sa.String(length=500), nullable=False),
        sa.Column("link_user_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("expires_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["link_user_id"],
            ["user_account.id"],
            name=op.f("fk_auth_flow_link_user_id_user_account"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["provider_id"],
            ["integration.id"],
            name=op.f("fk_auth_flow_provider_id_integration"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("state", name=op.f("pk_auth_flow")),
    )
    with op.batch_alter_table("auth_flow", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_auth_flow_expires_at"), ["expires_at"], unique=False)

    op.create_table(
        "auth_session",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column(
            "method",
            sa.Enum(
                "password",
                "oidc",
                name="auth_method",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column("provider_id", sa.String(length=36), nullable=True),
        sa.Column("id_token", sa.Text(), nullable=True),
        sa.Column("label", sa.String(length=100), nullable=False),
        sa.Column("created_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("last_seen_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("expires_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["provider_id"],
            ["integration.id"],
            name=op.f("fk_auth_session_provider_id_integration"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["user_account.id"],
            name=op.f("fk_auth_session_user_id_user_account"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_auth_session")),
        sa.UniqueConstraint("token_hash", name=op.f("uq_auth_session_token_hash")),
    )
    with op.batch_alter_table("auth_session", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_auth_session_expires_at"), ["expires_at"], unique=False
        )
        batch_op.create_index(batch_op.f("ix_auth_session_user_id"), ["user_id"], unique=False)

    op.create_table(
        "break_run",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("session_id", sa.String(length=36), nullable=False),
        sa.Column("break_id", sa.String(length=64), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("swell_id", sa.String(length=64), nullable=True),
        sa.Column("started_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("ends_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("extended_minutes", sa.Integer(), nullable=False),
        sa.Column("finished_at", crest.models.base.UTCDateTime(), nullable=True),
        sa.Column(
            "result",
            sa.Enum(
                "done",
                "skipped",
                "stopped",
                name="break_result",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            nullable=True,
        ),
        sa.Column("intensity_before", sa.Integer(), nullable=True),
        sa.Column(
            "pick",
            sa.Enum(
                "chosen",
                "capsize",
                name="break_pick",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            server_default="chosen",
            nullable=False,
        ),
        sa.Column("intensity_after", sa.Integer(), nullable=True),
        sa.Column("game", sa.String(length=64), nullable=True),
        sa.CheckConstraint(
            "(finished_at IS NULL) = (result IS NULL)",
            name=op.f("ck_break_run_finished_has_result"),
        ),
        sa.CheckConstraint("ends_at >= started_at", name=op.f("ck_break_run_ends_after_start")),
        sa.CheckConstraint(
            "intensity_after BETWEEN 1 AND 10", name=op.f("ck_break_run_intensity_after_range")
        ),
        sa.CheckConstraint(
            "intensity_before BETWEEN 1 AND 10", name=op.f("ck_break_run_intensity_before_range")
        ),
        sa.CheckConstraint("position >= 1", name=op.f("ck_break_run_position_positive")),
        sa.ForeignKeyConstraint(["break_id"], ["brk.id"], name=op.f("fk_break_run_break_id_brk")),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["session.id"],
            name=op.f("fk_break_run_session_id_session"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["swell_id"], ["swell.id"], name=op.f("fk_break_run_swell_id_swell")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_break_run")),
        sa.UniqueConstraint("session_id", "position", name="uq_break_run_position"),
    )
    with op.batch_alter_table("break_run", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_break_run_break_id"), ["break_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_break_run_session_id"), ["session_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_break_run_swell_id"), ["swell_id"], unique=False)
        batch_op.create_index(
            "uq_break_run_active",
            ["session_id"],
            unique=True,
            sqlite_where=sa.text("finished_at IS NULL"),
        )

    op.create_table(
        "next_time_note",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=True),
        sa.Column("session_id", sa.String(length=36), nullable=False),
        sa.Column("swell_id", sa.String(length=64), nullable=True),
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
        sa.Column("created_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["session.id"],
            name=op.f("fk_next_time_note_session_id_session"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["swell_id"], ["swell.id"], name=op.f("fk_next_time_note_swell_id_swell")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["user_account.id"],
            name=op.f("fk_next_time_note_user_id_user_account"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_next_time_note")),
        sa.UniqueConstraint("session_id", name=op.f("uq_next_time_note_session_id")),
    )
    with op.batch_alter_table("next_time_note", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_next_time_note_swell_id"), ["swell_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_next_time_note_user_id"), ["user_id"], unique=False)

    op.create_table(
        "session_event",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("session_id", sa.String(length=36), nullable=False),
        sa.Column("ts", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("event_type_id", sa.Integer(), nullable=False),
        sa.Column("swell_id", sa.String(length=64), nullable=True),
        sa.Column("break_id", sa.String(length=64), nullable=True),
        sa.Column("principle_id", sa.String(length=64), nullable=True),
        sa.Column("payload", sa.JSON(), nullable=True),
        sa.ForeignKeyConstraint(
            ["break_id"], ["brk.id"], name=op.f("fk_session_event_break_id_brk")
        ),
        sa.ForeignKeyConstraint(
            ["event_type_id"],
            ["event_type.id"],
            name=op.f("fk_session_event_event_type_id_event_type"),
        ),
        sa.ForeignKeyConstraint(
            ["principle_id"], ["principle.id"], name=op.f("fk_session_event_principle_id_principle")
        ),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["session.id"],
            name=op.f("fk_session_event_session_id_session"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["swell_id"], ["swell.id"], name=op.f("fk_session_event_swell_id_swell")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_session_event")),
    )
    with op.batch_alter_table("session_event", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_session_event_break_id"), ["break_id"], unique=False)
        batch_op.create_index(
            batch_op.f("ix_session_event_session_id"), ["session_id"], unique=False
        )
        batch_op.create_index(batch_op.f("ix_session_event_ts"), ["ts"], unique=False)

    op.create_table(
        "slip",
        sa.Column("session_id", sa.String(length=36), nullable=False),
        sa.Column("ts", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("swell_id", sa.String(length=64), nullable=True),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["session.id"],
            name=op.f("fk_slip_session_id_session"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(["swell_id"], ["swell.id"], name=op.f("fk_slip_swell_id_swell")),
        sa.PrimaryKeyConstraint("session_id", name=op.f("pk_slip")),
    )
    op.create_table(
        "user_identity",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("provider_id", sa.String(length=36), nullable=False),
        sa.Column("subject", sa.String(length=255), nullable=False),
        sa.Column("issuer", sa.String(length=500), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=True),
        sa.Column("created_at", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("last_login_at", crest.models.base.UTCDateTime(), nullable=True),
        sa.ForeignKeyConstraint(
            ["provider_id"],
            ["integration.id"],
            name=op.f("fk_user_identity_provider_id_integration"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["user_account.id"],
            name=op.f("fk_user_identity_user_id_user_account"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_user_identity")),
        sa.UniqueConstraint("provider_id", "subject", name=op.f("uq_user_identity_provider_id")),
        sa.UniqueConstraint("user_id", "provider_id", name=op.f("uq_user_identity_user_id")),
    )
    with op.batch_alter_table("user_identity", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_user_identity_user_id"), ["user_id"], unique=False)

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
        sa.Column("break_run_id", sa.String(length=36), nullable=True),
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
            ["break_run_id"],
            ["break_run.id"],
            name=op.f("fk_check_back_break_run_id_break_run"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["session.id"],
            name=op.f("fk_check_back_session_id_session"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_check_back")),
    )
    with op.batch_alter_table("check_back", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_check_back_break_run_id"), ["break_run_id"], unique=False
        )
        batch_op.create_index(batch_op.f("ix_check_back_due_at"), ["due_at"], unique=False)
        batch_op.create_index(batch_op.f("ix_check_back_session_id"), ["session_id"], unique=False)

    op.create_table(
        "notification_delivery",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("check_back_id", sa.String(length=36), nullable=False),
        sa.Column("channel", sa.String(length=32), nullable=False),
        sa.Column("target_id", sa.String(length=64), nullable=False),
        sa.Column("ts", crest.models.base.UTCDateTime(), nullable=False),
        sa.Column("ok", sa.Boolean(), nullable=False),
        sa.Column("status_code", sa.Integer(), nullable=True),
        sa.Column("error", sa.String(length=300), nullable=True),
        sa.ForeignKeyConstraint(
            ["check_back_id"],
            ["check_back.id"],
            name=op.f("fk_notification_delivery_check_back_id_check_back"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_notification_delivery")),
    )
    with op.batch_alter_table("notification_delivery", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_notification_delivery_check_back_id"), ["check_back_id"], unique=False
        )


def downgrade() -> None:
    with op.batch_alter_table("notification_delivery", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_notification_delivery_check_back_id"))

    op.drop_table("notification_delivery")
    with op.batch_alter_table("check_back", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_check_back_session_id"))
        batch_op.drop_index(batch_op.f("ix_check_back_due_at"))
        batch_op.drop_index(batch_op.f("ix_check_back_break_run_id"))

    op.drop_table("check_back")
    with op.batch_alter_table("user_identity", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_user_identity_user_id"))

    op.drop_table("user_identity")
    op.drop_table("slip")
    with op.batch_alter_table("session_event", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_session_event_ts"))
        batch_op.drop_index(batch_op.f("ix_session_event_session_id"))
        batch_op.drop_index(batch_op.f("ix_session_event_break_id"))

    op.drop_table("session_event")
    with op.batch_alter_table("next_time_note", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_next_time_note_user_id"))
        batch_op.drop_index(batch_op.f("ix_next_time_note_swell_id"))

    op.drop_table("next_time_note")
    with op.batch_alter_table("break_run", schema=None) as batch_op:
        batch_op.drop_index("uq_break_run_active", sqlite_where=sa.text("finished_at IS NULL"))
        batch_op.drop_index(batch_op.f("ix_break_run_swell_id"))
        batch_op.drop_index(batch_op.f("ix_break_run_session_id"))
        batch_op.drop_index(batch_op.f("ix_break_run_break_id"))

    op.drop_table("break_run")
    with op.batch_alter_table("auth_session", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_auth_session_user_id"))
        batch_op.drop_index(batch_op.f("ix_auth_session_expires_at"))

    op.drop_table("auth_session")
    with op.batch_alter_table("auth_flow", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_auth_flow_expires_at"))

    op.drop_table("auth_flow")
    with op.batch_alter_table("trusted_contact", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_trusted_contact_user_id"))

    op.drop_table("trusted_contact")
    with op.batch_alter_table("swell_break", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_swell_break_swell_id"))
        batch_op.drop_index(batch_op.f("ix_swell_break_config_version_id"))

    op.drop_table("swell_break")
    op.drop_table("support_settings")
    with op.batch_alter_table("session", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_session_user_id"))
        batch_op.drop_index(batch_op.f("ix_session_swell_id"))
        batch_op.drop_index(batch_op.f("ix_session_started_at"))

    op.drop_table("session")
    with op.batch_alter_table("push_subscription", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_push_subscription_user_id"))

    op.drop_table("push_subscription")
    with op.batch_alter_table("integration", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_integration_user_id"))

    op.drop_table("integration")
    with op.batch_alter_table("greeting", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_greeting_config_version_id"))

    op.drop_table("greeting")
    with op.batch_alter_table("break_principle", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_break_principle_config_version_id"))
        batch_op.drop_index(batch_op.f("ix_break_principle_break_id"))

    op.drop_table("break_principle")
    op.drop_table("vapid_key")
    op.drop_table("user_account")
    op.drop_table("swell")
    op.drop_table("profile")
    op.drop_table("principle")
    op.drop_table("event_type")
    with op.batch_alter_table("config_version", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_config_version_activated_at"))

    op.drop_table("config_version")
    op.drop_table("config_item")
    op.drop_table("brk")
    op.drop_table("auth_settings")
