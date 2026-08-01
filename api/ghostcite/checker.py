import datetime
import time
from typing import List, Dict, Any, Literal
from pydantic import BaseModel
from ghostcite.db import normalize_id, normalize_doi, RetractionStore
from ghostcite.openalex import (
    OpenAlexClient,
    clean_title,
    extract_authors,
    extract_venue,
    is_retraction_notice,
)

class Hit(BaseModel):
    openalex_id: str
    # Bare lowercase DOI, no resolver prefix. From the registry row, so it is
    # present for almost every hit.
    doi: str | None
    title: str
    # From OpenAlex, not the registry, so both are empty when the work could
    # not be resolved. Never invent a placeholder here.
    authors: List[str] = []
    venue: str | None = None
    year: int | None = None
    retraction_date: datetime.date | None
    # The publication date the retraction date was compared against: the
    # target's at level 1, the intermediary's at level 2. Exposed so the
    # timing verdict can be checked rather than taken on trust.
    citing_date: str | None = None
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
    doi: str | None
    title: str
    authors: List[str] = []
    venue: str | None = None
    year: int | None
    is_itself_retracted: bool
    hits: List[Hit]

class PaperRef(BaseModel):
    openalex_id: str
    doi: str | None
    title: str
    authors: List[str] = []
    venue: str | None = None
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


def work_meta(works: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """Index works by bare ID so hits can borrow author and venue from them.

    A work reaches here either straight from the API or out of work_cache;
    save_works_to_cache() normalises both to the same authors/venue keys.
    """
    return {
        normalize_id(w["id"]): w
        for w in works
        if w.get("id") and not w.get("not_found")
    }


def authors_of(work: Dict[str, Any]) -> List[str]:
    # Cached rows carry "authors" already; a raw API work carries authorships.
    if work.get("authors") is not None:
        return list(work["authors"])
    return extract_authors(work)


def venue_of(work: Dict[str, Any]) -> str | None:
    if "venue" in work:
        return work.get("venue")
    return extract_venue(work)


def build_hit(
    ref_id: str,
    citing_date: str | None,
    store: RetractionStore,
    meta: Dict[str, Dict[str, Any]] | None = None,
) -> Hit:
    d = store.retracted_details[ref_id]
    # The registry has no authors or venue. Where the work was resolved on
    # OpenAlex they come from there; otherwise they stay empty.
    w = (meta or {}).get(ref_id) or {}
    return Hit(
        openalex_id=ref_id,
        doi=d.get("doi"),
        title=clean_title(d["title"]) or "Untitled",
        authors=authors_of(w),
        venue=venue_of(w),
        year=w.get("publication_year"),
        retraction_date=d.get("retraction_date"),
        citing_date=citing_date,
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

    # The references are fetched before level 1 is assembled, because a hit
    # takes its author list and venue from the resolved work rather than from
    # the registry, which carries neither.
    l1_works = await oa_client.fetch_batch(l1_ids)
    l1_meta = work_meta(l1_works)

    # Level 1 Checks
    level1_hits: List[Hit] = [
        build_hit(ref_id, target_pub_date, store, l1_meta)
        for ref_id in l1_ids
        if ref_id in store.flagged_set
    ]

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

    # Walk the second hop once to find which flagged works are actually
    # reached, so only those get resolved for author and venue. That is a
    # handful of IDs, not the whole second-hop reference set.
    second_hop: List[tuple[Dict[str, Any], List[str]]] = []
    flagged_l2_ids: set[str] = set()

    for w in clean_l1_works:
        w_date = w.get("publication_date")
        hit_ids: List[str] = []
        for r_id in [normalize_id(r) for r in w.get("referenced_works", [])]:
            # A paper cannot be contaminated by itself. This shows up when a
            # published version of a cited preprint cites the target back.
            if r_id == target_id:
                self_citations_excluded += 1
                continue
            if r_id in store.flagged_set:
                hit_ids.append(r_id)
                flagged_l2_ids.add(r_id)
        if hit_ids:
            second_hop.append((w, hit_ids))

    l2_meta = dict(l1_meta)
    unresolved = [i for i in flagged_l2_ids if i not in l2_meta]
    if unresolved:
        l2_meta.update(work_meta(await oa_client.fetch_batch(unresolved)))

    level2: List[Intermediary] = []
    for w, hit_ids in second_hop:
        w_id = normalize_id(w["id"])
        w_date = w.get("publication_date")
        level2.append(Intermediary(
            openalex_id=w_id,
            doi=normalize_doi(w.get("doi")),
            title=clean_title(w.get("title")) or "Untitled",
            authors=authors_of(w),
            venue=venue_of(w),
            year=w.get("publication_year"),
            is_itself_retracted=w_id in store.retracted_set,
            hits=[build_hit(r_id, w_date, store, l2_meta) for r_id in hit_ids],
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
            doi=normalize_doi(target.get("doi")),
            title=clean_title(target.get("title")) or "Unknown Title",
            authors=authors_of(target),
            venue=venue_of(target),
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