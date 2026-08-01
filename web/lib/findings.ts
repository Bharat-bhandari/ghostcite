/**
 * The pooled result, and the only place these numbers are written down.
 *
 * Source: data/findings/summary.json, produced by scripts/pool_findings.py
 * from random_sample_seed42.json and random_sample_seed7.json. Counts are
 * transcribed; every percentage and interval below is computed from them.
 */

export interface Row {
  count: number;
  /** Share of the 600, to one decimal. */
  pct: number;
  /** Wilson score interval, 95%. */
  ci: [number, number];
}

const N = 600;
const Z = 1.959964; // two-sided 95%

/**
 * Wilson score interval. Preferred over the normal approximation here because
 * the direct-citation rate is close enough to zero that a Wald interval would
 * run below it.
 */
export function wilson(successes: number, n: number, z = Z): [number, number] {
  if (n === 0) return [0, 0];
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const margin =
    (z / denom) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return [
    Math.max(0, (centre - margin) * 100),
    Math.min(100, (centre + margin) * 100),
  ];
}

function row(count: number, n = N): Row {
  return {
    count,
    pct: Math.round((count / n) * 1000) / 10,
    ci: wilson(count, n),
  };
}

export const POOLED = {
  n: N,
  seeds: [42, 7],
  /** OpenAlex sample filter, verbatim from the run metadata. */
  filter: "from_publication_date:2024-01-01,type:article,has_doi:true",
  perSeed: {
    direct: [2, 6],
    indirect: [52, 59],
    after: [25, 28],
    clean: [248, 241],
  },
  rows: {
    direct: row(8),
    indirect: row(111),
    after: row(53),
    clean: row(489),
  },
} as const;

export function formatCi(ci: readonly [number, number]): string {
  return `${ci[0].toFixed(1)} – ${ci[1].toFixed(1)}`;
}
