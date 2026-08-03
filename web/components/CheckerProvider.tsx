"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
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

interface CheckerContextValue {
  identifier: string;
  setIdentifier: (value: string) => void;
  examples: Example[];
  report: Report | null;
  error: unknown;
  loading: boolean;
  stage: string;
  checked: string;
  atRest: boolean;
  run: (value: string) => Promise<void>;
  submit: (event: React.FormEvent) => void;
  /**
   * The one thing that reads `?doi=` (in DoiUrlSync, isolated so
   * `useSearchParams` never taints this provider or the shared header).
   * Runs the identifier if it's new, or returns to the landing view if the
   * param has disappeared — a share link, a submit, and the wordmark
   * clearing the param all funnel through here.
   */
  syncFromUrl: (doi: string | null) => void;
}

const CheckerContext = createContext<CheckerContextValue | null>(null);

export function useChecker(): CheckerContextValue {
  const ctx = useContext(CheckerContext);
  if (!ctx) throw new Error("useChecker must be used within CheckerProvider");
  return ctx;
}

export function CheckerProvider({ children }: { children: React.ReactNode }) {
  const [identifier, setIdentifier] = useState("");
  const [examples, setExamples] = useState<Example[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState(STAGES[0][1]);
  const [checked, setChecked] = useState("");

  const abortRef = useRef<AbortController | null>(null);
  /** The identifier the URL is currently synced to — lets `syncFromUrl`
   * tell its own `history.replaceState` writes from an external change. */
  const syncedRef = useRef<string | null>(null);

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

    syncedRef.current = trimmed;
    const url = new URL(window.location.href);
    url.searchParams.set("doi", trimmed);
    window.history.replaceState(null, "", url);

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

  const syncFromUrl = useCallback(
    (doi: string | null) => {
      if (doi && doi !== syncedRef.current) {
        setIdentifier(doi);
        void run(doi);
      } else if (!doi && syncedRef.current !== null) {
        syncedRef.current = null;
        abortRef.current?.abort();
        setLoading(false);
        setError(null);
        setReport(null);
        setChecked("");
        setIdentifier("");
      }
    },
    [run],
  );

  const submit = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      void run(identifier);
    },
    [identifier, run],
  );

  const atRest = !loading && !error && !report;

  return (
    <CheckerContext.Provider
      value={{
        identifier,
        setIdentifier,
        examples,
        report,
        error,
        loading,
        stage,
        checked,
        atRest,
        run,
        submit,
        syncFromUrl,
      }}
    >
      {children}
    </CheckerContext.Provider>
  );
}
