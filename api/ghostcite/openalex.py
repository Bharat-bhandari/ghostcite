import asyncio
import html
import logging
import re

import httpx
import asyncpg
from typing import List, Dict, Any
from ghostcite.db import normalize_id
from ghostcite.config import OPENALEX_API_KEY, OPENALEX_AUTH_MODE

logger = logging.getLogger(__name__)

BASE_URL = "https://api.openalex.org/works"
FIELDS = (
    "id,doi,title,publication_year,publication_date,referenced_works,"
    "is_retracted,type,cited_by_count,authorships,primary_location"
)

# Enough to identify a paper on sight without turning the row into a citation.
MAX_AUTHORS_STORED = 12

MAX_RETRIES = 5

# Anonymous polite pool is ~10 req/s. An authenticated key raises that
# substantially, so pace less aggressively when one is configured.
MIN_REQUEST_INTERVAL = 0.03 if OPENALEX_API_KEY else 0.15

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

def extract_authors(work: Dict[str, Any]) -> List[str]:
    """Author display names, in OpenAlex's own order (first author first)."""
    names = []
    for a in (work.get("authorships") or []):
        name = ((a or {}).get("author") or {}).get("display_name")
        if name:
            names.append(" ".join(name.split()))
        if len(names) >= MAX_AUTHORS_STORED:
            break
    return names


def extract_venue(work: Dict[str, Any]) -> str | None:
    """The journal or repository a work appeared in, where OpenAlex has one."""
    source = ((work.get("primary_location") or {}).get("source") or {})
    name = source.get("display_name")
    return " ".join(name.split()) if name else None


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
                 max_concurrency: int | None = None, api_key: str | None = None):
        self.http = http_client
        self.pool = db_pool
        self.email = email
        self.api_key = OPENALEX_API_KEY if api_key is None else api_key
        if max_concurrency is None:
            max_concurrency = 12 if self.api_key else 4
        self.semaphore = asyncio.Semaphore(max_concurrency)
        self._pace_lock = asyncio.Lock()
        self._last_request = 0.0
        # Reset per check by reset_stats(); reported in Report.summary.
        self.cache_hits = 0
        self.cache_misses = 0

    def _auth(self, params: Dict[str, Any]) -> tuple[Dict[str, Any], Dict[str, str]]:
        """Attach credentials the way this account expects."""
        headers: Dict[str, str] = {}
        if not self.api_key:
            return params, headers
        if OPENALEX_AUTH_MODE == "bearer":
            headers["Authorization"] = f"Bearer {self.api_key}"
        else:
            params = {**params, "api_key": self.api_key}
        return params, headers

    def reset_stats(self) -> None:
        self.cache_hits = 0
        self.cache_misses = 0

    async def _pace(self) -> None:
        """Space requests out globally, whatever the caller's concurrency."""
        async with self._pace_lock:
            now = asyncio.get_event_loop().time()
            wait = self._last_request + MIN_REQUEST_INTERVAL - now
            if wait > 0:
                await asyncio.sleep(wait)
            self._last_request = asyncio.get_event_loop().time()

    async def _get(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """GET with pacing and backoff on 429/5xx.

        Raises once the retries are spent rather than returning empty, so a
        dropped batch can never be mistaken for "no results" -- silently
        missing data would corrupt a bulk run's denominator.
        """
        async with self.semaphore:
            for attempt in range(MAX_RETRIES):
                last = attempt == MAX_RETRIES - 1
                await self._pace()
                auth_params, auth_headers = self._auth(params)
                try:
                    resp = await self.http.get(
                        BASE_URL, params=auth_params, headers=auth_headers or None
                    )
                    if resp.status_code == 429 or resp.status_code >= 500:
                        if last:
                            resp.raise_for_status()
                        # Honour Retry-After when the server sends one;
                        # otherwise exponential backoff from 2s.
                        retry_after = resp.headers.get("Retry-After")
                        delay = (
                            float(retry_after)
                            if retry_after and retry_after.isdigit()
                            else 2 ** (attempt + 1)
                        )
                        # Silence here reads as a hang. Say what is happening.
                        print(
                            f"  [openalex] HTTP {resp.status_code}, "
                            f"retry {attempt + 1}/{MAX_RETRIES} in {delay:.0f}s",
                            flush=True,
                        )
                        await asyncio.sleep(delay)
                        continue
                    resp.raise_for_status()
                    return resp.json()
                except httpx.HTTPStatusError:
                    if last:
                        raise
                    await asyncio.sleep(2 ** (attempt + 1))
                except httpx.HTTPError:
                    if last:
                        raise
                    await asyncio.sleep(2 ** attempt)
        raise httpx.HTTPError("OpenAlex request failed after retries")

    async def get_json(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """Public paced+retrying GET, for callers building their own queries.

        Scripts must route through this rather than the raw httpx client, or
        they bypass the rate limiting and trip 429s on the first request.
        """
        return await self._get({**params, "mailto": self.email})

    async def get_cached_works(self, ids: List[str]) -> Dict[str, Dict[str, Any]]:
        if not ids:
            return {}
        clean_ids = [normalize_id(i) for i in ids]
        async with self.pool.acquire() as conn:
            # Aliased to the OpenAlex API's field names so cached and freshly
            # fetched works are the same shape downstream.
            # authors IS NULL means the row predates author/venue caching, so
            # it is treated as a miss and refetched once. An enriched work with
            # no listed authors stores '{}', which is not NULL and stays a hit.
            # Tombstones carry no authors by definition and must stay hits.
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
                       referenced_works,
                       authors,
                       venue
                FROM work_cache
                WHERE openalex_id = ANY($1::text[])
                  AND (authors IS NOT NULL OR COALESCE(not_found, FALSE))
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
            # Normalise in place so a freshly fetched work and a cached row are
            # the same shape downstream: authorships/primary_location collapse
            # to the authors/venue the cache stores.
            w["title"] = clean_title(w.get("title"))
            w["authors"] = extract_authors(w)
            w["venue"] = extract_venue(w)
            records.append((
                normalize_id(w["id"]),
                w.get("doi"),
                w.get("title"),
                w.get("publication_year"),
                w.get("publication_date"),
                w.get("type"),
                w.get("cited_by_count"),
                bool(w.get("is_retracted", False)),
                [normalize_id(r) for r in w.get("referenced_works", [])],
                w["authors"],
                w["venue"],
            ))

        async with self.pool.acquire() as conn:
            await conn.executemany("""
                INSERT INTO work_cache (openalex_id, doi, title, year,
                                        publication_date, work_type,
                                        cited_by_count, is_retracted,
                                        referenced_works, authors, venue)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
                ON CONFLICT (openalex_id) DO UPDATE
                SET doi = EXCLUDED.doi,
                    title = EXCLUDED.title,
                    year = EXCLUDED.year,
                    publication_date = EXCLUDED.publication_date,
                    work_type = EXCLUDED.work_type,
                    cited_by_count = EXCLUDED.cited_by_count,
                    is_retracted = EXCLUDED.is_retracted,
                    referenced_works = EXCLUDED.referenced_works,
                    authors = EXCLUDED.authors,
                    venue = EXCLUDED.venue,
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
                       is_retracted, referenced_works, authors, venue
                FROM work_cache
                WHERE (doi = $1 OR doi = $2)
                  AND NOT COALESCE(not_found, FALSE)
                  AND authors IS NOT NULL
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