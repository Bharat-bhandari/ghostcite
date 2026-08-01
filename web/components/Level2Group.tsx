"use client";

import { useEffect, useState } from "react";
import { HitRow } from "./HitRow";
import { TimingMark } from "./TimingMark";
import {
  STATUS,
  doiUrl,
  formatAuthors,
  openAlexUrl,
  worstStatus,
} from "@/lib/status";
import type { Intermediary } from "@/lib/types";

/**
 * One intermediary and the flagged works it reaches.
 *
 * On mobile this is a real <details>, keyed on the intermediary, so the tree
 * needs no indentation beyond a single 12px rail. The group's worst-case
 * timing mark rides on the closed summary, so nothing serious can hide behind
 * a collapsed row — and a group containing a post-retraction hit starts open.
 * Desktop shows everything expanded, matching the reviewed layout.
 */
export function Level2Group({ intermediary }: { intermediary: Intermediary }) {
  const worst = worstStatus(intermediary.hits.map((h) => h.status));
  const worstSeverity =
    intermediary.hits.find((h) => h.status === worst)?.severity ?? "retraction";
  const serious = worst === "post_retraction";

  // Start from what is true without a viewport: open only when serious.
  // Desktop widens to always-open after mount, so there is no hydration gap.
  const [open, setOpen] = useState(serious);
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 768px)");
    const sync = () => setOpen(wide.matches || serious);
    sync();
    wide.addEventListener("change", sync);
    return () => wide.removeEventListener("change", sync);
  }, [serious]);

  const authors = formatAuthors(intermediary.authors, 2);
  const meta = [authors, intermediary.venue, intermediary.year ?? null]
    .filter(Boolean)
    .join(" · ");
  const hitCount =
    intermediary.hits.length === 1 ? "1 hit" : `${intermediary.hits.length} hits`;

  return (
    <details
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
      className="border-t border-rule py-3 md:py-5"
    >
      <summary className="cursor-pointer md:cursor-default">
        {/* mobile summary: group label + worst-case mark */}
        <div className="flex items-center justify-between gap-2.5 md:hidden">
          <span className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-faint">
            via · {hitCount}
          </span>
          <TimingMark status={worst} severity={worstSeverity} />
        </div>

        <div className="md:grid md:grid-cols-[52px_1fr] md:gap-x-[22px]">
          <span className="hidden pt-1 font-mono text-[10px] uppercase tracking-[0.05em] text-faint md:block">
            via
          </span>
          <div className="min-w-0">
            <div className="mt-1.5 font-serif text-[14px] leading-[1.35] text-pretty md:mt-0 md:max-w-[620px] md:text-[15.5px] md:leading-[1.4]">
              {intermediary.title}
            </div>
            <div className="mt-1.5 font-mono text-[10px] leading-normal text-faint md:text-[11px]">
              {meta}
              {meta ? " · " : null}
              <span className="hidden md:inline">{hitCount}</span>
              {intermediary.is_itself_retracted ? (
                <span className="text-alarm-text"> · this paper is retracted too</span>
              ) : null}
            </div>
            {/* only mobile needs to be told what a closed row is hiding */}
            <div
              className="mt-1.5 font-mono text-[10px] font-semibold md:hidden"
              style={{ color: serious ? "var(--alarm-text)" : "var(--muted)" }}
            >
              {serious
                ? "Open by default · contains a citation made after retraction"
                : `Tap to expand · ${STATUS[worst].label.toLowerCase()}`}
            </div>
          </div>
        </div>
      </summary>

      <ol className="mt-3 list-none border-l-2 border-border pl-3 md:ml-[52px] md:mt-3.5 md:border-l md:border-border md:pl-[26px]">
        {intermediary.hits.map((hit, index) => (
          <HitRow key={`${hit.openalex_id}-${index}`} hit={hit} nested />
        ))}
      </ol>

      <div className="mt-3 flex flex-wrap gap-x-3 font-mono text-[10.5px] text-faint md:ml-[52px] md:pl-[26px]">
        <a href={openAlexUrl(intermediary.openalex_id)} target="_blank" rel="noreferrer">
          {intermediary.openalex_id}
        </a>
        {intermediary.doi ? (
          <a
            href={doiUrl(intermediary.doi)}
            target="_blank"
            rel="noreferrer"
            className="break-all"
          >
            {intermediary.doi}
          </a>
        ) : null}
      </div>
    </details>
  );
}
