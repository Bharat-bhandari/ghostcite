import { TimingMark } from "./TimingMark";
import {
  STATUS,
  doiUrl,
  formatAuthors,
  formatDate,
  glossFor,
  natureLabel,
  openAlexUrl,
  shortReason,
  splitReasons,
  timingGap,
} from "@/lib/status";
import type { Hit } from "@/lib/types";

/**
 * Authors · venue · year · DOI, with whatever is actually present. Laid out
 * as flex items so a long DOI wraps to its own line instead of being broken
 * across two, which makes an identifier unreadable.
 */
function MetaLine({ hit }: { hit: Hit }) {
  const authors = formatAuthors(hit.authors);
  const parts = [authors, hit.venue, hit.year ? String(hit.year) : null].filter(
    Boolean,
  ) as string[];

  return (
    <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 font-mono text-[11px] leading-normal text-muted">
      {parts.map((part, i) => (
        <span key={part} className="flex items-baseline gap-x-2">
          {i > 0 ? <span className="text-hairline">·</span> : null}
          {part}
        </span>
      ))}
      <span className="flex items-baseline gap-x-2">
        {parts.length > 0 ? <span className="text-hairline">·</span> : null}
        {hit.doi ? (
          <a href={doiUrl(hit.doi)} target="_blank" rel="noreferrer">
            {hit.doi}
          </a>
        ) : (
          <a href={openAlexUrl(hit.openalex_id)} target="_blank" rel="noreferrer">
            {hit.openalex_id}
          </a>
        )}
      </span>
    </div>
  );
}

export function HitRow({ hit, nested = false }: { hit: Hit; nested?: boolean }) {
  const status = STATUS[hit.status];
  const nature = natureLabel(hit.nature, hit.severity);
  const reasons = splitReasons(hit.reason);
  const short = shortReason(hit.reason);
  const noticed = formatDate(hit.retraction_date);
  const gap = timingGap(hit.citing_date, hit.retraction_date, hit.status);

  const titleSize = nested ? "text-[15.5px]" : "text-[16.5px]";

  return (
    <li
      className={`grid grid-cols-1 gap-x-[22px] border-t border-rule py-[14px] md:grid-cols-[52px_1fr_232px] ${
        nested ? "" : "md:py-5"
      }`}
    >
      {/* desktop: the mark alone in the gutter */}
      <div className="hidden pt-[5px] md:block">
        <TimingMark status={hit.status} severity={hit.severity} />
      </div>

      {/* mobile: status leads, because that is what you scan for */}
      <div className="mb-2.5 flex items-center gap-2.5 md:hidden">
        <TimingMark status={hit.status} severity={hit.severity} />
        <span
          className="font-mono text-[10.5px] font-semibold leading-tight"
          style={{ color: status.badgeText }}
        >
          {nature} · {status.label.charAt(0).toLowerCase() + status.label.slice(1)}
        </span>
      </div>

      <div className="min-w-0">
        <div
          className={`font-serif leading-[1.4] text-pretty ${titleSize} md:max-w-[560px]`}
        >
          {hit.title}
        </div>
        <MetaLine hit={hit} />

        {/* mobile carries the notice detail inline; desktop has a column */}
        <div className="mt-1.5 font-mono text-[10.5px] leading-normal text-muted md:hidden">
          {[nature.toLowerCase(), noticed ?? "date unavailable", short?.toLowerCase()]
            .filter(Boolean)
            .join(" · ")}
        </div>

        <p
          className={`mt-2.5 leading-[1.55] text-ink-3 text-pretty ${
            nested ? "text-[12.5px]" : "text-[13px]"
          } md:max-w-[560px]`}
        >
          {glossFor(hit.status, hit.severity, hit.citing_date, hit.retraction_date)}
        </p>

        {reasons.length > 1 ? (
          <details className="mt-2">
            <summary className="w-fit cursor-pointer py-1 font-mono text-[11px] text-muted underline decoration-hairline underline-offset-[3px]">
              All {reasons.length} registry reasons
            </summary>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {reasons.map((reason) => (
                <li
                  key={reason}
                  className="border border-rule px-[7px] py-0.5 text-[11px] text-ink-3"
                >
                  {reason}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>

      {/* desktop: severity word, short reason + notice date, timing badge */}
      <div className="hidden flex-col gap-[7px] font-mono text-[11.5px] text-muted md:flex">
        <div className="font-semibold text-ink">{nature}</div>
        <div>{[short, noticed ?? "date unavailable"].filter(Boolean).join(" · ")}</div>
        <div
          className="mt-[3px] px-2 py-1 font-semibold leading-[1.4]"
          style={{
            background: status.badgeBg,
            borderLeft: `3px ${status.mark.dashed ? "dashed" : "solid"} ${status.badgeRule}`,
            color: status.badgeText,
          }}
        >
          {status.label}
          <br />
          <span className="font-normal" style={{ color: status.badgeSub }}>
            {gap ?? "no usable retraction date"}
          </span>
        </div>
      </div>
    </li>
  );
}
