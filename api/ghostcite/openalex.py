import asyncio
import html
import re

import httpx
import asyncpg
from typing import List, Dict, Any
from ghostcite.db import normalize_id

BASE_URL = "https://api.openalex.org/works"
FIELDS = "id,doi,title,publication_year,publication_date,referenced_works,is_retracted,type,cited_by_count"

MAX_RETRIES = 3

# A DOI is "10.<registrant>/<suffix>"; the suffix runs to the first whitespace.
DOI_RE = re.compile(r"10\.\d{4,9}/[^\s\"<>]+")
# OpenAlex work IDs are a W followed by digits, bare or inside an openalex.org URL.
OA_RE = re.compile(r"\bW\d{5,}\b", re.IGNORECASE)

NOTICE_TYPES = {"retraction", "erratum", "editorial", "expression-of-concern"}
NOTICE_PREFIXES = ("retraction:", "retracted:", "withdrawn:", "expression of concern:", "erratum:")

# OpenAlex passes JATS markup straight through, e.g. "<i>G6PD</i> variant ...".
TAG_RE = re.compile(r"<[^>]+>")


def clean_title(title: str | None) -> str | None:
    """Strip inline markup and unescape entities so titles are safe to render."""
    if not title:
        return title
    return " ".join(html.unescape(TAG_RE.sub("", title)).split())

def is_retraction_notice(work: Dict[str, Any]) -> bool:
    work_type = (work.get("type") or "").lower()
    if work_type in NOTICE_TYPES:
        return True
    title = (work.get("title") or "").lower().strip()
    if title.startswith(NOTICE_PREFIXES):
        return True
    return False

class OpenAlexClient:
    def __init__(self, http_client: httpx.AsyncClient, db_pool: asyncpg.Pool, email: str,
                 max_concurrency: int = 8):
        self.http = http_client
        self.pool = db_pool
        self.email = email
        self.semaphore = asyncio.Semaphore(max_concurrency)
        # Reset per check by reset_stats(); reported in Report.summary.
        self.cache_hits = 0
        self.cache_misses = 0

    def reset_stats(self) -> None:
        self.cache_hits = 0
        self.cache_misses = 0

    async def _get(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """GET with backoff on 429/5xx.

        Raises once the retries are spent rather than returning empty, so a
        dropped batch can never be mistaken for "no results".
        """
        async with self.semaphore:
            for attempt in range(MAX_RETRIES):
                last = attempt == MAX_RETRIES - 1
                try:
                    resp = await self.http.get(BASE_URL, params=params)
                    if resp.status_code == 429 or resp.status_code >= 500:
                        if last:
                            resp.raise_for_status()
                        await asyncio.sleep(2 ** attempt)
                        continue
                    resp.raise_for_status()
                    return resp.json()
                except httpx.HTTPError:
                    if last:
                        raise
                    await asyncio.sleep(2 ** attempt)
        raise httpx.HTTPError("OpenAlex request failed after retries")

    async def get_cached_works(self, ids: List[str]) -> Dict[str, Dict[str, Any]]:
        if not ids:
            return {}
        clean_ids = [normalize_id(i) for i in ids]
        async with self.pool.acquire() as conn:
            # Aliased to the OpenAlex API's field names so cached and freshly
            # fetched works are the same shape downstream.
            rows = await conn.fetch(
                """
                SELECT openalex_id AS id,
                       doi,
                       title,
                       year AS publication_year,
                       publication_date,
                       work_type AS type,
                       cited_by_count,
                       is_retracted,
                       not_found,
                       referenced_works
                FROM work_cache WHERE openalex_id = ANY($1::text[])
                """,
                clean_ids
            )
            return {r["id"]: dict(r) for r in rows}

    async def save_tombstones(self, ids: List[str]):
        """Record IDs OpenAlex did not return, so they are not re-requested.

        referenced_works stays an empty array rather than NULL so a tombstone
        that ever leaks downstream contributes nothing instead of raising.
        """
        if not ids:
            return
        async with self.pool.acquire() as conn:
            await conn.executemany(
                """
                INSERT INTO work_cache (openalex_id, not_found, referenced_works)
                VALUES ($1, TRUE, '{}')
                ON CONFLICT (openalex_id) DO UPDATE
                SET not_found = TRUE, fetched_at = NOW();
                """,
                [(i,) for i in ids],
            )

    async def save_works_to_cache(self, works: List[Dict[str, Any]]):
        if not works:
            return
        records = []
        for w in works:
            # Clean in place so the cache and the live response agree.
            w["title"] = clean_title(w.get("title"))
            records.append((
                normalize_id(w["id"]),
                w.get("doi"),
                w.get("title"),
                w.get("publication_year"),
                w.get("publication_date"),
                w.get("type"),
                w.get("cited_by_count"),
                bool(w.get("is_retracted", False)),
                [normalize_id(r) for r in w.get("referenced_works", [])]
            ))

        async with self.pool.acquire() as conn:
            await conn.executemany("""
                INSERT INTO work_cache (openalex_id, doi, title, year,
                                        publication_date, work_type,
                                        cited_by_count, is_retracted,
                                        referenced_works)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                ON CONFLICT (openalex_id) DO UPDATE
                SET doi = EXCLUDED.doi,
                    title = EXCLUDED.title,
                    year = EXCLUDED.year,
                    publication_date = EXCLUDED.publication_date,
                    work_type = EXCLUDED.work_type,
                    cited_by_count = EXCLUDED.cited_by_count,
                    is_retracted = EXCLUDED.is_retracted,
                    referenced_works = EXCLUDED.referenced_works,
                    fetched_at = NOW();
            """, records)

    async def fetch_batch(self, ids: List[str]) -> List[Dict[str, Any]]:
        clean_ids = list(set([normalize_id(i) for i in ids if i]))
        if not clean_ids:
            return []

        # 1. Read from work_cache
        cached_map = await self.get_cached_works(clean_ids)
        # Tombstones count as hits: knowing an ID is dead is a cached answer.
        live_cached = {k: v for k, v in cached_map.items() if not v.get("not_found")}
        missing_ids = [i for i in clean_ids if i not in cached_map]
        self.cache_hits += len(cached_map)
        self.cache_misses += len(missing_ids)

        fetched_works = []
        if missing_ids:
            # 2. Fetch missing in batches of 50
            for i in range(0, len(missing_ids), 50):
                chunk = missing_ids[i:i + 50]
                params = {
                    "filter": f"openalex:{'|'.join(chunk)}",
                    "select": FIELDS,
                    "per-page": 50,
                    "mailto": self.email
                }
                payload = await self._get(params)
                fetched_works.extend(payload.get("results", []))

            # 3. Cache new results
            if fetched_works:
                await self.save_works_to_cache(fetched_works)

            # 4. Tombstone whatever never came back -- merged or deleted works
            # that would otherwise be re-requested on every single check.
            returned = {normalize_id(w["id"]) for w in fetched_works}
            await self.save_tombstones([i for i in missing_ids if i not in returned])

        # Merge cached and fetched works
        combined = fetched_works + list(live_cached.values())
        return combined

    async def get_cached_by_doi(self, doi: str) -> Dict[str, Any] | None:
        """Look a DOI up in work_cache, so a repeat check skips the network."""
        async with self.pool.acquire() as conn:
            row = await conn.fetchrow(
                """
                SELECT openalex_id AS id, doi, title, year AS publication_year,
                       publication_date, work_type AS type, cited_by_count,
                       is_retracted, referenced_works
                FROM work_cache
                WHERE (doi = $1 OR doi = $2)
                  AND NOT COALESCE(not_found, FALSE)
                LIMIT 1
                """,
                doi,
                f"https://doi.org/{doi}",
            )
            return dict(row) if row else None

    async def fetch_by_doi(self, doi: str) -> Dict[str, Any] | None:
        cached = await self.get_cached_by_doi(doi)
        if cached:
            self.cache_hits += 1
            return cached

        # filter=doi: keeps the DOI in the query string, where characters like
        # the parentheses in 10.1016/S0140-6736(20)31180-6 need no special care.
        params = {
            "filter": f"doi:{doi}",
            "select": FIELDS,
            "per-page": 1,
            "mailto": self.email,
        }
        self.cache_misses += 1
        results = (await self._get(params)).get("results", [])
        if not results:
            return None
        await self.save_works_to_cache(results)
        return results[0]

    async def resolve_work(self, identifier: str) -> Dict[str, Any] | None:
        """Resolve a DOI, a doi.org URL, or an OpenAlex ID/URL to one work."""
        s = (identifier or "").strip()
        if not s:
            return None

        # Check DOI first when the string is unmistakably one, so a DOI suffix
        # that happens to look like a work ID can't be misread.
        if s.lower().startswith("10.") or "doi.org" in s.lower():
            m = DOI_RE.search(s)
            return await self.fetch_by_doi(m.group(0).rstrip(".").lower()) if m else None

        m = OA_RE.search(s)
        if m:
            found = await self.fetch_batch([m.group(0).upper()])
            return found[0] if found else None

        m = DOI_RE.search(s)
        if m:
            return await self.fetch_by_doi(m.group(0).rstrip(".").lower())

        return None