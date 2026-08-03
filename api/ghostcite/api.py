import json
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

import asyncpg
import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from ghostcite.config import DATABASE_URL, USER_EMAIL, redact_secrets
from ghostcite.checker import Report, run_check
from ghostcite.db import RetractionStore
from ghostcite.openalex import OpenAlexClient

logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parents[2]
FINDINGS = ROOT / "data" / "findings" / "summary.json"

# Precached on deploy by scripts/warm_cache.py, so a first-time visitor never
# waits on a cold lookup.
EXAMPLES = [
    {
        "identifier": "10.1111/cts.13050",
        "label": "Reimagining peer review for translational health science",
        "note": "43 of its 46 flagged citations came after the retraction — the finding this tool exists to catch.",
    },
    {
        "identifier": "10.1016/S0140-6736(20)31180-6",
        "label": "The Surgisphere hydroxychloroquine study",
        "note": "Retracted June 2020 — but every citation here predates the notice. The good-faith case.",
    },
    {
        "identifier": "10.1038/nature04533",
        "label": "The amyloid-beta *56 Alzheimer's paper",
        "note": "Retracted 2024 after 18 years and thousands of citations.",
    },
    {
        "identifier": "10.1016/S0140-6736(97)11096-0",
        "label": "Wakefield MMR (1998)",
        "note": "Retracted 2010. Still cited today.",
    },
]

store = RetractionStore()


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.pool = await asyncpg.create_pool(DATABASE_URL, min_size=2, max_size=10)
    app.state.http = httpx.AsyncClient(
        headers={"User-Agent": f"GhostCite/1.0 (mailto:{USER_EMAIL})"},
        timeout=20.0,
    )
    await store.load(app.state.pool)
    app.state.oa = OpenAlexClient(app.state.http, app.state.pool, USER_EMAIL)
    yield
    await app.state.http.aclose()
    await app.state.pool.close()


app = FastAPI(title="GhostCite API", version="1.0.0", lifespan=lifespan)

# Comma-separated origins; defaults to local dev.
_origins = os.getenv(
    "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in _origins if o.strip()],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def _client_ip(request: Request) -> str:
    # The API only accepts connections from the reverse proxy on the same
    # host (see docker-compose.prod.yml, which binds it to 127.0.0.1), so
    # the proxy is trusted to set this header to the real client IP.
    forwarded = request.headers.get("x-forwarded-for")
    return forwarded.strip() if forwarded else get_remote_address(request)


limiter = Limiter(key_func=_client_ip)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


class CheckReq(BaseModel):
    identifier: str


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "flagged_count": len(store.flagged_set),
        "retracted_count": len(store.retracted_set),
        "concern_count": len(store.flagged_set) - len(store.retracted_set),
    }


@app.get("/api/examples")
async def examples():
    return {"examples": EXAMPLES}


@app.get("/api/stats")
async def stats():
    """Headline numbers from the bulk run, written by scripts/bulk_analysis.py."""
    if not FINDINGS.exists():
        raise HTTPException(status_code=404, detail="No findings generated yet.")
    return json.loads(FINDINGS.read_text())


def _upstream_detail(e: httpx.HTTPError) -> str:
    """A short, safe reason for a 502.

    httpx puts the failing URL in its exception message, and in "param" auth
    mode that URL contains the OpenAlex key. So the client is told the status
    and nothing else -- never the exception text, never the URL.
    """
    if isinstance(e, httpx.HTTPStatusError):
        code = e.response.status_code
        if code == 429:
            return "OpenAlex is rate-limiting requests (HTTP 429). Try again shortly."
        return f"OpenAlex returned HTTP {code}."
    if isinstance(e, httpx.TimeoutException):
        return "OpenAlex timed out."
    return "OpenAlex could not be reached."


@app.post("/api/check", response_model=Report)
@limiter.limit("10/minute")
async def check_endpoint(req: CheckReq, request: Request):
    # Only the two failures a client can act on are translated. Anything else
    # is a bug and should surface as a 500 with a real traceback in the logs.
    try:
        return await run_check(req.identifier, app.state.oa, store)
    except LookupError as e:
        # Built from the caller's own identifier, so nothing to leak.
        raise HTTPException(status_code=404, detail=str(e))
    except httpx.HTTPError as e:
        # Redacted rather than logged via exception(): the traceback would
        # reproduce the same credential-bearing URL in the log file.
        logger.error(
            "OpenAlex request failed for %s: %s",
            req.identifier,
            redact_secrets(str(e)),
        )
        raise HTTPException(status_code=502, detail=_upstream_detail(e))