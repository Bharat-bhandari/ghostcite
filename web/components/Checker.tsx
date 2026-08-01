"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorState } from "./ErrorState";
import { Landing } from "./Landing";
import { ResultSkeleton } from "./ResultSkeleton";
import { ResultView } from "./ResultView";
import { checkPaper, getExamples } from "@/lib/api";
import type { Example, Report } from "@/lib/types";

/**
 * A cold lookup takes 5–10 seconds, most of it on the second hop, so the
 * stages track elapsed time rather than pretending to a percentage nothing
 * can measure.
 */
const STAGES: [number, string][] = [
  [0, "Resolving the paper on OpenAlex…"],
  [1500, "Reading its reference list…"],
  [4000, "Walking the second hop — this is the slow part…"],
  [9000, "Still walking. A cold bibliography can take a little longer…"],
];

function stageFor(elapsedMs: number): string {
  let label = STAGES[0][1];
  for (const [threshold, text] of STAGES) {
    if (elapsedMs >= threshold) label = text;
  }
  return label;
}

export function Checker() {
  const [identifier, setIdentifier] = useState("");
  const [examples, setExamples] = useState<Example[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState(STAGES[0][1]);
  const [checked, setChecked] = useState("");

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getExamples(controller.signal)
      .then((data) => setExamples(data.examples))
      // Examples are an enhancement; the input works without them.
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!loading) return;
    const started = Date.now();
    const timer = window.setInterval(
      () => setStage(stageFor(Date.now() - started)),
      500,
    );
    return () => window.clearInterval(timer);
  }, [loading]);

  const run = useCallback(async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setStage(STAGES[0][1]);
    setError(null);
    setReport(null);
    setChecked(trimmed);

    try {
      const result = await checkPaper(trimmed, controller.signal);
      if (!controller.signal.aborted) setReport(result);
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    void run(identifier);
  };

  const atRest = !loading && !error && !report;

  return (
    <main>
      {/* Once there is something to look at, the search shrinks to a bar. */}
      {!atRest ? (
        <form
          onSubmit={submit}
          className="flex flex-wrap items-center gap-2 border-b border-rule px-5 py-3 md:px-10"
        >
          <label
            htmlFor="identifier"
            className="font-mono text-[11px] text-muted"
          >
            DOI
          </label>
          <input
            id="identifier"
            name="identifier"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="10.1016/S0140-6736(20)31180-6"
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 border border-border bg-white px-2.5 py-1.5 font-mono text-[12px] text-ink placeholder:text-faint md:max-w-[280px] md:flex-none"
          />
          <button
            type="submit"
            disabled={loading || identifier.trim().length === 0}
            className="min-h-[34px] border border-ink bg-ink px-3.5 py-1.5 text-[12px] text-surface disabled:cursor-not-allowed disabled:opacity-40"
          >
            {loading ? "Tracing…" : "Trace"}
          </button>
        </form>
      ) : null}

      <div aria-live="polite" aria-busy={loading}>
        {atRest ? (
          <Landing
            identifier={identifier}
            onIdentifierChange={setIdentifier}
            onSubmit={submit}
            examples={examples}
            onExample={(value) => {
              setIdentifier(value);
              void run(value);
            }}
          />
        ) : null}
        {loading ? <ResultSkeleton stage={stage} /> : null}
        {!loading && error ? (
          <ErrorState error={error} identifier={checked} />
        ) : null}
        {!loading && !error && report ? <ResultView report={report} /> : null}
      </div>
    </main>
  );
}
