from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration from environment / .env (see repo .env.example)."""

    model_config = SettingsConfigDict(env_file=".env", env_prefix="", extra="ignore")

    env: str = Field(default="local", alias="KUBER_ENV")
    database_url: str = "postgresql+asyncpg://kuber:kuber@localhost:5432/kuber"
    redis_url: str = "redis://localhost:6379/0"
    cors_origins: list[str] = Field(default=["http://localhost:3000"], alias="KUBER_CORS_ORIGINS")


@lru_cache
def get_settings() -> Settings:
    return Settings()
