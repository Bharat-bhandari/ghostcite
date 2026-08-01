"use client";

import { useEffect, useState } from "react";
import { NotFoundError, getStats } from "@/lib/api";
import type { Stats } from "@/lib/types";

/**
 * What this particular deployment is actually serving. Deliberately does not
 * repeat the table: it reports the run behind it, so a reader can tell whether
 * the pooled figures above match what is installed here.
 */
export function DeploymentStrip() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getStats(controller.signal)
      .then(setStats)
      .catch((e) => {
        if (!controller.signal.aborted && e instanceof NotFoundError) {
          setMissing(true);
        }
      });
    return () => controller.abort();
  }, []);

  if (!stats && !missing) return null;

  return (
    <div className="mt-6 border-t border-rule pt-4 font-mono text-[11px] leading-[1.7] text-muted">
      <div className="uppercase tracking-[0.06em] text-faint">This deployment</div>
      {missing || !stats ? (
        <p className="mt-2 font-sans text-[12.5px] leading-[1.55] text-ink-3 text-pretty">
          No bulk run is installed here, so the figures above come from the
          committed samples alone.
        </p>
      ) : (
        <div className="mt-2 flex flex-col gap-0.5">
          <span>
            {stats.cohort.analysed} papers analysed
            {stats.cohort.seeds && stats.cohort.seeds.length > 0
              ? ` · seeds ${stats.cohort.seeds.join(" and ")}`
              : stats.cohort.seed !== undefined
                ? ` · seed ${stats.cohort.seed}`
                : ""}
          </span>
          {stats.registry_snapshot ? (
            <span>registry snapshot {stats.registry_snapshot}</span>
          ) : null}
          <span>pooled {stats.generated}</span>
          {stats.aggregate.selection_biased ? (
            <span className="text-alarm-text">
              selected cohort — rates not generalisable
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
