"use client";

import { useChecker } from "./CheckerProvider";
import { ErrorState } from "./ErrorState";
import { Landing } from "./Landing";
import { ResultSkeleton } from "./ResultSkeleton";
import { ResultView } from "./ResultView";

export function Checker() {
  const {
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
  } = useChecker();

  return (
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
  );
}
