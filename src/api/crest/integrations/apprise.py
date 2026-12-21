"""Apprise (https://github.com/caronc/apprise-api): one self-hosted service that fans out to many
others. We call its REST API; it holds the knowledge of how to reach each one."""

import base64
from typing import Annotated, ClassVar
from urllib.parse import quote

from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.types import JsonValue

from crest.integrations import http
from crest.integrations.base import IntegrationError, Notification

SECRET: dict[str, JsonValue] = {"secret": True}


class AppriseConfig(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    base_url: Annotated[
        str,
        Field(
            min_length=1,
            max_length=300,
            pattern=r"^https?://\S+$",
            title="Apprise address",
            description="Where your Apprise API runs, like http://apprise.local:8000",
        ),
    ]
    key: Annotated[
        str | None,
        Field(
            default=None,
            max_length=100,
            pattern=r"^[A-Za-z0-9_-]+$",
            title="Config key",
            description="A saved Apprise config on that server. Use this or the URLs below",
            json_schema_extra=SECRET,
        ),
    ]
    urls: Annotated[
        list[Annotated[str, Field(min_length=1, max_length=500)]] | None,
        Field(
            default=None,
            max_length=20,
            title="Service URLs",
            description="Apprise service URLs, one per line. Use these or a config key",
            json_schema_extra=SECRET,
        ),
    ]
    tag: Annotated[
        str | None,
        Field(default=None, max_length=50, description="Only notify services with this tag"),
    ]
    username: Annotated[
        str | None,
        Field(default=None, max_length=100, description="If the server asks for a login"),
    ]
    password: Annotated[str | None, Field(default=None, max_length=200, json_schema_extra=SECRET)]
    verify_tls: Annotated[
        bool,
        Field(
            default=True,
            title="Check the certificate",
            description="Turn off for a self-signed one",
        ),
    ]
    timeout_seconds: Annotated[int, Field(default=10, ge=1, le=60, title="Give up after (seconds)")]

    @model_validator(mode="after")
    def _one_way_to_say_where(self) -> "AppriseConfig":
        if bool(self.key) == bool(self.urls):
            raise ValueError("give either a config key or service URLs, not both and not neither")
        return self


class Apprise:
    kind: ClassVar[str] = "apprise"
    category: ClassVar[str] = "notifications"
    label: ClassVar[str] = "Apprise"
    Config: ClassVar[type[BaseModel]] = AppriseConfig

    def send(self, config: BaseModel, note: Notification) -> int | None:
        cfg = AppriseConfig.model_validate(config.model_dump())
        base = cfg.base_url.rstrip("/")
        url = f"{base}/notify/{quote(cfg.key, safe='')}" if cfg.key else f"{base}/notify/"
        body = f"{note.body}\n{note.url}" if note.url else note.body
        payload: dict[str, object] = {
            "title": note.title,
            "body": body,
            "type": "info",
            "format": "text",
        }
        if cfg.urls:
            payload["urls"] = ",".join(cfg.urls)
        if cfg.tag:
            payload["tag"] = cfg.tag
        headers = {}
        if cfg.username:
            login = f"{cfg.username}:{cfg.password or ''}".encode()
            headers["Authorization"] = "Basic " + base64.b64encode(login).decode()
        status = http.post_json(
            url,
            payload,
            headers=headers,
            timeout=cfg.timeout_seconds,
            verify_tls=cfg.verify_tls,
        )
        if status == 401 or status == 403:
            raise IntegrationError("Apprise refused the login")
        if status == 404:
            raise IntegrationError("Apprise does not know that config key")
        if not 200 <= status < 300:
            raise IntegrationError(f"Apprise answered {status}")
        return status
