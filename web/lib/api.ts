import type { ExamplesResponse, Report, Stats } from "./types";

export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/$/, "");

/** Base for every failure the client can distinguish. `message` is shown to a human. */
export class ApiError extends Error {
  readonly status: number;
  /** The API's own `detail` string, when it sent one. */
  readonly detail: string | null;

  constructor(message: string, status: number, detail: string | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

/** 404 — the paper could not be resolved, or no bulk run has been done. */
export class NotFoundError extends ApiError {
  constructor(detail: string | null = null) {
    super(
      "That identifier could not be found. Check the DOI or OpenAlex ID — " +
        "GhostCite can only see papers that exist in OpenAlex.",
      404,
      detail,
    );
    this.name = "NotFoundError";
  }
}

/** 502 — OpenAlex is unreachable or erroring. Not the user's fault, and retryable. */
export class UpstreamError extends ApiError {
  constructor(detail: string | null = null) {
    super(
      "OpenAlex is not responding, so the citation graph could not be read. " +
        "This is usually temporary — try again in a moment.",
      502,
      detail,
    );
    this.name = "UpstreamError";
  }
}

/** 500 and any other unexpected status. */
export class ServerError extends ApiError {
  constructor(status = 500, detail: string | null = null) {
    super(
      "The check failed unexpectedly. This is a bug in GhostCite rather than " +
        "a problem with the paper you entered.",
      status,
      detail,
    );
    this.name = "ServerError";
  }
}

/** The request never reached the API at all — server down, DNS, CORS, offline. */
export class NetworkError extends ApiError {
  constructor(detail: string | null = null) {
    super(
      `The GhostCite API at ${API_URL} could not be reached. Check that it is ` +
        "running and that you are online.",
      0,
      detail,
    );
    this.name = "NetworkError";
  }
}

async function readDetail(res: Response): Promise<string | null> {
  try {
    const body: unknown = await res.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "detail" in body &&
      typeof (body as { detail: unknown }).detail === "string"
    ) {
      return (body as { detail: string }).detail;
    }
  } catch {
    // A non-JSON error body carries nothing worth showing.
  }
  return null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
      cache: "no-store",
    });
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.message : null);
  }

  if (!res.ok) {
    const detail = await readDetail(res);
    if (res.status === 404) throw new NotFoundError(detail);
    if (res.status === 502) throw new UpstreamError(detail);
    throw new ServerError(res.status, detail);
  }

  try {
    return (await res.json()) as T;
  } catch {
    throw new ServerError(res.status, "The API returned a malformed response.");
  }
}

export function checkPaper(identifier: string, signal?: AbortSignal): Promise<Report> {
  return request<Report>("/api/check", {
    method: "POST",
    body: JSON.stringify({ identifier }),
    signal,
  });
}

export function getExamples(signal?: AbortSignal): Promise<ExamplesResponse> {
  return request<ExamplesResponse>("/api/examples", { signal });
}

/** Throws `NotFoundError` when no bulk run has been done. Callers must handle it. */
export function getStats(signal?: AbortSignal): Promise<Stats> {
  return request<Stats>("/api/stats", { signal });
}
