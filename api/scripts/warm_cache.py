"""Pre-fetch the demo papers so the deployed site never shows a cold spinner.

Usage, from api/:
    python scripts/warm_cache.py
"""

import asyncio
import sys
from pathlib import Path

import asyncpg
import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from ghostcite.api import EXAMPLES              # noqa: E402
from ghostcite.checker import run_check          # noqa: E402
from ghostcite.config import DATABASE_URL, USER_EMAIL, redact_secrets  # noqa: E402
from ghostcite.db import RetractionStore         # noqa: E402
from ghostcite.openalex import OpenAlexClient    # noqa: E402


async def main():
    pool = await asyncpg.create_pool(DATABASE_URL, min_size=1, max_size=4)
    http = httpx.AsyncClient(
        headers={"User-Agent": f"GhostCite/1.0 (mailto:{USER_EMAIL})"},
        timeout=30.0,
    )
    store = RetractionStore()
    await store.load(pool)
    oa = OpenAlexClient(http, pool, USER_EMAIL)

    for ex in EXAMPLES:
        try:
            report = await run_check(ex["identifier"], oa, store)
            s = report.summary
            print(
                f"{ex['identifier']:<40} score {s.contamination_score:>5}  "
                f"{s.elapsed_ms:>8} ms  "
                f"(cache {s.cache_hits}/{s.cache_hits + s.cache_misses})"
            )
        except Exception as e:
            print(f"{ex['identifier']:<40} FAILED: {redact_secrets(str(e))}")

    await http.aclose()
    await pool.close()


if __name__ == "__main__":
    asyncio.run(main())