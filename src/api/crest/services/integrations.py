"""Integrations: the services crest talks to (a notification service today).

Settings are validated by the kind's own model. Secrets are stored, never returned.
"""

from collections.abc import Callable
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from crest.integrations import (
    REDACTED,
    REGISTRY,
    IntegrationError,
    Notification,
    NotificationChannel,
    secret_fields,
)
from crest.models.base import utcnow
from crest.models.integration import Integration
from crest.schemas.integrations import (
    IntegrationCreate,
    IntegrationOut,
    IntegrationUpdate,
    KindOut,
    TestOut,
)
from crest.services.errors import Invalid, NotFound

TEST_NOTE = Notification(title="crest", body="This is a test. This is how a check-back arrives.")


def kind_of(kind: str) -> NotificationChannel:
    found = REGISTRY.get(kind)
    if found is None:
        raise Invalid(f"unknown integration kind {kind!r}")
    return found


def parse_config(channel: NotificationChannel, data: dict[str, Any]) -> BaseModel:
    try:
        return channel.Config.model_validate(data)
    except ValidationError as e:
        first = e.errors()[0]
        where = ".".join(str(p) for p in first["loc"])
        raise Invalid(f"{where}: {first['msg']}" if where else first["msg"]) from e


def _is_redacted(value: Any) -> bool:
    return value == REDACTED or value == [REDACTED]


def _merge_secrets(
    saved: dict[str, Any], new: dict[str, Any], secrets: list[str]
) -> dict[str, Any]:
    """A secret that is left out or sent back redacted keeps its saved value."""
    merged = dict(new)
    for name in secrets:
        if name not in new or _is_redacted(new[name]):
            if name in saved:
                merged[name] = saved[name]
            else:
                merged.pop(name, None)
    return merged


def _redact(config: dict[str, Any], secrets: list[str]) -> dict[str, Any]:
    out = dict(config)
    for name in secrets:
        value = out.get(name)
        if value in (None, "", []):
            continue
        out[name] = [REDACTED] if isinstance(value, list) else REDACTED
    return out


class IntegrationService:
    def __init__(self, session: Session, now: Callable[[], datetime] = utcnow):
        self.s, self.now = session, now

    # ---- what can be added -------------------------------------------------------------------

    @staticmethod
    def catalog() -> list[KindOut]:
        return [
            KindOut(
                kind=k.kind,
                category=k.category,
                label=k.label,
                config_schema=k.Config.model_json_schema(),
                secrets=secret_fields(k.Config),
            )
            for k in REGISTRY.values()
        ]

    # ---- reading -----------------------------------------------------------------------------

    def _row(self, integration_id: str) -> Integration:
        row = self.s.get(Integration, integration_id)
        if row is None:
            raise NotFound(f"integration {integration_id!r} not found")
        return row

    @staticmethod
    def _out(row: Integration) -> IntegrationOut:
        secrets = secret_fields(kind_of(row.kind).Config)
        out = IntegrationOut.model_validate(row)
        out.config = _redact(row.config, secrets)
        return out

    def items(self, category: str | None = None) -> list[IntegrationOut]:
        q = select(Integration).order_by(Integration.created_at, Integration.id)
        if category is not None:
            q = q.where(Integration.category == category)
        return [self._out(r) for r in self.s.scalars(q)]

    def get(self, integration_id: str) -> IntegrationOut:
        return self._out(self._row(integration_id))

    def enabled(self, category: str) -> list[Integration]:
        """Raw rows (secrets included) for the dispatcher. Never returned over the API."""
        q = (
            select(Integration)
            .where(Integration.category == category, Integration.enabled.is_(True))
            .order_by(Integration.created_at, Integration.id)
        )
        return list(self.s.scalars(q))

    # ---- writing (each is one commit) --------------------------------------------------------

    def create(self, data: IntegrationCreate) -> IntegrationOut:
        channel = kind_of(data.kind)
        cfg = parse_config(channel, data.config)
        row = Integration(
            category=channel.category,
            kind=channel.kind,
            name=data.name,
            enabled=data.enabled,
            config=cfg.model_dump(mode="json", exclude_none=True),
            created_at=self.now(),
            updated_at=self.now(),
        )
        self.s.add(row)
        self.s.commit()
        return self._out(row)

    def update(self, integration_id: str, data: IntegrationUpdate) -> IntegrationOut:
        row = self._row(integration_id)
        channel = kind_of(row.kind)
        if data.name is not None:
            row.name = data.name
        if data.enabled is not None:
            row.enabled = data.enabled
        if data.config is not None:
            merged = _merge_secrets(row.config, data.config, secret_fields(channel.Config))
            row.config = parse_config(channel, merged).model_dump(mode="json", exclude_none=True)
            row.last_error = None  # it was about the old settings
        row.updated_at = self.now()
        self.s.commit()
        return self._out(row)

    def delete(self, integration_id: str) -> None:
        self.s.delete(self._row(integration_id))
        self.s.commit()

    def test(self, integration_id: str) -> TestOut:
        """Send a neutral test message. A failure is a result, not an error."""
        row = self._row(integration_id)
        channel = kind_of(row.kind)
        now = self.now()
        try:
            channel.send(parse_config(channel, row.config), TEST_NOTE)
            row.last_error = None
        except (IntegrationError, Invalid) as e:
            row.last_error = str(e)[:300]
        row.last_test_at = now
        self.s.commit()
        return TestOut(ok=row.last_error is None, error=row.last_error)
