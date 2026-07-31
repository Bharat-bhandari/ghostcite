# Methodology

How GhostCite decides what counts as contamination, and what it deliberately
does not claim.

## Data sources

**Retraction Watch**, published openly by Crossref (CC0). Roughly 68,000 rows,
keyed by the DOI of the original paper.

**OpenAlex** supplies the citation graph. The `referenced_works` field on a
work gives its outbound citations; this is the only edge type GhostCite walks.

Neither source is proprietary. GhostCite is a way of reading them together.

## Four record types, not one

Retraction Watch rows carry a `RetractionNature` field. Treating every row as a
retraction is wrong, and the error is not small:

| Nature                | Count  | Treatment |
|-----------------------|--------|-----------|
| Retraction            | 59,929 | Severity `retraction` |
| Expression of Concern | 1,648  | Severity `concern` |
| Correction            | 662    | Severity `concern` |
| Reinstatement         | 150    | Excluded entirely |

About 4% of records are not retractions. A tool that ignores this field reports
expressions of concern as retractions — a materially different claim, and one
that is often wrong by years.

Worked example: the Gautret hydroxychloroquine/azithromycin study drew a
statement of concern from ISAC in April 2020. Reading only the date, a naive
tool reports it as retracted in April 2020. It was actually retracted in
December 2024 — four and a half years later. Every paper that cited it in
between did so in good faith.

**Reinstatements** are excluded outright. A reinstated paper had its retraction
reversed; citing it is not contamination. Because a single DOI can carry both a
retraction row and a later reinstatement row, reinstatement is tracked in a
separate column rather than inferred from whichever row survives the upsert.

## Two levels

- **Level 1** — the paper directly cites flagged work.
- **Level 2** — a paper it cites itself cites flagged work.

Level 2 is the point of the tool. Level 1 checking exists in several places;
almost nothing traces the second hop, which is where fraud quietly persists.

The walk stops at two hops. Beyond that the candidate set grows exponentially
while the causal claim gets weaker, and "this paper is four steps removed from
a retracted study" is not a finding worth reporting.

## Timing matters more than the hit

Citing retracted work is not automatically wrong. What matters is whether the
retraction had happened yet. Each hit is classified by comparing the citing
paper's publication date to the retraction date:

| Status                | Meaning |
|-----------------------|---------|
| `predates_retraction` | Cited before the retraction existed. Not negligence — but the claim may still rest on withdrawn evidence. |
| `unclear_timing`      | Published within 90 days after the retraction. Publication lag means the authors may not have been able to know. |
| `post_retraction`     | Published more than 90 days after. The retraction was on the record. |
| `unclear`             | One of the two dates is missing. |

The 90-day buffer is a judgement call, not a standard. It approximates the gap
between acceptance and appearance in print.

Only `post_retraction` hits at severity `retraction` are counted as
unambiguous. That count is normally small, and reporting it separately is the
point: a large `predates_retraction` count is a fact about the literature, not
an accusation about the authors.

## Exclusions

Three classes of false positive are removed before reporting:

**Retraction notices.** The notice announcing a retraction cites the retracted
paper by design. Detected by OpenAlex work type and by title prefix.

**Duplicate versions.** OpenAlex keeps preprints and published versions as
separate works. These are merged on normalised title, keeping the *earlier*
version — the one the citing paper could actually have cited. Keeping the
more-cited version instead pulls in the later record, which sometimes cites the
target paper back and fabricates a citation cycle.

**Self-citation.** A paper cannot be contaminated by itself.

Each exclusion count is reported in the response rather than hidden.

## The contamination score

A transparent heuristic, not a measurement. Each hit is weighted:

- direct (level 1): 12 · indirect (level 2): 4
- severity `concern`: × 0.35
- status `post_retraction`: × 3.0 · `unclear_timing`: × 1.3

The total is divided by the number of references, floored at 10 so a short
bibliography with one hit is not flattered by a tiny denominator, then scaled
and capped at 100.

Normalising by bibliography size is deliberate: one hit in a 12-reference
editorial is a stronger signal than one hit in a 200-reference review.

The formula is published here so it can be argued with. It should be read as a
sorting aid, not a verdict.

## What this does not do

- It reads metadata and abstracts, never full text. It cannot tell whether a
  paper *relies on* a retracted finding or merely mentions it — including
  papers citing a retraction to criticise it.
- Coverage is bounded by DOI-to-OpenAlex matching, which does not resolve for
  every record. The current match rate is reported by `scripts/ingest.py`.
- Retraction Watch is curated by humans and lags real retractions.
- Absence of a finding is not evidence of soundness.
