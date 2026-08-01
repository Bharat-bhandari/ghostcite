"""Central config, loaded from the environment (see .env.example)."""

import os
import re
from pathlib import Path
from urllib.parse import quote

from dotenv import load_dotenv

# Look for .env at the repo root and under api/, so `python scripts/ingest.py`
# and `uvicorn ghostcite.api:app` both pick it up regardless of cwd. Real
# environment variables always win (that is how the container is configured).
_API_DIR = Path(__file__).resolve().parents[1]
_ROOT = _API_DIR.parent
for _candidate in (_ROOT / ".env", _API_DIR / ".env"):
    if _candidate.exists():
        load_dotenv(_candidate, override=False)
load_dotenv(override=False)


def _require(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(
            f"Missing required environment variable {name}. "
            "Copy .env.example to .env and fill it in."
        )
    return value


def _build_dsn() -> str:
    # A full URL wins if one is set (handy for deployment / managed Postgres).
    dsn = os.getenv("DATABASE_URL")
    if dsn:
        return dsn

    # Otherwise assemble it from parts. quote() percent-encodes characters like
    # '@' in the password, which would otherwise make asyncpg misread the host.
    user = quote(os.getenv("PGUSER", "postgres"), safe="")
    password = quote(_require("PGPASSWORD"), safe="")
    host = os.getenv("PGHOST", "127.0.0.1")
    port = os.getenv("PGPORT", "5432")
    database = os.getenv("PGDATABASE", "ghostcite")
    return f"postgresql://{user}:{password}@{host}:{port}/{database}"


DATABASE_URL = _build_dsn()
USER_EMAIL = os.getenv("USER_EMAIL", "")

# Optional authenticated OpenAlex access: much higher rate limits than the
# anonymous polite pool. Left empty, everything falls back to mailto only.
OPENALEX_API_KEY = os.getenv("OPENALEX_API_KEY", "")
# How the key is sent: "param" puts api_key in the query string, "bearer"
# sends an Authorization header. Verify which your account expects.
OPENALEX_AUTH_MODE = os.getenv("OPENALEX_AUTH_MODE", "param").lower()

# In "param" mode the key travels in the query string, so any httpx error
# message -- which quotes the failing URL in full -- carries the credential.
# Nothing derived from an exception may reach a log or a response unredacted.
_API_KEY_PARAM_RE = re.compile(r"(api_key=)[^&\s\"'>]+", re.IGNORECASE)


def redact_secrets(text: str) -> str:
    """Strip the OpenAlex key out of anything bound for a log or a client."""
    if not text:
        return text
    if OPENALEX_API_KEY:
        text = text.replace(OPENALEX_API_KEY, "***")
    return _API_KEY_PARAM_RE.sub(r"\1***", text)
