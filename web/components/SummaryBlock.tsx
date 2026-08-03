import { TimingMark } from "./TimingMark";
import { postRetractionGloss } from "@/lib/status";
import type { Summary } from "@/lib/types";

function SeverityRow({
  filled,
  label,
  total,
}: {
  filled: boolean;
  label: string;
  total: number;
}) {
  return (
    <div className="flex items-center gap-2.5 border-b border-rule-light pb-2">
      <span
        aria-hidden="true"
        className="h-[11px] w-[11px] flex-none box-border"
        style={
          filled
            ? { background: "var(--mark)" }
            : { border: "2px solid var(--mark)" }
        }
      />
      <span className="text-[13px]">{label}</span>
      <span className="ml-auto font-mono text-[15px] tabular-nums">{total}</span>
    </div>
  );
}

export function SummaryBlock({
  summary,
  distinctLevel2Papers,
}: {
  summary: Summary;
  /**
   * Distinct flagged papers behind the level-2 hits, vs. the hit count
   * itself — the same retracted paper often gets reached via more than one
   * intermediary. Omitted (or equal to the hit count) when there's no
   * distinction worth drawing.
   */
  distinctLevel2Papers?: number;
}) {
  const retractions = summary.level1_retractions + summary.level2_retraction_hits;
  const concerns = summary.level1_concerns + summary.level2_concern_hits;
  const totalHits = retractions + concerns;
  const post = summary.post_retraction_count;
  const level2Hits = summary.level2_retraction_hits + summary.level2_concern_hits;
  const showDistinct =
    distinctLevel2Papers != null && distinctLevel2Papers < level2Hits;

  return (
    // The 200px/300px fixed columns need ~1024px before the middle 1fr has
    // enough room for its own `sm:grid-cols-2` — at `md` (768px) that middle
    // column is only ~180-250px, too narrow, and its inner grid (keyed to
    // the viewport, not this column's actual width) overlaps badly. `lg`
    // stacks single-column until there's room for both breakpoints at once.
    <div className="grid gap-7 border-t border-ink py-6 lg:grid-cols-[200px_1fr_300px] lg:gap-9">
      <div>
        <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-faint">
          Heuristic score
        </div>
        <div className="mt-1.5 flex items-baseline gap-1">
          <span className="font-mono text-[44px] leading-none tracking-[-0.03em] tabular-nums">
            {summary.contamination_score}
          </span>
          <span className="font-mono text-[14px] text-faint">/100</span>
        </div>
        <p className="mt-2 max-w-[180px] text-[12px] leading-[1.5] text-muted text-pretty">
          Weighted by severity and timing. Not a judgement of the paper.
        </p>
      </div>

      <div className="flex flex-col gap-3.5">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-faint">
          Hits by severity
        </div>
        <div className="grid max-w-[420px] grid-cols-1 gap-x-7 gap-y-2.5 sm:grid-cols-2">
          <SeverityRow filled label="Retractions" total={retractions} />
          <SeverityRow
            filled={false}
            label="Concerns & corrections"
            total={concerns}
          />
          <div className="flex items-center gap-2.5 text-[12.5px] text-muted">
            <span className="font-mono">Level 1 — you cite it</span>
            <span className="ml-auto font-mono text-[13px] tabular-nums text-ink">
              {summary.level1_count}
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-[12.5px] text-muted">
            <span className="font-mono">
              Level 2 — via {summary.level2_count}{" "}
              {summary.level2_count === 1 ? "paper" : "papers"}
              {showDistinct ? (
                <span className="text-faint"> ({distinctLevel2Papers} distinct)</span>
              ) : null}
            </span>
            <span className="ml-auto font-mono text-[13px] tabular-nums text-ink">
              {level2Hits}
            </span>
          </div>
        </div>
      </div>

      {/*
        The callout only earns the alarm rule when there is something to
        alarm about. At zero — the common case — it stays neutral.
      */}
      <div
        className="pl-4"
        style={{
          borderLeft: `3px solid ${post > 0 ? "var(--alarm)" : "var(--field)"}`,
        }}
      >
        <div
          className="font-mono text-[10.5px] uppercase tracking-[0.06em]"
          style={{ color: post > 0 ? "var(--alarm)" : "var(--muted)" }}
        >
          Cited after retraction
        </div>
        <div className="mt-2 font-mono text-[32px] leading-none tabular-nums">
          {post}
        </div>
        <p className="mt-2 text-[12px] leading-[1.5] text-ink-3 text-pretty">
          {postRetractionGloss(post, totalHits)}
        </p>
      </div>
    </div>
  );
}

/** Reading the marks — the legend strip under the summary. */
export function LegendStrip() {
  return (
    <div className="flex flex-wrap items-center gap-x-7 gap-y-2 border-b border-rule pt-3.5 pb-4 text-[11.5px] text-muted">
      <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-faint">
        Reading the marks
      </span>
      <span className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="h-[10px] w-[10px]"
          style={{ background: "var(--mark)" }}
        />
        filled = retraction
      </span>
      <span className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="h-[10px] w-[10px] box-border"
          style={{ border: "2px solid var(--mark)" }}
        />
        hollow = concern / correction
      </span>
      <span className="flex items-center gap-2">
        <TimingMark status="predates_retraction" severity="retraction" />
        <span className="max-w-[52ch]">
          position of the mark = when the citation was made, relative to the
          retraction date (the vertical tick)
        </span>
      </span>
    </div>
  );
}
