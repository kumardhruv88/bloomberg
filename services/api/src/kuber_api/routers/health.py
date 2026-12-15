from datetime import UTC, datetime

from fastapi import APIRouter
from pydantic import BaseModel

from kuber_api import __version__
from kuber_api.settings import get_settings

router = APIRouter(tags=["system"])


class Health(BaseModel):
    status: str
    version: str
    env: str
    time: datetime


@router.get("/health", response_model=Health)
async def health() -> Health:
    return Health(status="ok", version=__version__, env=get_settings().env, time=datetime.now(UTC))
