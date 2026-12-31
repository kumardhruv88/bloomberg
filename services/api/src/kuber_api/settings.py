from functools import lru_cache

from kuber_core.db import DEFAULT_DATABASE_URL, REPO_ROOT
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_SEC_USER_AGENT = "KUBER-Research/0.1 (open-source terminal; configure SEC_USER_AGENT)"


class Settings(BaseSettings):
    """Runtime configuration from environment / repo-root .env (see .env.example)."""

    model_config = SettingsConfigDict(env_file=REPO_ROOT / ".env", extra="ignore")

    env: str = Field(default="local", alias="KUBER_ENV")
    database_url: str = DEFAULT_DATABASE_URL
    redis_url: str = "redis://localhost:6379/0"
    # SEC fair-access policy asks for a descriptive User-Agent with contact details.
    sec_user_agent: str = DEFAULT_SEC_USER_AGENT
    http_timeout: float = 30.0
    cors_origins: list[str] = Field(default=["http://localhost:8732"], alias="KUBER_CORS_ORIGINS")
    # Optional pattern for origins that change per deploy, e.g. Vercel previews:
    # https://kuber-[a-z0-9-]+\.vercel\.app
    cors_origin_regex: str | None = Field(default=None, alias="KUBER_CORS_ORIGIN_REGEX")
    # Optional provider keys: endpoints that need one answer 503 when it is missing.
    newsdata_api_key: str | None = None
    finnhub_api_key: str | None = None
    fred_api_key: str | None = None
    # Intraday bars for US stocks, ETFs and FX (GIP). Daily bars use it in the ingest service.
    twelvedata_api_key: str | None = None
    # Ask KUBER: Groq first, Gemini as fallback (both through their OpenAI-compatible APIs).
    groq_api_key: str | None = None
    gemini_api_key: str | None = None
    # Cloudflare Workers AI: a third free quota (10,000 neurons a day). Needs both values.
    cloudflare_account_id: str | None = None
    cloudflare_api_token: str | None = None
    groq_model: str = "openai/gpt-oss-120b"
    gemini_model: str = "gemini-flash-latest"
    ask_requests_per_minute: int = 12
    # KUBER Advisor: specialists rotate over this pool so each model's free quota is shared out;
    # the lead model writes the final report. Entries are "groq:<model>",
    # "gemini:<model>" or "cloudflare:<model>"; providers without a key are skipped.
    advisor_models: str = (
        "groq:openai/gpt-oss-20b,groq:qwen/qwen3.8-27b,groq:openai/gpt-oss-120b,"
        "gemini:gemini-flash-latest,cloudflare:@cf/zai-org/glm-4.7-flash,"
        "cloudflare:@cf/openai/gpt-oss-20b"
    )
    advisor_lead_models: str = (
        "groq:openai/gpt-oss-120b,gemini:gemini-flash-latest,cloudflare:@cf/openai/gpt-oss-120b"
    )
    advisor_requests_per_minute: int = 4
    # Gemini Live models for the voice agent, tried in order when minting a session token.
    gemini_live_models: str = "gemini-4-live,gemini-3.8-live,gemini-2.5-flash-native-audio-latest"
    voice_sessions_per_minute: int = 3
    # Retrieval (RAG) over filings and news: Gemini embeddings (free tier), cut to a few
    # dimensions so vectors stay small in Postgres. Without a key, search is keyword-only.
    rag_embedding_model: str = "gemini-embedding-001"
    rag_embedding_dims: int = 256
    # Chunks embedded per search request when older chunks still lack vectors.
    rag_embed_backfill: int = 40
    # Live web search: Tavily when a key is set, else Groq's built-in browser on these models.
    tavily_api_key: str | None = None
    web_search_model: str = "openai/gpt-oss-20b,openai/gpt-oss-120b"
    analyses_per_minute: int = 3
    # Trading desk. SEBI requires a 30-day lag on market prices used for education, and warned in
    # November 2024 about apps that offer paper trading on listed Indian shares, so simulated
    # Indian orders and per-stock views stay off unless the site owner turns them on (docs/26).
    india_price_lag_days: int = Field(default=30, ge=0, alias="KUBER_INDIA_PRICE_LAG_DAYS")
    india_paper_trading: bool = Field(default=False, alias="KUBER_INDIA_PAPER_TRADING")
    # Tracing: finished AI traces go to Langfuse (free cloud tier or self-hosted) when both keys
    # are set. GET /v1/ai/traces shows questions and answers only with KUBER_ADMIN_TOKEN.
    langfuse_public_key: str | None = None
    langfuse_secret_key: str | None = None
    langfuse_host: str = "https://cloud.langfuse.com"
    admin_token: str | None = Field(default=None, alias="KUBER_ADMIN_TOKEN")
    # Wikimedia's robot policy rejects User-Agents without a contact URL or email.
    # Set WIKI_CONTACT to the project's public repo URL; the default is a neutral public page.
    wiki_contact: str = "https://github.com/topics/financial-terminal"

    @field_validator("sec_user_agent", mode="before")
    @classmethod
    def _default_user_agent(cls, v: object) -> object:
        """A blank SEC_USER_AGENT= line in .env falls back to the default."""
        return DEFAULT_SEC_USER_AGENT if v is None or (isinstance(v, str) and not v.strip()) else v

    @field_validator(
        "newsdata_api_key",
        "finnhub_api_key",
        "fred_api_key",
        "twelvedata_api_key",
        "groq_api_key",
        "gemini_api_key",
        "tavily_api_key",
        "cloudflare_account_id",
        "cloudflare_api_token",
        "langfuse_public_key",
        "langfuse_secret_key",
        "admin_token",
        mode="before",
    )
    @classmethod
    def _blank_is_none(cls, v: object) -> object:
        return None if isinstance(v, str) and not v.strip() else v


@lru_cache
def get_settings() -> Settings:
    return Settings()
