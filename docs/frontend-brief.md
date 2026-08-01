# GhostCite frontend — build brief

Build the `web/` Next.js app for GhostCite. The Python API in `api/` is
finished and working; do not change it unless something here is impossible
without a change, in which case say so first.

---

## What GhostCite is

GhostCite traces whether a paper's citations rest on retracted research.

- **Level 1** — the paper directly cites a retracted paper.
- **Level 2** — a paper it cites *itself* cites retracted work.

Level 2 is the point. Several tools do level 1; almost nothing walks the
second hop. Read `README.md` and `docs/methodology.md` before starting —
the severity and timing distinctions there are the core of the product and
the UI must respect them.

---

## Two distinctions the UI must never blur

**Severity.** A `retraction` means the paper was withdrawn. A `concern` is an
expression of concern or a correction — a much weaker signal that can stand
for years without becoming a retraction. These must look different.

**Timing.** Citing a retracted paper is not automatically wrong. What matters
is whether the retraction had happened yet:

| status | meaning | tone |
|---|---|---|
| `post_retraction` | Cited >90 days after retraction. The retraction was on the record. | the serious one |
| `unclear_timing` | Cited within 90 days after. Publication lag; may not have been knowable. | caution |
| `predates_retraction` | Cited before the retraction existed. Not negligence. | neutral / informational |
| `unclear` | A date is missing. | neutral |

A `predates_retraction` hit must not be rendered as an accusation. This is the
single most important design constraint in the project: the tool informs, it
does not accuse. If everything renders red, the tool is lying.

Suggested encoding: severity drives the icon/shape, timing drives the colour.
Only `post_retraction` gets the alarm colour.

---

## API contract

Base URL from `process.env.NEXT_PUBLIC_API_URL` (default
`http://localhost:8000`). CORS is already configured for `localhost:3000`.

### `POST /api/check`

Request: `{ "identifier": string }` — a DOI, a DOI URL, an OpenAlex ID
(`W3027680906`), or an OpenAlex URL.

Response `200`:

```ts
type Severity = "retraction" | "concern";
type Status =
  | "post_retraction"
  | "predates_retraction"
  | "unclear_timing"
  | "unclear";

interface Hit {
  openalex_id: string;
  title: string;
  retraction_date: string | null;   // "YYYY-MM-DD"
  nature: string | null;            // "Retraction", "Expression of Concern", ...
  severity: Severity;
  reason: string | null;            // semicolon-separated list, often long
  status: Status;
}

interface Intermediary {
  openalex_id: string;
  title: string;
  year: number | null;
  is_itself_retracted: boolean;
  hits: Hit[];
}

interface PaperRef {
  openalex_id: string;
  title: string;
  publication_year: number | null;
  is_retracted: boolean;
}

interface Summary {
  total_references: number;
  level1_count: number;             // number of level-1 hits
  level2_count: number;             // number of intermediary papers
  level1_retractions: number;
  level1_concerns: number;
  level2_retraction_hits: number;
  level2_concern_hits: number;
  post_retraction_count: number;    // hits at EITHER level, retraction severity
  status_breakdown: Record<string, number>;
  notices_excluded: number;
  duplicates_merged: number;
  self_citations_excluded: number;
  cache_hits: number;
  cache_misses: number;
  contamination_score: number;      // 0–100, heuristic
  elapsed_ms: number;
}

interface Report {
  paper: PaperRef;
  paper_is_retracted: boolean;
  level1: Hit[];
  level2: Intermediary[];
  summary: Summary;
}
```

Errors: `404 {detail}` paper not found · `502 {detail}` OpenAlex unavailable ·
`500` unexpected. Handle all three with distinct, human messages.

### `GET /api/examples`

`{ examples: { identifier: string; label: string; note: string }[] }`

### `GET /api/stats`

Returns the contents of `data/findings/summary.json`. May `404` if no bulk run
has been done — handle that. Shape:

```ts
interface Stats {
  generated: string;
  anchor: { openalex_id: string; doi: string | null; title: string;
            retraction_date: string | null } | null;
  cohort: { mode: "random_sample" | "anchor_cohort"; analysed: number;
            failed: number; requested_limit: number;
            filter?: string; seed?: number;
            from_publication_date?: string };
  aggregate: {
    papers_analysed: number;
    selection_biased: boolean;
    cite_retracted_directly: { count: number; pct: number };
    cite_retracted_indirectly: { count: number; pct: number };
    cite_after_retraction: { count: number; pct: number };
    clean: { count: number; pct: number };
    score_median: number;
    score_max: number;
    median_references: number;
    worst_offenders: { title: string; year: number | null; score: number;
                       post_retraction_count: number }[];
  };
}
```

If `aggregate.selection_biased` is true, the direct and post-retraction figures
are true by construction and **must** be labelled as such in the UI, not
presented as findings.

---

## Pages

### `/` — the checker

- Header: name, one-line description, nothing else.
- Search input + submit. Accepts DOI or OpenAlex ID. Enter submits.
- Example chips below the input, from `/api/examples`. Clicking one runs it.
  These are pre-cached and return in well under a second.
- Loading state: a cold lookup takes 5–10 seconds. Show real progress feel,
  not a bare spinner — a skeleton of the result layout is better.
- Results:
  - **Summary block.** Score prominent but not the only thing. Counts for
    level 1 and level 2, split by severity. `post_retraction_count` called
    out separately — it is the unambiguous number.
  - If `paper_is_retracted`, a clear banner: this paper is itself retracted.
  - **Level 1 list.** Each hit: title, nature, retraction date, timing label.
    `reason` is long and semicolon-separated — split on `;`, drop empties,
    render as small tags, collapsed behind a toggle by default.
  - **Level 2 tree.** Grouped by intermediary: the intermediary paper, then
    its hits nested underneath. Show `is_itself_retracted` when true.
  - **Clean state.** If both levels are empty, say so plainly — and include
    the caveat that a clean result is not evidence the paper is sound.
  - **Exclusions footer.** `notices_excluded`, `duplicates_merged`,
    `self_citations_excluded`, cache hits/misses, elapsed ms. Small, muted.
    These are a credibility signal; do not hide them entirely.
- Every paper links out to `https://openalex.org/{openalex_id}` and, where a
  DOI exists, to `https://doi.org/{doi}`.

### `/findings` — the research page

Renders `/api/stats` plus the pooled numbers from the README. A table and one
or two simple charts. No chart library unless it genuinely earns its weight —
CSS bars are fine and load instantly.

Must include the methodology caveats: sample size, confidence intervals, and
what a level-2 dependency does and does not mean. Link to
`docs/methodology.md` on GitHub.

---

## Design direction

Read `/mnt/skills/public/frontend-design/SKILL.md` if available.

This is a research tool, not a dashboard. Aim for something that looks like it
belongs next to a journal, not next to a SaaS landing page.

- Restraint over decoration. Generous whitespace, strong typographic
  hierarchy, few colours used with intent.
- One serif or high-quality sans for headings; the body must be comfortable at
  small sizes because it renders long paper titles.
- Colour carries meaning here — reserve it for severity and timing. Nothing
  else should be coloured.
- Dense information, calm presentation. A researcher should be able to scan a
  result in five seconds.
- No gradients, no glassmorphism, no animated hero. No emoji in the UI.
- Fully responsive; the level-2 tree must stay readable on a phone.
- Dark mode only if it costs nothing.

---

## Technical requirements

- Next.js App Router, TypeScript strict, Tailwind.
- `web/lib/types.ts` — mirror the contract above exactly.
- `web/lib/api.ts` — typed fetch wrapper, error classes for 404/502/500,
  reads `NEXT_PUBLIC_API_URL`.
- Client components only where interactivity requires it.
- No state library. `useState` is sufficient.
- No `localStorage`, no auth, no analytics.
- Accessible: real `<button>`/`<form>` elements, labelled input, keyboard
  navigable, sensible focus states, `aria-live` on the results region.
- `web/Dockerfile` — multi-stage, standalone output, accepts
  `NEXT_PUBLIC_API_URL` as a build arg. `docker-compose.yml` at the repo root
  already expects this; make them agree.

## Out of scope

Auth, accounts, saved searches, PDF upload, bibliography paste, export,
dark/light toggle, i18n, tests beyond a typecheck.

---

## Acceptance

1. `npm run build` passes with no type errors.
2. `docker compose up --build` serves the site on `:3000` against the API.
3. Checking `10.1016/S0140-6736(20)31180-6` renders the retracted banner, two
   level-1 hits, ten intermediaries, and a score near 17.6.
4. All four timing statuses render distinguishably, and a `predates_retraction`
   hit does not read as an accusation.
5. A nonsense identifier produces a clear "not found" message, not a stack
   trace or a silent failure.
6. `/findings` renders, and degrades gracefully when `/api/stats` 404s.
7. The page is legible and usable at 375px wide.

Work through it in order: types → api client → layout and search → result
components → findings page → Dockerfile. Show me the design direction on the
result view before building all of it out.
