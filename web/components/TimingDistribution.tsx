import { markDotStyle } from "./TimingMark";
import { signedDaysApart, spanWords } from "@/lib/status";
import type { Hit } from "@/lib/types";

/**
 * Every flagged citation (level 1 and level 2) on one horizontal axis,
 * positioned by days between the citation and its own retraction — negative
 * left of the tick, positive right. The tick is always at zero, wherever
 * that falls in the range. Same marks as HitRow/TimingMark: fill carries
 * severity, position carries timing. A cluster to the right of the tick is
 * the whole finding, visible before reading a single row.
 *
 * Hits with no usable date are excluded from the axis — plotting them at
 * zero would assert a timing GhostCite does not have.
 */
export function TimingDistribution({ hits }: { hits: Hit[] }) {
  const points = hits
    .map((hit) => ({ hit, days: signedDaysApart(hit.citing_date, hit.retraction_date) }))
    .filter((p): p is { hit: Hit; days: number } => p.days !== null);
  const unresolved = hits.length - points.length;

  if (points.length === 0) return null;

  const values = points.map((p) => p.days);
  const rawMin = Math.min(0, ...values);
  const rawMax = Math.max(0, ...values);
  const span = Math.max(rawMax - rawMin, 1);
  const pad = Math.max(span * 0.06, 5);
  const domainMin = rawMin - pad;
  const domainMax = rawMax + pad;
  const scale = (days: number) => `${((days - domainMin) / (domainMax - domainMin)) * 100}%`;

  return (
    <div className="border-b border-rule-light pt-4 pb-5">
      {/*
        No count here: "cited after retraction" is already stated precisely
        above (severity `retraction` only). A second, slightly different
        number counting every status with a positive day-gap would look like
        a contradiction rather than a second cut of the same data.
      */}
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

      <div className="relative mt-4.5 h-[16px]">
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-1/2 h-px"
          style={{ background: "var(--axis)" }}
        />
        <span
          aria-hidden="true"
          className="absolute inset-y-0 w-px -translate-x-1/2"
          style={{ left: scale(0), background: "var(--tick)" }}
        />
        {points.map((p, i) => (
          <span
            key={`${p.hit.openalex_id}-${i}`}
            aria-hidden="true"
            className="absolute h-[9px] w-[9px] box-border"
            style={{
              left: scale(p.days),
              top: "50%",
              transform: "translate(-50%, -50%)",
              ...markDotStyle(p.hit.status, p.hit.severity),
            }}
          />
        ))}
      </div>

      <div className="mt-2 flex justify-between font-mono text-[10px] text-faint">
        <span>{rawMin < 0 ? `${spanWords(Math.abs(rawMin))} before` : "at the retraction"}</span>
        <span>retraction date</span>
        <span>{rawMax > 0 ? `${spanWords(rawMax)} after` : "at the retraction"}</span>
      </div>
    </div>
  );
}
