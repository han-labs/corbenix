# Stage 1: Build isolated virtual environment with Python dependencies
FROM python:3.12-slim AS builder

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

COPY pyproject.toml ./
COPY app ./app

RUN pip install --upgrade pip \
    && pip install --no-cache-dir -e . \
    && rm -rf /root/.cache/pip

# Stage 2: Minimal runtime image copying only /opt/venv and runtime sources
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:$PATH" \
    PYTHONPATH=/app

WORKDIR /app

RUN mkdir -p /data/media

COPY --from=builder /opt/venv /opt/venv
COPY pyproject.toml mcp_servers.json alembic.ini ./
COPY app ./app
COPY alembic ./alembic
COPY tests ./tests

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1"]
