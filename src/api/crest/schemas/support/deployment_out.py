from typing import Literal

from pydantic import BaseModel


class DeploymentOut(BaseModel):
    type: Literal["container", "native"]
