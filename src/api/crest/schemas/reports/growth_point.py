from datetime import date

from pydantic import BaseModel


class GrowthPoint(BaseModel):
    date: date
    total: int  # waves ridden up to and including that day
