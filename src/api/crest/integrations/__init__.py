"""Integration kinds, by name. Notification services today; sign-in (OIDC) is meant to join."""

from crest.integrations.apprise import Apprise
from crest.integrations.base import (
    REDACTED,
    IntegrationError,
    Notification,
    NotificationChannel,
    secret_fields,
)

REGISTRY: dict[str, NotificationChannel] = {k.kind: k for k in (Apprise(),)}

__all__ = [
    "REDACTED",
    "REGISTRY",
    "IntegrationError",
    "Notification",
    "NotificationChannel",
    "secret_fields",
]
