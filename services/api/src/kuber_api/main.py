"""App factory. Run locally: uvicorn kuber_api.main:app --reload --port 8000"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from kuber_core.db import init_db, make_engine
from sqlalchemy.ext.asyncio import AsyncEngine

from kuber_api import __version__
from kuber_api.errors import install_error_handlers
from kuber_api.routers import (
    advisor,
    ai,
    analytics,
    ask,
    company,
    countries,
    crypto,
    fred,
    fundamentals,
    health,
    housing,
    intraday,
    markets,
    news,
    prices,
    rag,
    rates,
    screener,
    securities,
    trade,
    trading,
    trading_analysis,
    voice,
    web,
    world,
)
from kuber_api.settings import get_settings


def create_app(engine: AsyncEngine | None = None) -> FastAPI:
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.engine = engine or make_engine(settings.database_url)
        await init_db(app.state.engine)
        app.state.http = httpx.AsyncClient(
            timeout=settings.http_timeout,
            headers={"User-Agent": settings.sec_user_agent, "Accept-Encoding": "gzip, deflate"},
            follow_redirects=True,
        )
        yield
        await app.state.http.aclose()
        if engine is None:
            await app.state.engine.dispose()

    app = FastAPI(
        title="KUBER API",
        version=__version__,
        description="Open financial terminal API. Information only — not investment advice.",
        docs_url="/docs",
        openapi_url="/v1/openapi.json",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_origin_regex=settings.cors_origin_regex or None,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )
    # Snapshot and crypto payloads are large JSON lists: compress them.
    app.add_middleware(GZipMiddleware, minimum_size=2048)
    install_error_handlers(app)
    app.include_router(health.router, prefix="/v1")
    app.include_router(ai.router, prefix="/v1")
    app.include_router(advisor.router, prefix="/v1")
    app.include_router(voice.router, prefix="/v1")
    app.include_router(securities.search_router, prefix="/v1")
    app.include_router(securities.router, prefix="/v1")
    app.include_router(prices.router, prefix="/v1")
    app.include_router(markets.router, prefix="/v1")
    app.include_router(fundamentals.router, prefix="/v1")
    app.include_router(analytics.router, prefix="/v1")
    app.include_router(crypto.router, prefix="/v1")
    app.include_router(world.router, prefix="/v1")
    app.include_router(countries.router, prefix="/v1")
    app.include_router(housing.router, prefix="/v1")
    app.include_router(rates.router, prefix="/v1")
    app.include_router(trade.router, prefix="/v1")
    app.include_router(news.router, prefix="/v1")
    app.include_router(trading.router, prefix="/v1")
    app.include_router(trading_analysis.router, prefix="/v1")
    app.include_router(web.router, prefix="/v1")
    app.include_router(screener.router, prefix="/v1")
    app.include_router(company.router, prefix="/v1")
    app.include_router(ask.router, prefix="/v1")
    app.include_router(rag.router, prefix="/v1")
    app.include_router(fred.router, prefix="/v1")
    app.include_router(intraday.router, prefix="/v1")
    return app


app = create_app()
