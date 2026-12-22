from typing import Literal

from pydantic import BaseModel


class BreakExtendIn(BaseModel):
    minutes: Literal[1, 3, 5, 10]
