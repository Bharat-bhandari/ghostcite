import datetime
import time
from typing import List, Dict, Any, Literal
from pydantic import BaseModel
from ghostcite.db import normalize_id, RetractionStore
from ghostcite.openalex import OpenAlexClient, clean_title, is_retraction_notice

class Hit(BaseModel):
    openalex_id: str
    title: str
    retraction_date: datetime.date | None
    # Retraction Watch RetractionNature, verbatim ("Retraction",
    # "Expression of Concern", "Correction", ...).
    nature: str | None
    # "retraction" = withdrawn. "concern" = a weaker flag that must not be
    # presented as a retraction.
    severity: Literal["retraction", "concern"]
    reason: str | None
    status: Literal["post_retraction", "predates_retraction", "unclear_timing", "unclear"]

class Intermediary(BaseModel):
    openalex_id: str
    title: str
    year: int | None
    is_itself_retracted: bool
    hits: List[Hit]

class PaperRef(BaseModel):
    openalex_id: str
    title: str
    publication_year: int | None
    is_retracted: bool

class Summary(BaseModel):
    total_references: int
    level1_count: int
    level2_count: int
    # Splits of the counts above, by severity.
    level1_retractions: int
    level1_concerns: int
    level2_retraction_hits: int
    level2_concern_hits: int
    # Cited after the retraction was published -- the only genuinely
    # damning category, and normally the smallest.
    post_retraction_count: int
    status_breakdown: Dict[str, int]
    notices_excluded: int
    duplicates_merged: int
    self_citations_excluded: int
    cache_hits: int
    cache_misses: int
    contamination_score: float
    elapsed_ms: float

class Report(BaseModel):
    paper: PaperRef
    paper_is_retracted: bool
    level1: List[Hit]
    level2: List[Intermediary]
    summary: Summary

def classify_timing(citing_date_str: str | None, retraction_date: datetime.date | None) -> str:
    if not citing_date_str or not retraction_date:
        return "unclear"
    try:
        citing_date = datetime.date.fromisoformat(citing_date_str)
    except ValueError:
        return "unclear"
        
    if citing_date < retraction_date:
        return "predates_retraction"
    # Publication lag: a paper accepted months earlier cannot be expected to
    # know about a retraction issued just before it appeared in print.
    if (citing_date - retraction_date).days < 90:
        return "unclear_timing"
    return "post_retraction"


def contamination_score(
    level1: List[Hit], level2: List["Intermediary"], total_refs: int
) -> float:
    """Transparent heuristic, normalised by bibliography size.

    Weighted so knowingly citing retracted work dominates, direct citations
    outrank indirect ones, and concerns count for less than retractions. A
    long bibliography with one hit should not score the same as a short one.
    Published in the README so the number can be argued with.
    """
    if total_refs <= 0:
        return 0.0

    def weight(hit: Hit, direct: bool) -> float:
        base = 12.0 if direct else 4.0
        if hit.severity == "concern":
            base *= 0.35
        if hit.status == "post_retraction":
            base *= 3.0
        elif hit.status == "unclear_timing":
            base *= 1.3
        return base

    raw = sum(weight(h, True) for h in level1)
    raw += sum(weight(h, False) for i in level2 for h in i.hits)

    # Divide by the bibliography size, floored at 10 so a five-reference
    # editorial with one hit isn't flattered by a tiny denominator.
    density = raw / max(total_refs, 10) * 10.0
    return round(min(100.0, density), 1)


def build_hit(ref_id: str, citing_date: str | None, store: RetractionStore) -> Hit:
    d = store.retracted_details[ref_id]
    return Hit(
        openalex_id=ref_id,
        title=clean_title(d["title"]) or "Untitled",
        retraction_date=d.get("retraction_date"),
        nature=d.get("nature"),
        severity=d.get("severity", "concern"),
        reason=d.get("reason"),
        status=classify_timing(citing_date, d.get("retraction_date")),
    )

async def run_check(
    identifier: str, 
    oa_client: OpenAlexClient, 
    store: RetractionStore
) -> Report:
    start_time = time.time()
    oa_client.reset_stats()
    notices_excluded = 0
    duplicates_merged = 0
    self_citations_excluded = 0

    # Resolve target paper. The ID comes back from the resolved work, not from
    # parsing the input — normalize_id() would shred a DOI into its suffix.
    target = await oa_client.resolve_work(identifier)
    if not target:
        raise LookupError(f"Paper '{identifier}' not found on OpenAlex.")

    target_id = normalize_id(target["id"])
    target_pub_date = target.get("publication_date")
    l1_ids = [normalize_id(r) for r in target.get("referenced_works", [])]

    # Level 1 Checks
    level1_hits: List[Hit] = [
        build_hit(ref_id, target_pub_date, store)
        for ref_id in l1_ids
        if ref_id in store.flagged_set
    ]

    # Level 2 Checks
    l1_works = await oa_client.fetch_batch(l1_ids)
    
    # Filter notices and deduplicate
    clean_l1_works = []
    seen_titles = {}

    for w in l1_works:
        if is_retraction_notice(w):
            notices_excluded += 1
            continue

        # Deduplicate on title. Null titles are common in OpenAlex and all
        # normalize to "", so they are passed through rather than merged.
        title_norm = " ".join((w.get("title") or "").lower().split())
        if not title_norm:
            clean_l1_works.append(w)
            continue

        if title_norm in seen_titles:
            duplicates_merged += 1
            # OpenAlex keeps the preprint and the published version as separate
            # works. Keep the earlier one: that is the version the target could
            # actually have cited. Preferring the more-cited version pulls in
            # the later record, which may cite the target back and fabricate a
            # citation cycle.
            existing = seen_titles[title_norm]
            if (w.get("publication_date") or "9999") < (existing.get("publication_date") or "9999"):
                clean_l1_works.remove(existing)
                clean_l1_works.append(w)
                seen_titles[title_norm] = w
        else:
            seen_titles[title_norm] = w
            clean_l1_works.append(w)

    level2: List[Intermediary] = []

    for w in clean_l1_works:
        w_id = normalize_id(w["id"])
        w_date = w.get("publication_date")
        w_refs = [normalize_id(r) for r in w.get("referenced_works", [])]

        hits: List[Hit] = []
        for r_id in w_refs:
            # A paper cannot be contaminated by itself. This shows up when a
            # published version of a cited preprint cites the target back.
            if r_id == target_id:
                self_citations_excluded += 1
                continue
            if r_id in store.flagged_set:
                hits.append(build_hit(r_id, w_date, store))

        if hits:
            level2.append(Intermediary(
                openalex_id=w_id,
                title=clean_title(w.get("title")) or "Untitled",
                year=w.get("publication_year"),
                is_itself_retracted=w_id in store.retracted_set,
                hits=hits
            ))

    all_hits = level1_hits + [h for i in level2 for h in i.hits]
    post_retraction_cnt = sum(
        1 for h in all_hits if h.status == "post_retraction" and h.severity == "retraction"
    )
    status_breakdown: Dict[str, int] = {}
    for h in all_hits:
        status_breakdown[h.status] = status_breakdown.get(h.status, 0) + 1

    score = contamination_score(level1_hits, level2, len(l1_ids))
    elapsed_ms = round((time.time() - start_time) * 1000, 2)

    return Report(
        paper=PaperRef(
            openalex_id=target_id,
            title=clean_title(target.get("title")) or "Unknown Title",
            publication_year=target.get("publication_year"),
            is_retracted=target.get("is_retracted", False) or target_id in store.retracted_set
        ),
        paper_is_retracted=target.get("is_retracted", False) or target_id in store.retracted_set,
        level1=level1_hits,
        level2=level2,
        summary=Summary(
            total_references=len(l1_ids),
            level1_count=len(level1_hits),
            level2_count=len(level2),
            level1_retractions=sum(1 for h in level1_hits if h.severity == "retraction"),
            level1_concerns=sum(1 for h in level1_hits if h.severity == "concern"),
            level2_retraction_hits=sum(
                1 for i in level2 for h in i.hits if h.severity == "retraction"
            ),
            level2_concern_hits=sum(
                1 for i in level2 for h in i.hits if h.severity == "concern"
            ),
            post_retraction_count=post_retraction_cnt,
            status_breakdown=status_breakdown,
            notices_excluded=notices_excluded,
            duplicates_merged=duplicates_merged,
            self_citations_excluded=self_citations_excluded,
            cache_hits=oa_client.cache_hits,
            cache_misses=oa_client.cache_misses,
            contamination_score=score,
            elapsed_ms=elapsed_ms
        )
    )