import { markDotStyle } from "./TimingMark";
import { signedDaysApart, spanWords } from "@/lib/status";
import type { Hit } from "@/lib/types";

interface Point {
  hit: Hit;
  /** Days between the citation and the retraction, always positive. */
  gap: number;
}

/**
 * One lane: every dot in it is on the same side of its own retraction
 * (before, or after). Position is gap size only — 0 at the left edge, the
 * lane's own largest gap at the right — so nothing here implies a shared
 * calendar between dots.
 */
function Lane({
  title,
  points,
  emptyNote,
}: {
  title: string;
  points: Point[];
  emptyNote: string;
}) {
  if (points.length === 0) {
    return (
      <div className="border-b border-rule-light py-3.5">
        <div className="flex items-baseline justify-between gap-x-4">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-faint">
            {title}
          </span>
          <span className="font-mono text-[10.5px] text-faint">0 hits</span>
        </div>
        <p className="mt-2 text-[11.5px] text-faint">{emptyNote}</p>
      </div>
    );
  }

  const maxGap = Math.max(...points.map((p) => p.gap));
  const domain = Math.max(maxGap * 1.08, 5);
  const scale = (gap: number) => `${(gap / domain) * 100}%`;

  return (
    <div className="border-b border-rule-light py-4">
      <div className="flex items-baseline justify-between gap-x-4">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-faint">
          {title}
        </span>
        <span className="font-mono text-[10.5px] text-faint">
          {points.length} {points.length === 1 ? "hit" : "hits"}
        </span>
      </div>

      <div className="relative mt-4 h-[14px]">
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-1/2 h-px"
          style={{ background: "var(--axis)" }}
        />
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-px"
          style={{ background: "var(--tick)" }}
        />
        {points.map((p, i) => (
          <span
            key={`${p.hit.openalex_id}-${i}`}
            aria-hidden="true"
            className="absolute h-[9px] w-[9px] box-border"
            style={{
              left: scale(p.gap),
              top: "50%",
              transform: "translate(-50%, -50%)",
              ...markDotStyle(p.hit.status, p.hit.severity),
            }}
          />
        ))}
      </div>

      <div className="mt-2 flex justify-between font-mono text-[10px] text-faint">
        <span>0 — right at the notice</span>
        <span>{spanWords(maxGap)} away →</span>
      </div>
    </div>
  );
}

/**
 * Every flagged citation (level 1 and level 2), split into two lanes rather
 * than one shared axis. A shared axis needs one tick that means the same
 * calendar date for every dot, but each hit is really measured against its
 * OWN paper's own retraction date — a single tick would silently imply these
 * are all the same event when they're not. Two lanes sidestep that: a dot's
 * position is only ever "how far this citation sits from this citation's own
 * retraction," and the lane it's in already says which direction.
 *
 * Hits with no usable date are excluded — plotting them at zero would assert
 * a timing GhostCite does not have.
 */
export function TimingDistribution({ hits }: { hits: Hit[] }) {
  const resolved = hits
    .map((hit) => ({ hit, days: signedDaysApart(hit.citing_date, hit.retraction_date) }))
    .filter((p): p is { hit: Hit; days: number } => p.days !== null);
  const unresolved = hits.length - resolved.length;

  if (resolved.length === 0) return null;

  const before: Point[] = resolved
    .filter((p) => p.days < 0)
    .map((p) => ({ hit: p.hit, gap: -p.days }));
  const after: Point[] = resolved
    .filter((p) => p.days >= 0)
    .map((p) => ({ hit: p.hit, gap: p.days }));

  return (
    <div className="pt-4 pb-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-faint">
          When the flagged citations were made
        </span>
        {unresolved > 0 ? (
          <span className="font-mono text-[10.5px] text-faint">
            {unresolved} excluded, no usable date
          </span>
        ) : null}
      </div>
      <p className="mt-1.5 max-w-[640px] text-[11.5px] leading-[1.5] text-ink-3 text-pretty">
        Each dot is measured against its own paper&apos;s retraction date, not
        a shared calendar — position only says how far apart those two dates
        were, not when either happened.
      </p>

      <Lane
        title="Cited before its own retraction"
        points={before}
        emptyNote="No flagged citation predates its own retraction."
      />
      <Lane
        title="Cited after its own retraction"
        points={after}
        emptyNote="No flagged citation was made after its own retraction."
      />
    </div>
  );
}
