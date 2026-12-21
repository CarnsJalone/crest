"""What an integration kind is. One class per kind, found in `crest.integrations.REGISTRY`.

Add a notification service: a class here that implements `NotificationChannel`, registered in
`crest/integrations/__init__.py`. The API, the dispatcher and the settings page need no change.
"""

from dataclasses import dataclass
from typing import ClassVar, Protocol

from pydantic import BaseModel

REDACTED = "********"


class IntegrationError(Exception):
    """A readable reason a service could not be reached or refused us. Never holds a secret."""


@dataclass(frozen=True)
class Notification:
    title: str
    body: str
    url: str | None = None  # where tapping it should lead, when we know our public address
    path: str | None = None  # the same place as an app path (for the browser's own origin)


class NotificationChannel(Protocol):
    kind: ClassVar[str]
    category: ClassVar[str]
    label: ClassVar[str]
    Config: ClassVar[type[BaseModel]]

    def send(self, config: BaseModel, note: Notification) -> int | None:
        """Deliver it; return the HTTP status if there is one. Raise IntegrationError on failure."""
        ...


def secret_fields(config: type[BaseModel]) -> list[str]:
    """Names of the fields marked `json_schema_extra={"secret": True}`."""
    return [
        name
        for name, f in config.model_fields.items()
        if isinstance(f.json_schema_extra, dict) and f.json_schema_extra.get("secret")
    ]
