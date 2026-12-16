# KUBER API image. Build from the repo root (it needs py/kuber_core):
#   docker build -f services/api/Dockerfile -t kuber-api .
FROM python:3.12-slim AS build
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /src
COPY py/kuber_core py/kuber_core
COPY services/api services/api
RUN python -m venv /opt/venv \
 && /opt/venv/bin/pip install "./py/kuber_core[postgres]" ./services/api

FROM python:3.12-slim
ENV PATH=/opt/venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN useradd --create-home --uid 10001 kuber
COPY --from=build /opt/venv /opt/venv
USER kuber
WORKDIR /home/kuber
EXPOSE 8000
# Hosts such as Render pass the port in $PORT.
CMD ["sh", "-c", "uvicorn kuber_api.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
