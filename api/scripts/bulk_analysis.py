"""Run GhostCite across every paper citing an anchor work, and aggregate.

The anchor is a retracted paper. The cohort is everything that cited it after
its retraction was published, which makes each hit unambiguous rather than a
matter of publication lag.

Usage, from api/:
    python scripts/bulk_analysis.py --anchor 10.1016/S0140-6736(20)31180-6
    python scripts/bulk_analysis.py --anchor W3027680906 --limit 100 --out surgisphere.json

Writes the full per-paper output plus an aggregate to data/findings/, and
refreshes data/findings/summary.json, which /api/stats serves.
"""

import argparse
import asyncio
import json
import sys
from datetime import date, timedelta
from pathlib import Path
from statistics import median

import asyncpg
import httpx

ROOT = Path(__file__).resolve().parents[2]
API_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_DIR))

from ghostcite.checker import run_check                  # noqa: E402
from ghostcite.config import DATABASE_URL, USER_EMAIL    # noqa: E402
from ghostcite.db import RetractionStore, normalize_id   # noqa: E402
from ghostcite.openalex import OpenAlexClient            # noqa: E402

FINDINGS_DIR = ROOT / "data" / "findings"

# Matches classify_timing(): inside 90 days, publication lag means the authors
# may not have been able to know. Sampling from beyond it keeps the cohort
# unambiguous.
LAG_DAYS = 90

SELECT_FIELDS = "id,doi,title,publication_year,publication_date,cited_by_count"


async def fetch_random_sample(
    oa: OpenAlexClient, sample_filter: str, limit: int, seed: int
) -> list[dict]:
    """Draw an unbiased random sample of works matching a filter.

    The anchor cohort answers "what do papers citing a retracted study look
    like", which is circular for the headline: they were selected for citing
    retracted work. This answers the question that generalises -- take papers
    that were not selected for anything, and see how many depend on retracted
    research anyway.

    OpenAlex's sample parameter is incompatible with cursor paging, so this
    walks pages instead. Requests go through the client so they are paced and
    retried like every other call.
    """
    works: list[dict] = []
    page = 1

    while len(works) < limit:
        payload = await oa.get_json({
            "filter": sample_filter,
            "select": SELECT_FIELDS,
            "sample": limit,
            "seed": seed,
            "per-page": min(200, limit - len(works)),
            "page": page,
        })
        batch = payload.get("results", [])
        if not batch:
            break
        works.extend(batch)
        page += 1
        print(f"  sampled {len(works)} works...")

    return works[:limit]


async def fetch_citing_works(
    oa: OpenAlexClient, anchor_id: str, from_date: str, limit: int
) -> list[dict]:
    """Page through works citing the anchor and published on/after from_date."""
    works: list[dict] = []
    cursor = "*"

    while len(works) < limit and cursor:
        payload = await oa.get_json({
            "filter": f"cites:{anchor_id},from_publication_date:{from_date}",
            "select": SELECT_FIELDS,
            "per-page": min(200, limit - len(works)),
            "cursor": cursor,
        })

        batch = payload.get("results", [])
        if not batch:
            break
        works.extend(batch)
        cursor = payload.get("meta", {}).get("next_cursor")
        print(f"  fetched {len(works)} citing works...")

    return works[:limit]


async def analyse_one(sem, oa, store, work: dict) -> dict | None:
    work_id = normalize_id(work["id"])
    async with sem:
        try:
            report = await run_check(work_id, oa, store)
        except Exception as e:
            # Only the exception type and status: the full httpx message
            # includes the request URL, which carries the API key.
            reason = type(e).__name__
            status = getattr(getattr(e, "response", None), "status_code", None)
            print(f"  skipped {work_id}: {reason}{f' {status}' if status else ''}")
            return None

    s = report.summary
    return {
        "openalex_id": work_id,
        "doi": work.get("doi"),
        "title": report.paper.title,
        "year": report.paper.publication_year,
        "cited_by_count": work.get("cited_by_count"),
        "total_references": s.total_references,
        "level1_retractions": s.level1_retractions,
        "level1_concerns": s.level1_concerns,
        "level2_intermediaries": s.level2_count,
        "level2_retraction_hits": s.level2_retraction_hits,
        "post_retraction_count": s.post_retraction_count,
        "status_breakdown": s.status_breakdown,
        "contamination_score": s.contamination_score,
    }


def aggregate(rows: list[dict], selected_for_citing: bool) -> dict:
    n = len(rows)
    if not n:
        return {}

    any_l1 = [r for r in rows if r["level1_retractions"] > 0]
    any_l2 = [r for r in rows if r["level2_retraction_hits"] > 0]
    any_post = [r for r in rows if r["post_retraction_count"] > 0]
    clean = [
        r for r in rows
        if not r["level1_retractions"] and not r["level2_retraction_hits"]
    ]
    scores = sorted(r["contamination_score"] for r in rows)

    def pct(subset):
        return round(len(subset) / n * 100, 1)

    agg = {
        "papers_analysed": n,
        # In anchor mode these two are true by construction -- the cohort was
        # selected for citing a retracted paper after its retraction. Flagged
        # so they are never quoted as findings.
        "selection_biased": selected_for_citing,
        "cite_retracted_directly": {"count": len(any_l1), "pct": pct(any_l1)},
        "cite_retracted_indirectly": {"count": len(any_l2), "pct": pct(any_l2)},
        # Counts hits at either level, so a paper qualifies if anything it
        # depends on -- directly or one hop out -- was already retracted when
        # the citing paper appeared.
        "cite_after_retraction": {"count": len(any_post), "pct": pct(any_post)},
        "clean": {"count": len(clean), "pct": pct(clean)},
        "score_median": median(scores),
        "score_max": scores[-1],
        "median_references": median(r["total_references"] for r in rows),
        "worst_offenders": [
            {
                "title": r["title"],
                "year": r["year"],
                "score": r["contamination_score"],
                "post_retraction_count": r["post_retraction_count"],
            }
            for r in sorted(
                rows,
                key=lambda r: (r["post_retraction_count"], r["contamination_score"]),
                reverse=True,
            )[:10]
        ],
    }
    return agg


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--anchor", help="DOI or OpenAlex ID of a retracted paper (cohort mode)")
    ap.add_argument(
        "--random-sample",
        action="store_true",
        help="Unbiased mode: sample papers not selected for citing anything",
    )
    ap.add_argument(
        "--sample-filter",
        default="from_publication_date:2024-01-01,type:article,has_doi:true",
        help="OpenAlex filter for --random-sample. Narrow it to a field for a "
             "field-level claim, e.g. adding primary_topic.field.id:fields/27",
    )
    ap.add_argument("--seed", type=int, default=42, help="Sample seed, for reproducibility")
    ap.add_argument("--from-date", help="YYYY-MM-DD; defaults to retraction date + 90 days")
    ap.add_argument("--limit", type=int, default=300)
    ap.add_argument("--concurrency", type=int, default=4)
    ap.add_argument("--out", help="filename inside data/findings/")
    args = ap.parse_args()

    if not args.anchor and not args.random_sample:
        raise SystemExit("Pass either --anchor or --random-sample.")

    FINDINGS_DIR.mkdir(parents=True, exist_ok=True)

    pool = await asyncpg.create_pool(DATABASE_URL, min_size=2, max_size=10)
    http = httpx.AsyncClient(
        headers={"User-Agent": f"GhostCite/1.0 (mailto:{USER_EMAIL})"},
        timeout=30.0,
    )
    store = RetractionStore()
    await store.load(pool)
    oa = OpenAlexClient(http, pool, USER_EMAIL)

    try:
        if args.random_sample:
            print(f"\nRandom sample of {args.limit} works")
            print(f"Filter: {args.sample_filter}  |  seed: {args.seed}\n")
            candidates = await fetch_random_sample(
                oa, args.sample_filter, args.limit, args.seed
            )
            cohort_meta = {
                "mode": "random_sample",
                "filter": args.sample_filter,
                "seed": args.seed,
                "requested_limit": args.limit,
            }
            anchor_meta = None
            label = f"random sample, {args.sample_filter}"
        else:
            anchor_work = await oa.resolve_work(args.anchor)
            if not anchor_work:
                raise SystemExit(f"Anchor '{args.anchor}' not found on OpenAlex.")
            anchor_id = normalize_id(anchor_work["id"])
            anchor_detail = store.retracted_details.get(anchor_id)

            if not anchor_detail:
                print(f"WARNING: anchor {anchor_id} is not in the retraction registry.")
            retraction_date = anchor_detail.get("retraction_date") if anchor_detail else None

            if args.from_date:
                from_date = args.from_date
            elif retraction_date:
                from_date = (retraction_date + timedelta(days=LAG_DAYS)).isoformat()
            else:
                raise SystemExit("No retraction date on file; pass --from-date explicitly.")

            print(f"\nAnchor: {anchor_work.get('title')}")
            print(f"Retracted: {retraction_date}  |  cohort from: {from_date}")
            print(f"Fetching up to {args.limit} citing works...\n")

            candidates = await fetch_citing_works(oa, anchor_id, from_date, args.limit)
            cohort_meta = {
                "mode": "anchor_cohort",
                "from_publication_date": from_date,
                "lag_days_excluded": LAG_DAYS,
                "requested_limit": args.limit,
            }
            anchor_meta = {
                "openalex_id": anchor_id,
                "doi": anchor_work.get("doi"),
                "title": anchor_work.get("title"),
                "retraction_date": retraction_date.isoformat() if retraction_date else None,
            }
            label = f"papers citing a retracted study, published from {from_date}"

        print(f"\nAnalysing {len(candidates)} papers (concurrency {args.concurrency})...\n")

        sem = asyncio.Semaphore(args.concurrency)
        results = await asyncio.gather(
            *(analyse_one(sem, oa, store, w) for w in candidates)
        )
        rows = [r for r in results if r]

        agg = aggregate(rows, selected_for_citing=not args.random_sample)
        cohort_meta["analysed"] = len(rows)
        cohort_meta["failed"] = len(candidates) - len(rows)

        payload = {
            "generated": date.today().isoformat(),
            "anchor": anchor_meta,
            "cohort": cohort_meta,
            "aggregate": agg,
            "papers": rows,
        }

        default_name = (
            f"random_sample_seed{args.seed}.json"
            if args.random_sample
            else f"{anchor_meta['openalex_id'].lower()}_cohort.json"
        )
        out_path = FINDINGS_DIR / (args.out or default_name)
        out_path.write_text(json.dumps(payload, indent=2))

        summary_path = FINDINGS_DIR / "summary.json"
        summary_path.write_text(json.dumps(
            {k: v for k, v in payload.items() if k != "papers"}, indent=2
        ))

        print("\n" + "=" * 66)
        print(f"{agg['papers_analysed']} papers -- {label}")
        print("=" * 66)
        if agg["selection_biased"]:
            print("  NOTE: this cohort was selected for citing a retracted paper.")
            print("  The 'directly' and 'after retraction' rows are true by")
            print("  construction and are not findings. Only the indirect row is.\n")
        print(f"  cite retracted work directly                 : "
              f"{agg['cite_retracted_directly']['count']} ({agg['cite_retracted_directly']['pct']}%)")
        print(f"  cite a paper that itself cites retracted work : "
              f"{agg['cite_retracted_indirectly']['count']} ({agg['cite_retracted_indirectly']['pct']}%)")
        print(f"  depend on work cited AFTER its retraction     : "
              f"{agg['cite_after_retraction']['count']} ({agg['cite_after_retraction']['pct']}%)")
        print(f"  no flagged dependency at all                  : "
              f"{agg['clean']['count']} ({agg['clean']['pct']}%)")
        print(f"\n  median score {agg['score_median']} / max {agg['score_max']}")
        print(f"  analysed {agg['papers_analysed']} of {cohort_meta['requested_limit']} "
              f"requested ({cohort_meta['failed']} failed)")
        print(f"\nWrote {out_path.relative_to(ROOT)}")
        print(f"Wrote {summary_path.relative_to(ROOT)}")

    finally:
        await http.aclose()
        await pool.close()


if __name__ == "__main__":
    asyncio.run(main())
