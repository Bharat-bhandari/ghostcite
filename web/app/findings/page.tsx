import type { Metadata } from "next";
import { DeploymentStrip } from "@/components/DeploymentStrip";
import { RepoFile } from "@/components/RepoFile";
import { POOLED, formatCi } from "@/lib/findings";

export const metadata: Metadata = {
  title: "Findings — GhostCite",
  description:
    "Second-hop exposure to retracted literature in 600 recent papers: two random samples, seeds 42 and 7.",
};

const { rows, perSeed, n, seeds, filter } = POOLED;

const TABLE = [
  {
    label: "Level 1 — cites retracted work",
    row: rows.direct,
    seed: perSeed.direct,
    emphasis: false,
  },
  {
    label: "Level 2 — cites a paper that does",
    row: rows.indirect,
    seed: perSeed.indirect,
    emphasis: true,
  },
  {
    label: "Depends on work already retracted when cited",
    row: rows.after,
    seed: perSeed.after,
    emphasis: true,
  },
  {
    label: "No flagged dependency",
    row: rows.clean,
    seed: perSeed.clean,
    emphasis: false,
  },
];

const SECTIONS = [
  ["sample", "Sample"],
  ["method", "Method"],
  ["score", "Score definition"],
  ["caveats", "Caveats"],
  ["data", "Data & replication"],
] as const;

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2
      id={id}
      className="mt-9 scroll-mt-6 font-serif text-[17px] font-semibold"
    >
      {children}
    </h2>
  );
}

export default function FindingsPage() {
  return (
    <main className="px-5 pt-9 pb-14 md:px-10 md:pt-12">
      <div className="grid gap-10 md:grid-cols-[minmax(0,640px)_1fr] md:gap-16">
        {/*
          Without `min-w-0`, this grid item's intrinsic min-width is `auto`,
          which below `md` (no explicit column track yet) grows to fit the
          table's `min-w-[560px]` — the overflow escapes the table's own
          `overflow-x-auto` wrapper and drags the whole page wider instead of
          scrolling internally.
        */}
        <div className="min-w-0">
          <h1 className="font-serif text-[24px] font-medium leading-[1.26] tracking-[-0.012em] text-pretty md:text-[30px]">
            Second-hop exposure to retracted literature in {n} recent papers
          </h1>
          <p className="mt-4 text-[14.5px] leading-[1.65] text-ink-2 text-pretty md:text-[15px]">
            Direct citation of retracted work is rare and well studied. Citation
            of work that <em>itself</em> cites retracted work is neither. Two
            independent random samples of 300 papers each — {n} in total, drawn
            with no selection on citation behaviour — were traced through both
            hops.
          </p>

          <H2 id="sample">Sample</H2>
          <div className="mt-3.5 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
              <thead>
                <tr>
                  {["Exposure", "Seed 42", "Seed 7", "n", "% of 600", "95% CI (Wilson)"].map(
                    (head, i) => (
                      <th
                        key={head}
                        scope="col"
                        className={`border-b border-ink py-2 font-mono text-[10.5px] font-medium uppercase tracking-[0.05em] text-muted ${
                          i === 0 ? "text-left" : "text-right"
                        }`}
                      >
                        {head}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="font-mono text-[12.5px] tabular-nums">
                {TABLE.map(({ label, row, seed, emphasis }) => (
                  <tr key={label}>
                    <td className="border-b border-rule py-2.5 pr-4 font-sans text-[13px]">
                      {label}
                    </td>
                    <td className="border-b border-rule text-right text-muted">
                      {seed[0]}
                    </td>
                    <td className="border-b border-rule text-right text-muted">
                      {seed[1]}
                    </td>
                    <td
                      className={`border-b border-rule text-right ${emphasis ? "font-semibold" : ""}`}
                    >
                      {row.count}
                    </td>
                    <td
                      className={`border-b border-rule text-right ${emphasis ? "font-semibold" : ""}`}
                    >
                      {row.pct}
                    </td>
                    <td className="border-b border-rule text-right text-muted">
                      {formatCi(row.ci)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2.5 text-[12px] leading-[1.55] text-muted text-pretty">
            Rows are not mutually exclusive — a paper can be exposed at both
            levels, and the already-retracted row is a subset of the two above
            it. Intervals are Wilson score intervals computed from the counts.
          </p>
          <p className="mt-3 text-[13px] leading-[1.6] text-ink-2 text-pretty">
            The two samples agree to within two percentage points on both
            headline rows. The direct-citation count moved from{" "}
            {perSeed.direct[0]} to {perSeed.direct[1]} between them, which is
            why it is reported as a count rather than a rate: at that magnitude
            a single paper swings the percentage.
          </p>

          <H2 id="method">Method</H2>
          <p className="mt-3 text-[14px] leading-[1.65] text-ink-2 text-pretty">
            Two samples of 300 works were drawn from OpenAlex with its{" "}
            <code className="font-mono text-[12.5px]">sample</code> parameter
            under seeds {seeds[0]} and {seeds[1]}, filtered to{" "}
            <code className="font-mono text-[12.5px] break-all">{filter}</code>{" "}
            — journal articles with a DOI, published since January 2024. Nothing
            about how a paper cites entered the selection.
          </p>
          <p className="mt-3 text-[14px] leading-[1.65] text-ink-2 text-pretty">
            For each paper, its{" "}
            <code className="font-mono text-[12.5px]">referenced_works</code>{" "}
            were resolved from OpenAlex, then the reference lists of those
            references. Both sets were intersected with the Retraction Watch
            database, published openly by Crossref, matched by DOI. Retraction
            Watch&apos;s <code className="font-mono text-[12.5px]">RetractionNature</code>{" "}
            field separates retractions from expressions of concern and
            corrections; reinstatements are excluded outright.
          </p>
          <p className="mt-3 text-[14px] leading-[1.65] text-ink-2 text-pretty">
            Timing compares the citing paper&apos;s publication date against the
            notice date. A citation made more than 90 days after the notice is
            reported as post-retraction; within 90 days it is reported as
            ambiguous rather than assigned, because publication lag means the
            authors may not have been able to know. Retraction notices,
            duplicate preprint/published versions and self-citations are removed
            before counting, and each exclusion is reported in every response.
          </p>

          <H2 id="score">Score definition</H2>
          <p className="mt-3 text-[14px] leading-[1.65] text-ink-2 text-pretty">
            Each hit is weighted: 12 for a direct citation, 4 for an indirect
            one; multiplied by 0.35 if the notice is a concern rather than a
            retraction; multiplied by 3.0 if the citation postdates the notice,
            or 1.3 if it falls inside the 90-day window. The total is divided by
            the number of references, floored at 10 so a short bibliography with
            one hit is not flattered by a small denominator, then scaled and
            capped at 100. It is a sort key for triage, not a measurement, and
            it is published so it can be argued with.
          </p>

          <H2 id="caveats">Caveats</H2>
          <ol className="mt-3 list-decimal pl-5 text-[14px] leading-[1.65] text-ink-2">
            <li className="mb-2.5 text-pretty">
              <strong className="font-semibold">
                Exposure is not contamination.
              </strong>{" "}
              A retracted work in the chain may be cited in passing, or in a
              section irrelevant to the claim you care about — including papers
              citing a retraction in order to criticise it. GhostCite reads
              metadata, never full text, so it cannot tell the difference.
            </li>
            <li className="mb-2.5 text-pretty">
              <strong className="font-semibold">Coverage bounds everything.</strong>{" "}
              62,030 of 62,389 registry DOIs resolve to an OpenAlex work, and
              second-hop reference lists exist only where OpenAlex has them.
              Retraction Watch is curated by humans and lags real retractions.
              Every number here is a floor.
            </li>
            <li className="mb-2.5 text-pretty">
              <strong className="font-semibold">Notice dates are uneven.</strong>{" "}
              Where either the notice date or the citing paper&apos;s date is
              missing, the hit is reported as unknown timing rather than being
              assigned to a side of the line.
            </li>
            <li className="mb-2.5 text-pretty">
              <strong className="font-semibold">The score is a heuristic.</strong>{" "}
              It weights severity and timing on a scale we chose.
            </li>
            <li className="text-pretty">
              <strong className="font-semibold">
                A clean result is not evidence that a paper is sound.
              </strong>{" "}
              Absence of a finding is not a finding of absence.
            </li>
          </ol>

          <H2 id="data">Data &amp; replication</H2>
          <p className="mt-3 text-[14px] leading-[1.65] text-ink-2 text-pretty">
            Per-paper output for both samples is committed under{" "}
            <RepoFile path="data/findings" />, and the pooled figures above are
            regenerated from those two files by{" "}
            <RepoFile path="api/scripts/pool_findings.py" />. The score formula
            and every exclusion rule are set out in{" "}
            <RepoFile path="docs/methodology.md" />. Both source datasets are
            CC0.
          </p>
        </div>

        <div className="text-[12.5px] leading-[1.6] text-ink-3 md:sticky md:top-6 md:self-start md:border-l md:border-rule md:pl-7">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-faint">
            On this page
          </div>
          <nav className="mt-3 flex flex-wrap gap-x-4 gap-y-2 md:flex-col">
            {SECTIONS.map(([id, label]) => (
              <a key={id} href={`#${id}`}>
                {label}
              </a>
            ))}
          </nav>
          <DeploymentStrip />
        </div>
      </div>
    </main>
  );
}
