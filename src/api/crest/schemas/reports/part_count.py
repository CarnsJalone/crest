from pydantic import BaseModel

from crest.schemas.reports.part_name import PartName


class PartCount(BaseModel):
    part: PartName
    count: int
