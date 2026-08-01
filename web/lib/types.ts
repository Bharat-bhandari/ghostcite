/**
 * Mirrors the pydantic models in `api/ghostcite/checker.py` exactly.
 * Nothing here is inferred or widened — if a field is optional below, it is
 * optional in the API.
 */

/** A true retraction, versus a weaker flag that must never be shown as one. */
export type Severity = "retraction" | "concern";

/** Timing of the citation relative to the retraction date. */
export type Status =
  | "post_retraction"
  | "predates_retraction"
  | "unclear_timing"
  | "unclear";

export interface Hit {
  openalex_id: string;
  /** Bare lowercase DOI, no resolver prefix — build links as `doi.org/{doi}`. */
  doi: string | null;
  /** "YYYY-MM-DD" — pydantic serialises `datetime.date` in ISO form. */
  retraction_date: string | null;
  title: string;
  /**
   * From OpenAlex, not the retraction registry, so both are empty whenever
   * the work could not be resolved. Render nothing rather than a placeholder.
   */
  authors: string[];
  venue: string | null;
  year: number | null;
  /**
   * The publication date the retraction date was compared against — the
   * target's at level 1, the intermediary's at level 2. Lets the UI state
   * the real gap instead of asserting a verdict.
   */
  citing_date: string | null;
  /** Retraction Watch `RetractionNature`, verbatim. */
  nature: string | null;
  severity: Severity;
  /** Semicolon-separated and often very long. */
  reason: string | null;
  status: Status;
}

export interface Intermediary {
  openalex_id: string;
  doi: string | null;
  title: string;
  authors: string[];
  venue: string | null;
  year: number | null;
  is_itself_retracted: boolean;
  hits: Hit[];
}

export interface PaperRef {
  openalex_id: string;
  doi: string | null;
  title: string;
  authors: string[];
  venue: string | null;
  publication_year: number | null;
  is_retracted: boolean;
}

export interface Summary {
  total_references: number;
  /** Number of level-1 hits. */
  level1_count: number;
  /** Number of intermediary papers, not of level-2 hits. */
  level2_count: number;
  level1_retractions: number;
  level1_concerns: number;
  level2_retraction_hits: number;
  level2_concern_hits: number;
  /** Hits at either level, severity `retraction`, status `post_retraction`. */
  post_retraction_count: number;
  status_breakdown: Record<string, number>;
  notices_excluded: number;
  duplicates_merged: number;
  self_citations_excluded: number;
  cache_hits: number;
  cache_misses: number;
  /** 0–100, heuristic. A float. */
  contamination_score: number;
  elapsed_ms: number;
}

export interface Report {
  paper: PaperRef;
  paper_is_retracted: boolean;
  level1: Hit[];
  level2: Intermediary[];
  summary: Summary;
}

/* -- GET /api/examples ---------------------------------------------------- */

export interface Example {
  identifier: string;
  label: string;
  note: string;
}

export interface ExamplesResponse {
  examples: Example[];
}

/* -- GET /api/stats ------------------------------------------------------- */

export interface StatsAnchor {
  openalex_id: string;
  doi: string | null;
  title: string;
  retraction_date: string | null;
}

export interface StatsCohort {
  mode: "random_sample" | "anchor_cohort";
  analysed: number;
  failed: number;
  requested_limit: number;
  filter?: string;
  /** A single bulk_analysis.py run. */
  seed?: number;
  /** Set instead of `seed` when scripts/pool_findings.py combined runs. */
  seeds?: number[];
  /** The per-run files a pooled summary was built from. */
  sources?: string[];
  from_publication_date?: string;
}

export interface StatsCount {
  count: number;
  pct: number;
}

export interface WorstOffender {
  title: string;
  year: number | null;
  score: number;
  post_retraction_count: number;
}

export interface StatsAggregate {
  papers_analysed: number;
  /**
   * When true the direct and post-retraction figures are true by
   * construction and must be labelled as such, not presented as findings.
   */
  selection_biased: boolean;
  cite_retracted_directly: StatsCount;
  cite_retracted_indirectly: StatsCount;
  cite_after_retraction: StatsCount;
  clean: StatsCount;
  score_median: number;
  score_max: number;
  median_references: number;
  worst_offenders: WorstOffender[];
}

export interface Stats {
  generated: string;
  /** Date of the Retraction Watch CSV this database was ingested from. */
  registry_snapshot?: string | null;
  anchor: StatsAnchor | null;
  cohort: StatsCohort;
  aggregate: StatsAggregate;
}
