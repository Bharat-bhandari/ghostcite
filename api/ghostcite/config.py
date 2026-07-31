"""Central config, loaded from the environment (see .env.example)."""

import os
from urllib.parse import quote

from dotenv import load_dotenv

load_dotenv()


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
    database = os.getenv("PGDATABASE", "retraction_db")
    return f"postgresql://{user}:{password}@{host}:{port}/{database}"


DATABASE_URL = _build_dsn()
USER_EMAIL = os.getenv("USER_EMAIL", "")
