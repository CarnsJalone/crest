from pydantic import BaseModel


class WindowAvg(BaseModel):
    avg: float  # how strong waves started, on average
    n: int  # rated waves behind it
