"""Load Retraction Watch into Postgres and map DOIs to OpenAlex work IDs.

Idempotent: safe to re-run. Usage, from api/:
    python scripts/ingest.py
"""

import asyncio
import csv
import os
import sys
from datetime import date, datetime
from pathlib import Path

import asyncpg
import httpx

ROOT = Path(__file__).resolve().parents[2]   # repo root
API_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_DIR))             # so `ghostcite` imports work

from ghostcite.config import (  # noqa: E402
    DATABASE_URL,
    USER_EMAIL,
    OPENALEX_API_KEY,
    redact_secrets,
)
from ghostcite.db import normalize_doi  # noqa: E402

# schema.sql lives under api/, the CSV under the repo-level data/ dir.
SCHEMA_PATH = API_DIR / "sql" / "schema.sql"
CSV_PATH = Path(os.getenv("RETRACTION_CSV", ROOT / "data" / "retraction_watch.csv"))


def parse_date(date_str: str) -> date | None:
    if not date_str:
        return None
    try:
        return datetime.strptime(date_str.split()[0], "%m/%d/%Y").date()
    except ValueError:
        return None


def parse_year(date_str: str) -> int | None:
    parsed = parse_date(date_str)
    return parsed.year if parsed else None


# The API returns bare DOIs too, so the normalisation lives in one place.
clean_doi = normalize_doi


async def setup_db(conn):
    if not SCHEMA_PATH.exists():
        raise SystemExit(f"Schema not found at {SCHEMA_PATH}")
    await conn.execute(SCHEMA_PATH.read_text())
    print(f"Schema applied from {SCHEMA_PATH.relative_to(ROOT)}")


async def load_csv_to_postgres(conn):
    if not CSV_PATH.exists():
        raise SystemExit(
            f"CSV not found at {CSV_PATH}. Run `make data` to download it."
        )

    print(f"Reading {CSV_PATH.name}...")
    records = []
    reinstated_dois = set()

    with open(CSV_PATH, mode="r", encoding="utf-8-sig", errors="replace") as f:
        for row in csv.DictReader(f):
            doi = clean_doi(row.get("OriginalPaperDOI"))
            if not doi:
                continue

            nature = (row.get("RetractionNature") or "").strip()
            records.append((
                doi,
                row.get("Title", "").strip(),
                parse_year(row.get("RetractionDate")),
                parse_date(row.get("RetractionDate")),
                nature,
                row.get("Reason", "").strip(),
            ))

            if nature.lower() == "reinstatement":
                reinstated_dois.add(doi)

    # One DOI can appear on several rows (an expression of concern that later
    # became a retraction). doi is UNIQUE and the upsert is last-write-wins, so
    # sort true retractions to the end and let them win the conflict.
    records.sort(key=lambda r: r[4].strip().lower() == "retraction")

    print(f"Parsed {len(records)} rows with DOIs. Inserting...")
    await conn.executemany(
        """
        INSERT INTO retracted (doi, title, retraction_year, retraction_date, nature, reason)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (doi) DO UPDATE SET
            title = EXCLUDED.title,
            retraction_year = EXCLUDED.retraction_year,
            retraction_date = EXCLUDED.retraction_date,
            nature = EXCLUDED.nature,
            reason = EXCLUDED.reason;
        """,
        records,
    )

    # Recorded separately: the surviving row for a reinstated paper is usually
    # the original Retraction, so the reversal would otherwise be invisible.
    await conn.execute("UPDATE retracted SET reinstated = FALSE;")
    if reinstated_dois:
        await conn.execute(
            "UPDATE retracted SET reinstated = TRUE WHERE doi = ANY($1::text[]);",
            list(reinstated_dois),
        )
    print(f"Marked {len(reinstated_dois)} reinstated papers (excluded from flagging).")

    breakdown = await conn.fetch(
        "SELECT COALESCE(NULLIF(nature, ''), '(blank)') AS nature, COUNT(*) AS n "
        "FROM retracted GROUP BY 1 ORDER BY n DESC;"
    )
    print("\nRecords by RetractionNature:")
    for row in breakdown:
        print(f"  {row['nature']:<30} {row['n']}")


async def resolve_openalex_ids(conn):
    print("\nResolving DOIs to OpenAlex IDs...")
    rows = await conn.fetch(
        "SELECT doi FROM retracted WHERE openalex_id IS NULL AND doi IS NOT NULL;"
    )
    unresolved = [r["doi"] for r in rows]
    total = len(unresolved)
    print(f"{total} DOIs need mapping.")

    headers = {"User-Agent": f"GhostCite/1.0 (mailto:{USER_EMAIL})"}
    batch = 50

    async with httpx.AsyncClient(headers=headers, timeout=20.0) as client:
        for i in range(0, total, batch):
            chunk = unresolved[i:i + batch]
            url = (
                "https://api.openalex.org/works"
                f"?filter=doi:{'|'.join(chunk)}&per-page=50&select=id,doi"
                f"&mailto={USER_EMAIL}"
            )
            if OPENALEX_API_KEY:
                url += f"&api_key={OPENALEX_API_KEY}"
            try:
                resp = await client.get(url)
                if resp.status_code == 200:
                    updates = []
                    for w in resp.json().get("results", []):
                        w_doi = clean_doi(w.get("doi"))
                        if w_doi:
                            updates.append((w["id"].rsplit("/", 1)[-1], w_doi))
                    if updates:
                        await conn.executemany(
                            "UPDATE retracted SET openalex_id = $1 WHERE doi = $2",
                            updates,
                        )
            except Exception as e:
                # The URL above carries api_key, and httpx quotes it back.
                print(f"  batch {i} failed: {redact_secrets(str(e))}")

            if (i + batch) % 500 == 0 or (i + batch) >= total:
                print(f"  {min(i + batch, total)}/{total}")

    resolved_now = await conn.fetchval(
        "SELECT COUNT(*) FROM retracted "
        "WHERE openalex_id IS NOT NULL AND doi = ANY($1::text[]);",
        unresolved,
    )
    resolved_total = await conn.fetchval(
        "SELECT COUNT(*) FROM retracted WHERE openalex_id IS NOT NULL;"
    )
    all_dois = await conn.fetchval(
        "SELECT COUNT(*) FROM retracted WHERE doi IS NOT NULL;"
    )
    pct = (resolved_total / all_dois * 100) if all_dois else 0
    print(f"\nResolved {resolved_now}/{total} this run.")
    print(f"Total: {resolved_total}/{all_dois} DOIs mapped ({pct:.1f}%).")


async def main():
    conn = await asyncpg.connect(DATABASE_URL)
    try:
        await setup_db(conn)
        await load_csv_to_postgres(conn)
        await resolve_openalex_ids(conn)
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
    