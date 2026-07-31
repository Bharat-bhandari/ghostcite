# GhostCite

Trace whether a paper's citations rest on retracted research — including the
second hop, where almost nothing else looks.

## The finding

**About one paper in six has a hidden second-order dependency on retracted
research. About one in twelve depends on work that had already been retracted
when it was cited.**

Two independent random samples of 300 articles each, published since January
2024 (600 papers total, no selection on citation behaviour):

| | seed 42 | seed 7 | pooled | 95% CI |
|---|---|---|---|---|
| Cites retracted work **directly** | 2 | 6 | 8 (1.3%) | 0.7–2.6% |
| Cites a paper that **itself** cites retracted work | 52 | 59 | **111 (18.5%)** | 15.5–22% |
| Depends on work **already retracted** when cited | 25 | 28 | **53 (8.8%)** | 6.8–11.3% |
| No flagged dependency | 248 | 241 | 489 (81.5%) | — |

The two samples agree to within two percentage points on both headline
numbers. The direct-citation count moved from 2 to 6 between samples, which is
why it is reported as a count rather than a rate — at that magnitude a single
paper swings the percentage.

**Why this matters.** Tools that check a bibliography against a retraction
registry catch the first row: 8 papers in 600. The second row — twenty-five
times larger — is invisible to them, because it requires walking one hop
further out in the citation graph.

Raw per-paper output for both samples is committed under
[`data/findings/`](data/findings/) so the numbers can be checked.

**What a level-2 hit does and does not mean.** It means a paper in the
bibliography cites retracted work somewhere in *its own* bibliography. That is
a weaker dependency than a direct citation, and it does not establish that the
retracted finding propagated into anyone's conclusion. Establishing that would
need full text, which GhostCite does not read.

<!-- TODO: screenshot of a result view, once the frontend exists.
     ![GhostCite](docs/screenshot.png) -->

## How it works

When a paper is retracted, the papers that already cited it are not updated.
They stay published, look normal, and keep being cited themselves. The bad
result propagates outward, and after the first hop nobody is tracking it.

```
Paper A  ──retracted──►  Paper B  ──cites A──►  Paper C  ──cites B
   red                     amber                   grey
known bad             flagged by some          nobody checks
```

Given a DOI, GhostCite pulls the paper's references from OpenAlex, intersects
them with the Retraction Watch registry, then fetches the references *of those
references* and repeats. Two API calls, because the registry lives locally.

Every hit is classified by **severity** (a true retraction versus an expression
of concern) and by **timing** (cited before or after the retraction was
published). Both distinctions matter: citing a paper that was retracted four
years later is not negligence, and reporting it as such would be wrong.

Full details, including the score formula and every exclusion rule, are in
[docs/methodology.md](docs/methodology.md).

## Data

| Source | What it provides | Licence |
|---|---|---|
| [Retraction Watch](https://www.crossref.org/blog/news-crossref-and-retraction-watch/) via Crossref | ~68,000 retraction records | CC0 |
| [OpenAlex](https://openalex.org) | Citation graph, work metadata | CC0 |

Neither is proprietary. Record breakdown by type:

| Nature | Count |
|---|---|
| Retraction | 59,929 |
| Expression of Concern | 1,648 |
| Correction | 662 |
| Reinstatement | 150 (excluded) |

About **4% of the registry is not a retraction.** A tool that ignores the
`RetractionNature` field misreports one record in twenty-five.

Six DOIs carry both a retraction row and a later reinstatement. Because
reinstatement is tracked in its own column rather than inferred from whichever
row survives deduplication, those six are still correctly excluded.

DOI-to-OpenAlex match rate: **62,030 / 62,389 (99.4%)**.

## Run it

```bash
cp .env.example .env        # set PGPASSWORD and USER_EMAIL
make data                   # download the Retraction Watch CSV
docker compose up --build
```

Or locally, against your own Postgres:

```bash
cd api
uv sync
python scripts/ingest.py    # ~10 min, mostly DOI resolution
uvicorn ghostcite.api:app --reload
```

```bash
curl -X POST localhost:8000/api/check \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"10.1016/S0140-6736(20)31180-6"}'
```

## Limitations

- Metadata and abstracts only, never full text. GhostCite cannot tell whether a
  paper **relies on** a retracted finding or merely mentions it — including
  papers citing a retraction in order to criticise it.
- Two hops. Further out, the causal claim is too weak to be worth reporting.
- Coverage is bounded by DOI matching and by Retraction Watch's own curation lag.
- **A clean result is not evidence that a paper is sound.**

## Licence

MIT. The underlying datasets are CC0 and belong to Crossref/Retraction Watch
and OpenAlex respectively.
