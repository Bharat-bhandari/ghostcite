import {
  ApiError,
  NetworkError,
  NotFoundError,
  ServerError,
  UpstreamError,
} from "@/lib/api";

interface Presented {
  heading: string;
  body: string;
  /** What the reader can actually do next. */
  next: string;
}

function present(error: unknown, identifier: string): Presented {
  if (error instanceof NotFoundError) {
    return {
      heading: "No paper with that identifier",
      body: `OpenAlex has no record for “${identifier}”. GhostCite can only trace papers OpenAlex knows about, and it resolves them by DOI or by OpenAlex ID.`,
      next: "Check for a typo, or paste the DOI from the paper's own page — for example 10.1016/S0140-6736(20)31180-6, or W3027680906.",
    };
  }

  if (error instanceof UpstreamError) {
    return {
      heading: "OpenAlex is not responding",
      body: "The citation graph comes from OpenAlex, and it is currently unreachable or rate-limiting this request. Nothing is wrong with the paper you entered.",
      next: "Wait a moment and trace it again. The example papers on the front page are cached and will still work.",
    };
  }

  if (error instanceof NetworkError) {
    return {
      heading: "Cannot reach the GhostCite API",
      body: error.message,
      next: "If you are running this locally, check that the API container is up and that NEXT_PUBLIC_API_URL points at it.",
    };
  }

  if (error instanceof ServerError) {
    return {
      heading: "The trace failed unexpectedly",
      body: "This is a bug in GhostCite rather than a problem with the paper you entered. The failure has been logged on the server.",
      next: "Try a different identifier, or run the trace again.",
    };
  }

  return {
    heading: "Something went wrong",
    body: "The trace could not be completed.",
    next: "Try again.",
  };
}

export function ErrorState({
  error,
  identifier,
}: {
  error: unknown;
  identifier: string;
}) {
  const { heading, body, next } = present(error, identifier);
  // The API sanitises its own detail strings — a status and a short reason,
  // never a URL — so this is safe and short enough to show plainly.
  const detail = error instanceof ApiError ? error.detail : null;

  return (
    <div className="px-5 pt-9 pb-14 md:px-10">
      <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-faint">
        No result
      </div>
      <h1 className="mt-2.5 max-w-[640px] font-serif text-[22px] font-medium leading-snug text-pretty">
        {heading}
      </h1>
      <p className="mt-3 max-w-[64ch] text-[14px] leading-[1.62] text-ink-2 text-pretty">
        {body}
      </p>
      <p className="mt-2.5 max-w-[64ch] text-[13px] leading-[1.6] text-muted text-pretty">
        {next}
      </p>
      {detail ? (
        <p className="mt-4 max-w-[64ch] border border-rule px-3 py-2 font-mono text-[11.5px] leading-normal break-words text-ink-3">
          {detail}
        </p>
      ) : null}
    </div>
  );
}
