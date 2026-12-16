from functools import lru_cache

from kuber_core.db import DEFAULT_DATABASE_URL, REPO_ROOT
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_SEC_USER_AGENT = "KUBER-Research/0.1 (open-source terminal; configure SEC_USER_AGENT)"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=REPO_ROOT / ".env", extra="ignore")

    database_url: str = DEFAULT_DATABASE_URL
    # SEC fair-access policy asks for a descriptive User-Agent with contact details.
    sec_user_agent: str = DEFAULT_SEC_USER_AGENT
    http_timeout: float = 30.0
    # Twelve Data free plan: 8 credits/minute, 800/day. Empty disables the provider.
    twelvedata_api_key: str = ""
    # FRED (BIS house prices). Empty skips the housing job.
    fred_api_key: str = ""

    @field_validator("sec_user_agent", mode="before")
    @classmethod
    def _default_blank_user_agent(cls, value: object) -> object:
        # `SEC_USER_AGENT=` in .env yields "", which SEC rejects; fall back to the default.
        if value is None or (isinstance(value, str) and not value.strip()):
            return DEFAULT_SEC_USER_AGENT
        return value.strip() if isinstance(value, str) else value


@lru_cache
def get_settings() -> Settings:
    return Settings()
