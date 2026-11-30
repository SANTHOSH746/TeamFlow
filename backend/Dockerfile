FROM ghcr.io/astral-sh/uv:0.8.22 AS uv
FROM python:3.12-slim AS build

ENV UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never UV_CACHE_DIR=/build-cache
WORKDIR /app

RUN --mount=type=bind,from=uv,source=/uv,target=/usr/local/bin/uv,readonly \
    --mount=type=bind,target=/source,readonly \
    --mount=type=tmpfs,target=/build-cache \
    --mount=type=secret,id=teamflow_build_ca \
    if [ -f /run/secrets/teamflow_build_ca ]; then export SSL_CERT_FILE=/run/secrets/teamflow_build_ca; fi; \
    cp /source/pyproject.toml /source/uv.lock . && \
    uv sync --locked --no-dev --no-install-project && \
    cp -r /source/app /source/alembic /source/alembic.ini . && \
    rm pyproject.toml uv.lock

FROM python:3.12-slim
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
RUN useradd --uid 10001 --create-home teamflow

COPY --chown=teamflow:teamflow --from=build /app /app
USER teamflow

EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=6 \
  CMD ["python", "-c", "from urllib.request import urlopen; urlopen('http://127.0.0.1:8000/api/v1/health', timeout=3).close()"]
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000"]
