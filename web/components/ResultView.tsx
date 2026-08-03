import { HitRow } from "./HitRow";
import { Level2Group } from "./Level2Group";
import { LegendStrip, SummaryBlock } from "./SummaryBlock";
import { TimingDistribution } from "./TimingDistribution";
import { doiUrl, formatAuthors, openAlexUrl } from "@/lib/status";
import type { Report } from "@/lib/types";

/**
 * OpenAlex prefixes withdrawn works in the title itself, and not with one
 * fixed string: "RETRACTED:" and "RETRACTED ARTICLE:" both occur. Where the
 * title already says it, a banner would say it twice.
 */
const TITLE_SAYS_RETRACTED = /^\s*retracted(\s+(article|paper))?\s*:/i;

function CleanState({ report }: { report: Report }) {
  const { summary } = report;
  return (
    <div className="mt-7 grid gap-9 border-t border-ink pt-7 md:grid-cols-[1fr_380px] md:gap-14">
      <div>
        <h2 className="font-serif text-[22px] font-medium leading-snug">
          No retracted or flagged work found
        </h2>
        <div className="mt-3.5 flex flex-wrap gap-x-11 gap-y-4 font-mono text-[11.5px] text-muted">
          <div>
            <div className="text-[22px] tabular-nums text-ink">
              {summary.total_references}
            </div>
            <div className="mt-1">references checked</div>
          </div>
          <div>
            <div className="text-[22px] tabular-nums text-ink">
              {summary.level2_count}
            </div>
            <div className="mt-1">intermediaries with a hit</div>
          </div>
          <div>
            <div className="text-[22px] tabular-nums text-ink">0</div>
            <div className="mt-1">hits at either level</div>
          </div>
        </div>
        <p className="mt-6 max-w-[560px] text-[13.5px] leading-[1.62] text-ink-2 text-pretty">
          Every reference resolved, and every reference of those references was
          matched against the retraction record.
        </p>
      </div>

      <div className="border-l-[3px] border-field pl-4.5">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-muted">
          What this does not mean
        </div>
        <p className="mt-2.5 text-[13px] leading-[1.6] text-ink-2 text-pretty">
          A clean result is not evidence that the paper is sound. Retraction is
          a slow, incomplete signal — most flawed work is never formally
          withdrawn, the registry lags real retractions, and GhostCite reads
          metadata rather than full text. This checks one narrow thing, and
          found nothing.
        </p>
      </div>
    </div>
  );
}

export function ResultView({ report }: { report: Report }) {
  const { paper, summary, level1, level2 } = report;
  const isClean = level1.length === 0 && level2.length === 0;
  const showRetractedNote =
    report.paper_is_retracted && !TITLE_SAYS_RETRACTED.test(paper.title);

  const authors = formatAuthors(paper.authors, 3);
  const venueYear = [paper.venue, paper.publication_year ?? null]
    .filter(Boolean)
    .join(" · ");

  const distinctFlagged = new Set(
    level2.flatMap((i) => i.hits.map((h) => h.openalex_id)),
  ).size;
  const level2Hits = level2.reduce((sum, i) => sum + i.hits.length, 0);
  const allHits = [...level1, ...level2.flatMap((i) => i.hits)];

  return (
    <article>
      {/* paper header */}
      <div className="px-5 pt-7 pb-6 md:px-10 md:pt-[34px]">
        <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-faint md:text-[11px]">
          Paper under review
        </div>
        <h1 className="mt-2.5 max-w-[760px] font-serif text-[19px] font-medium leading-[1.3] tracking-[-0.01em] text-pretty md:text-[25px] md:leading-[1.28]">
          {paper.title}
        </h1>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 font-mono text-[10.5px] text-muted md:text-[11.5px]">
          {authors ? <span>{authors}</span> : null}
          {venueYear ? <span>{venueYear}</span> : null}
          {paper.doi ? (
            <a href={doiUrl(paper.doi)} target="_blank" rel="noreferrer" className="break-all">
              {paper.doi}
            </a>
          ) : (
            <a href={openAlexUrl(paper.openalex_id)} target="_blank" rel="noreferrer">
              {paper.openalex_id}
            </a>
          )}
          <span>
            {summary.total_references}{" "}
            {summary.total_references === 1 ? "reference" : "references"} resolved
          </span>
        </div>

        {showRetractedNote ? (
          <p
            className="mt-4 max-w-[640px] border-l-[3px] border-alarm bg-alarm-bg px-3.5 py-2.5 text-[13px] leading-[1.55] text-alarm-text text-pretty"
            style={{ borderLeftStyle: "solid" }}
          >
            <strong className="font-semibold">This paper is itself retracted.</strong>{" "}
            Everything below describes what it cited, which is a separate
            question from why it was withdrawn.
          </p>
        ) : null}
      </div>

      {isClean ? (
        <div className="px-5 pb-10 md:px-10">
          <CleanState report={report} />
        </div>
      ) : (
        <>
          <div className="px-5 md:px-10">
            <SummaryBlock summary={summary} distinctLevel2Papers={distinctFlagged} />
            <TimingDistribution hits={allHits} />
            <LegendStrip />
          </div>

          {/* LEVEL 1 */}
          <div className="px-5 pt-7 pb-2 md:px-10 md:pt-[30px]">
            <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
              <h2 className="font-serif text-[15px] font-semibold md:text-[17px]">
                Level 1 — works you cite directly
              </h2>
              <span className="font-mono text-[10.5px] text-faint md:text-[11.5px]">
                {level1.length} of {summary.total_references} references
              </span>
            </div>
          </div>
          <ol className="list-none px-5 md:px-10">
            {level1.length > 0 ? (
              level1.map((hit, index) => (
                <HitRow key={`${hit.openalex_id}-${index}`} hit={hit} />
              ))
            ) : (
              <li className="border-t border-rule py-4 text-[13px] leading-normal text-muted">
                Nothing you cite directly is flagged. The dependency below is one
                hop further out.
              </li>
            )}
          </ol>

          {/* LEVEL 2 */}
          <div className="px-5 pt-8 pb-2 md:px-10 md:pt-9">
            <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
              <h2 className="font-serif text-[15px] font-semibold md:text-[17px]">
                Level 2 — reached through the papers you cite
              </h2>
              <span className="font-mono text-[10.5px] text-faint md:text-[11.5px]">
                {level2Hits} {level2Hits === 1 ? "hit" : "hits"} via {level2.length}{" "}
                {level2.length === 1 ? "intermediary" : "intermediaries"}
              </span>
            </div>
            <p className="mt-2 max-w-[640px] text-[12.5px] leading-[1.55] text-ink-3 text-pretty md:text-[13px]">
              You do not cite these works. A paper you cite does. Timing below is
              measured against the intermediary&apos;s citation, not yours.
              {distinctFlagged > 0 && distinctFlagged < level2Hits ? (
                <>
                  {" "}
                  {distinctFlagged === 1
                    ? "Every route below reaches the same flagged paper."
                    : `${distinctFlagged} distinct flagged papers are involved; several are reached by more than one route.`}
                </>
              ) : null}
            </p>
          </div>

          <div className="px-5 pb-8 md:px-10 md:pb-10">
            {level2.length > 0 ? (
              level2.map((intermediary) => (
                <Level2Group
                  key={intermediary.openalex_id}
                  intermediary={intermediary}
                />
              ))
            ) : (
              <p className="border-t border-rule py-4 text-[13px] leading-normal text-muted">
                No reference of a reference is flagged.
              </p>
            )}
          </div>
        </>
      )}

      {/* method footer */}
      <div className="mx-5 border-t border-ink py-4 text-[11.5px] leading-[1.6] text-muted md:mx-10 md:text-[12.5px]">
        <p className="max-w-[720px] text-pretty">
          Sources: Retraction Watch via Crossref, and OpenAlex for the citation
          graph. Excluded from the counts above: {summary.notices_excluded}{" "}
          retraction {summary.notices_excluded === 1 ? "notice" : "notices"},{" "}
          {summary.duplicates_merged} duplicate{" "}
          {summary.duplicates_merged === 1 ? "version" : "versions"} merged, and{" "}
          {summary.self_citations_excluded} self-{
            summary.self_citations_excluded === 1 ? "citation" : "citations"
          }. <a href="/findings">How the score is computed</a>.
        </p>
        <p className="mt-2 font-mono text-[10.5px] text-faint">
          {summary.cache_hits} cached · {summary.cache_misses} fetched ·{" "}
          {Math.round(summary.elapsed_ms)} ms
        </p>
      </div>
    </article>
  );
}
