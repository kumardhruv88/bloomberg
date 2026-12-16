from functools import lru_cache

from kuber_core.db import DEFAULT_DATABASE_URL, REPO_ROOT
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=REPO_ROOT / ".env", extra="ignore")

    database_url: str = DEFAULT_DATABASE_URL
    # SEC fair-access policy asks for a descriptive User-Agent with contact details.
    sec_user_agent: str = "KUBER-Research/0.1 (open-source terminal; configure SEC_USER_AGENT)"
    http_timeout: float = 30.0


@lru_cache
def get_settings() -> Settings:
    return Settings()
