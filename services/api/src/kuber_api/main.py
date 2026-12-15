"""App factory. Run locally: uvicorn kuber_api.main:app --reload --port 8000"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from kuber_api import __version__
from kuber_api.errors import install_error_handlers
from kuber_api.routers import health
from kuber_api.settings import get_settings


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="KUBER API",
        version=__version__,
        description="Open financial terminal API. Information only — not investment advice.",
        docs_url="/docs",
        openapi_url="/v1/openapi.json",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )
    install_error_handlers(app)
    app.include_router(health.router, prefix="/v1")
    return app


app = create_app()
