import asyncpg
from datetime import date
from typing import Dict, Set, Any

def normalize_id(oa_id: str) -> str:
    if not oa_id:
        return ""
    return oa_id.rsplit("/", 1)[-1].strip()


def normalize_doi(doi_str: str | None) -> str | None:
    """Reduce a DOI to its bare lowercase form, without the resolver prefix.

    OpenAlex returns "https://doi.org/10.x/y" while Retraction Watch stores
    "10.x/y". Responses carry the bare form so a client can build its own
    link without having to guess which shape it was given.
    """
    if not doi_str or not doi_str.strip():
        return None
    return (
        doi_str.replace("https://doi.org/", "")
        .replace("http://doi.org/", "")
        .strip()
        .lower()
    )


def severity_for(nature: str | None) -> str:
    """Map a Retraction Watch RetractionNature to a severity tier.

    Only "Retraction" means the paper was withdrawn. "Expression of Concern",
    "Correction" and "Reinstatement" are weaker signals and must not be
    reported as retractions -- an EoC can stand for years without one.
    """
    return "retraction" if (nature or "").strip().lower() == "retraction" else "concern"


class RetractionStore:
    def __init__(self):
        # Every flagged work, whatever the nature. Membership tests run against
        # this; severity_for() then decides how loudly to report the hit.
        self.flagged_set: Set[str] = set()
        # True retractions only -- the subset the score treats as serious.
        self.retracted_set: Set[str] = set()
        self.retracted_details: Dict[str, Dict[str, Any]] = {}

    async def load(self, pool: asyncpg.Pool):
        async with pool.acquire() as conn:
            # Reinstated papers are excluded outright: the retraction was
            # reversed, so citing them is not contamination.
            rows = await conn.fetch("""
                SELECT openalex_id, doi, title, retraction_date, nature, reason
                FROM retracted
                WHERE openalex_id IS NOT NULL
                  AND NOT COALESCE(reinstated, FALSE);
            """)
            reinstated = await conn.fetchval(
                "SELECT COUNT(*) FROM retracted "
                "WHERE openalex_id IS NOT NULL AND COALESCE(reinstated, FALSE);"
            )
            for r in rows:
                bare_id = normalize_id(r["openalex_id"])
                severity = severity_for(r["nature"])
                self.flagged_set.add(bare_id)
                if severity == "retraction":
                    self.retracted_set.add(bare_id)
                self.retracted_details[bare_id] = {
                    "openalex_id": bare_id,
                    "doi": normalize_doi(r["doi"]),
                    "title": r["title"],
                    "retraction_date": r["retraction_date"],
                    "nature": r["nature"],
                    "severity": severity,
                    "reason": r["reason"]
                }
        concerns = len(self.flagged_set) - len(self.retracted_set)
        print(
            f"✅ [GhostCite Store] Loaded {len(self.flagged_set)} flagged works "
            f"({len(self.retracted_set)} retractions, {concerns} concerns/corrections); "
            f"{reinstated} reinstated works excluded."
        )