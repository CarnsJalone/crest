"""How this crest is deployed: set by the operator, else detected."""

from typing import Literal

from crest.containers import in_container
from crest.settings import Settings


def deployment_type(settings: Settings) -> Literal["container", "native"]:
    return settings.deployment_type or ("container" if in_container() else "native")
