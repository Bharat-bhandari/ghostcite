import { POOLED } from "@/lib/findings";
import type { Example } from "@/lib/types";

/** One paper in the chain: a small square (filled = retracted, hollow =
 * merely reached the state below it) plus a caption. */
function ChainNode({
  letter,
  caption,
  tone,
}: {
  letter: string;
  caption: string;
  tone: "alarm" | "mid" | "faint";
}) {
  const markStyle =
    tone === "alarm"
      ? { background: "var(--alarm)" }
      : tone === "mid"
        ? { border: "2px solid var(--ink-3)" }
        : { border: "1.5px solid var(--faint)" };
  const textClass =
    tone === "alarm" ? "text-alarm-text" : tone === "mid" ? "text-ink-3" : "text-faint";

  return (
    <div className="flex w-[74px] flex-none flex-col items-center gap-1.5 text-center">
      <span aria-hidden="true" className="box-border h-[13px] w-[13px]" style={markStyle} />
      <span className={`font-mono text-[9px] leading-[1.35] tracking-[0.01em] ${textClass}`}>
        <span className="font-semibold">{letter}</span> · {caption}
      </span>
    </div>
  );
}

/** Hairline connector with a small arrowhead, aligned to the node marks. */
function ChainArrow() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 10"
      preserveAspectRatio="none"
      className="mt-[5.5px] h-[10px] w-[26px] flex-1"
    >
      <line x1="0" y1="5" x2="25" y2="5" stroke="var(--hairline)" strokeWidth="1" />
      <path d="M23 1.5 L30 5 L23 8.5" fill="none" stroke="var(--hairline)" strokeWidth="1.2" />
    </svg>
  );
}

/**
 * The contamination chain: A is retracted, B cites A and is never updated, C
 * cites B and looks entirely clean. This is the second hop in one glance —
 * the reason the whole tool exists. Under 120px tall, legible at 375px.
 */
function ContaminationChain() {
  return (
    <div
      role="img"
      aria-label="Paper A is retracted. Paper B cites A and is never updated, so it keeps looking normal. Paper C cites B and looks entirely clean — this second hop is what nothing else checks."
      className="mb-6 flex max-w-[300px] items-start md:mb-7"
    >
      <ChainNode letter="A" caption="retracted" tone="alarm" />
      <ChainArrow />
      <ChainNode letter="B" caption="cites A, unchanged" tone="mid" />
      <ChainArrow />
      <ChainNode letter="C" caption="cites B, looks clean" tone="faint" />
    </div>
  );
}

/**
 * Landing / empty state. Every figure here comes from lib/findings.ts, which
 * mirrors the committed pooled run — nothing on this page is illustrative.
 */
export function Landing({
  identifier,
  onIdentifierChange,
  onSubmit,
  examples,
  onExample,
}: {
  identifier: string;
  onIdentifierChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  examples: Example[];
  onExample: (identifier: string) => void;
}) {
  const direct = POOLED.rows.direct;
  const indirect = POOLED.rows.indirect;
  const after = POOLED.rows.after;

  // Bars are scaled against the larger of the two so the pair is readable;
  // the true rate is printed under each.
  const scale = (count: number) => `${(count / indirect.count) * 100}%`;

  return (
    // The 400px-fixed right column only leaves the left one ~220px between
    // `md` (768px) and roughly 830px — enough to force the headline into a
    // ragged one-or-two-words-per-line wrap. `lg` gives the left column full
    // width until there's actually room to split.
    <div className="grid gap-10 px-5 pt-9 pb-12 md:px-10 md:pt-14 lg:grid-cols-[1fr_400px] lg:gap-16">
      {/*
        `min-w-0`: same grid-item overflow as elsewhere — without it, this
        column won't shrink below ContaminationChain's fixed-width nodes
        (3 × 74px, `flex-none`), which briefly exceeds the 1fr track's fair
        share right as the two-column layout kicks in (~768-830px) and drags
        the whole page wider.
      */}
      <div className="min-w-0">
        <ContaminationChain />
        <h1 className="max-w-[520px] font-serif text-[26px] font-medium leading-[1.24] tracking-[-0.015em] text-pretty md:text-[34px]">
          Does this paper stand on retracted work — one hop out, or two?
        </h1>
        <p className="mt-4.5 max-w-[520px] text-[14px] leading-[1.62] text-ink-2 text-pretty md:text-[15px]">
          Paste a DOI. GhostCite resolves its reference list, then the reference
          lists of those references, and checks both against the retraction
          record. It reports when each citation was made relative to the
          retraction, because that is the difference between an error and an
          accident of timing.
        </p>

        <form onSubmit={onSubmit} className="mt-7 max-w-[520px]">
          <label
            htmlFor="identifier"
            className="mb-2 block font-mono text-[10.5px] uppercase tracking-[0.06em] text-muted"
          >
            DOI or article URL
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="identifier"
              name="identifier"
              value={identifier}
              onChange={(e) => onIdentifierChange(e.target.value)}
              placeholder="10.1016/S0140-6736(20)31180-6"
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1 border border-field bg-white px-3 py-2.5 font-mono text-[13.5px] text-ink placeholder:text-faint"
            />
            <button
              type="submit"
              disabled={identifier.trim().length === 0}
              className="min-h-[34px] border border-ink bg-ink px-5 py-2.5 text-[13.5px] text-surface disabled:cursor-not-allowed disabled:opacity-40"
            >
              Trace
            </button>
          </div>

          {examples.length > 0 ? (
            <div className="mt-3.5">
              {/*
                The label used to share a row with the chips, which ate
                enough width that the first chip wrapped alone and the rest
                dropped to a second row together — a lopsided 1-then-2
                layout. Giving it its own line lets the chips wrap as one
                even group.
              */}
              <span className="mb-2 block font-mono text-[10.5px] uppercase tracking-[0.06em] text-faint">
                Try
              </span>
              <div className="flex flex-wrap items-start gap-2">
              {examples.map((example) => (
                <button
                  key={example.identifier}
                  type="button"
                  onClick={() => onExample(example.identifier)}
                  className="max-w-[15rem] min-h-[34px] border border-border bg-white px-2.5 py-1.5 text-left text-ink-2 hover:border-field"
                >
                  <span className="block font-mono text-[11.5px] leading-snug">
                    {example.label}
                  </span>
                  <span className="mt-0.5 block text-[10.5px] leading-snug text-muted">
                    {example.note}
                  </span>
                </button>
              ))}
              </div>
            </div>
          ) : null}
        </form>
      </div>

      <div className="border-t border-rule pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-faint">
          Why the second hop
        </div>
        <p className="mt-3.5 text-[13.5px] leading-[1.6] text-ink-2 text-pretty">
          In two random samples totalling {POOLED.n} papers published since
          January 2024:
        </p>

        <div className="mt-5 flex flex-col gap-5">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-[26px] leading-none tabular-nums">
                {direct.count}
              </span>
              <span className="text-[13px] text-ink-3">
                cite retracted work directly
              </span>
            </div>
            <div className="mt-2 h-2.5 bg-track">
              <div
                className="h-2.5 bg-mark"
                style={{ width: scale(direct.count) }}
              />
            </div>
            <div className="mt-1.5 font-mono text-[11px] text-faint">
              {direct.pct}% — what level 1 tools find
            </div>
          </div>

          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-[26px] leading-none tabular-nums">
                {indirect.count}
              </span>
              <span className="text-[13px] text-ink-3">
                cite a paper that itself does
              </span>
            </div>
            <div className="mt-2 h-2.5 bg-track">
              <div
                className="h-2.5 bg-mark"
                style={{ width: scale(indirect.count) }}
              />
            </div>
            <div className="mt-1.5 font-mono text-[11px] text-faint">
              {indirect.pct}% — what nothing else looks for
            </div>
          </div>
        </div>

        <p className="mt-5 border-t border-rule pt-4 text-[12.5px] leading-[1.6] text-ink-3 text-pretty">
          Most of these are not misconduct. {after.count} of the {POOLED.n}{" "}
          depend on work that had already been retracted when it was cited; the
          rest predate their notices. GhostCite says which is which.{" "}
          <a href="/findings">Full findings and method</a>.
        </p>
      </div>
    </div>
  );
}
