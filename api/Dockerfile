FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /app

# Dependencies first so the layer caches across code changes.
COPY pyproject.toml ./
RUN pip install --no-cache-dir \
        "asyncpg>=0.31.0" \
        "fastapi>=0.141.1" \
        "httpx>=0.28.1" \
        "pydantic>=2.13.4" \
        "python-dotenv>=1.2.2" \
        "slowapi>=0.1.9" \
        "uvicorn>=0.52.0"

COPY ghostcite ./ghostcite
COPY scripts ./scripts

EXPOSE 8000

CMD ["uvicorn", "ghostcite.api:app", "--host", "0.0.0.0", "--port", "8000"]