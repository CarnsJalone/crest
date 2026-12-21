from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field


class PushConfigOut(BaseModel):
    available: bool
    public_key: str | None = None  # what the browser needs to subscribe
    reason: str | None = None  # why push is off, in plain words


class PushKeys(BaseModel):
    p256dh: Annotated[str, Field(min_length=1, max_length=200)]
    auth: Annotated[str, Field(min_length=1, max_length=100)]


class PushSubscribeIn(BaseModel):
    """What `PushSubscription.toJSON()` gives in the browser, plus where the app was opened."""

    endpoint: Annotated[str, Field(min_length=1, max_length=1000)]
    keys: PushKeys
    label: Annotated[str, Field(min_length=1, max_length=100)] | None = None
    origin: Annotated[str, Field(max_length=200)] | None = None


class PushSubscriptionOut(BaseModel):
    id: str
    label: str
    created_at: datetime
    last_ok_at: datetime | None
    failures: int
