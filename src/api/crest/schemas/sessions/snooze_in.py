from typing import Literal

from pydantic import BaseModel

MAX_SNOOZES = 3


class SnoozeIn(BaseModel):
    minutes: Literal[3, 5, 10] = 5
