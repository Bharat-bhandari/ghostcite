function Bar({ width, tall = false }: { width: string; tall?: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{ width }}
      className={`block animate-pulse bg-rule ${tall ? "h-6" : "h-3"}`}
    />
  );
}

/**
 * A skeleton of the real layout rather than a spinner: a cold lookup takes
 * 5–10 seconds, and the shape of what is coming reassures more than a
 * rotating shape. `stage` reports where the check actually is.
 */
export function ResultSkeleton({ stage }: { stage: string }) {
  return (
    <div className="px-5 pt-7 pb-12 md:px-10 md:pt-[34px]">
      <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-faint">
        Paper under review
      </div>
      <div className="mt-3 flex flex-col gap-2.5">
        <Bar width="92%" tall />
        <Bar width="64%" tall />
      </div>
      <div className="mt-3 font-mono text-[12px] text-muted">{stage}</div>

      <div className="mt-7 grid gap-9 border-t border-ink py-6 md:grid-cols-[200px_1fr_300px]">
        <div className="flex flex-col gap-3">
          <span
            aria-hidden="true"
            className="block h-11 w-28 animate-pulse bg-rule"
          />
          <Bar width="100%" />
        </div>
        <div className="flex flex-col gap-3">
          <Bar width="70%" />
          <Bar width="86%" />
        </div>
        <div className="flex flex-col gap-3">
          <Bar width="60%" />
          <Bar width="90%" />
        </div>
      </div>

      <div className="flex flex-col gap-6 pt-2">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="grid gap-x-[22px] gap-y-3 border-t border-rule pt-5 md:grid-cols-[52px_1fr_232px]"
          >
            <span
              aria-hidden="true"
              className="hidden h-[10px] w-[40px] animate-pulse bg-rule md:block"
            />
            <div className="flex flex-col gap-2">
              <Bar width="88%" />
              <Bar width="52%" />
            </div>
            <div className="hidden flex-col gap-2 md:flex">
              <Bar width="50%" />
              <Bar width="80%" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
