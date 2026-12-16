from functools import lru_cache

from kuber_core.db import DEFAULT_DATABASE_URL, REPO_ROOT
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration from environment / repo-root .env (see .env.example)."""

    model_config = SettingsConfigDict(env_file=REPO_ROOT / ".env", extra="ignore")

    env: str = Field(default="local", alias="KUBER_ENV")
    database_url: str = DEFAULT_DATABASE_URL
    redis_url: str = "redis://localhost:6379/0"
    # SEC fair-access policy asks for a descriptive User-Agent with contact details.
    sec_user_agent: str = "KUBER-Research/0.1 (open-source terminal; configure SEC_USER_AGENT)"
    http_timeout: float = 30.0
    cors_origins: list[str] = Field(default=["http://localhost:8732"], alias="KUBER_CORS_ORIGINS")


@lru_cache
def get_settings() -> Settings:
    return Settings()
