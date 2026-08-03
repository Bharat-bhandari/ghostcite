import type { Severity, Status } from "./types";

/**
 * The timing encoding, from the approved design.
 *
 * Severity is the mark's FILL: solid = retraction, hollow = concern.
 * Timing is the mark's POSITION on a 40px axis whose vertical tick is the
 * retraction date — left of the tick, straddling it, clear to its right, or
 * dashed when a date is missing. Colour and wording reinforce timing; they
 * are never its only carrier, so the encoding survives greyscale.
 */

export interface MarkSpec {
  /** Left offset of the 10px mark within the 40px axis. Tick sits at 19px. */
  left: number;
  axis: string;
  tick: string;
  /** Stroke and fill colour of the mark itself. */
  ink: string;
  /** Missing data reads as missing: dashed axis, dashed mark, never filled. */
  dashed: boolean;
}

export interface StatusPresentation {
  /** Full label, used in the desktop badge and on mobile. */
  label: string;
  /** The raw API value, shown in the legend panel. */
  token: Status;
  mark: MarkSpec;
  /** Badge text colour, background and rule. */
  badgeText: string;
  badgeSub: string;
  badgeBg: string;
  badgeRule: string;
  /** True only for post_retraction, the one state that earns alarm colour. */
  emphatic: boolean;
}

export const STATUS: Record<Status, StatusPresentation> = {
  predates_retraction: {
    label: "Cited before the notice",
    token: "predates_retraction",
    mark: {
      left: 1,
      axis: "var(--axis)",
      tick: "var(--tick)",
      ink: "var(--mark)",
      dashed: false,
    },
    badgeText: "var(--mark)",
    badgeSub: "var(--muted)",
    badgeBg: "var(--page)",
    badgeRule: "var(--tick)",
    emphatic: false,
  },
  unclear_timing: {
    label: "Within publication lag",
    token: "unclear_timing",
    mark: {
      left: 15,
      axis: "var(--ochre-axis)",
      tick: "var(--ochre)",
      ink: "var(--ochre)",
      dashed: false,
    },
    badgeText: "var(--ochre-text)",
    badgeSub: "var(--ochre-sub)",
    badgeBg: "var(--ochre-bg)",
    badgeRule: "var(--ochre)",
    emphatic: false,
  },
  post_retraction: {
    label: "Cited after retraction",
    token: "post_retraction",
    mark: {
      left: 29,
      axis: "var(--alarm-axis)",
      tick: "var(--alarm)",
      ink: "var(--alarm)",
      dashed: false,
    },
    badgeText: "var(--alarm-text)",
    badgeSub: "var(--alarm-sub)",
    badgeBg: "var(--alarm-bg)",
    badgeRule: "var(--alarm)",
    emphatic: true,
  },
  unclear: {
    label: "Timing unknown",
    token: "unclear",
    mark: {
      left: 15,
      axis: "var(--unknown-axis)",
      tick: "var(--unknown)",
      ink: "var(--unknown)",
      dashed: true,
    },
    badgeText: "var(--ink-3)",
    badgeSub: "var(--muted)",
    badgeBg: "var(--page)",
    badgeRule: "var(--unknown)",
    emphatic: false,
  },
};

/** Most serious first. Used for ordering and for a group's worst-case mark. */
export const STATUS_ORDER: Status[] = [
  "post_retraction",
  "unclear_timing",
  "unclear",
  "predates_retraction",
];

export function worstStatus(statuses: Status[]): Status {
  for (const candidate of STATUS_ORDER) {
    if (statuses.includes(candidate)) return candidate;
  }
  return "predates_retraction";
}

/** "Retraction" / "Expression of concern" — the registry's own word. */
export function natureLabel(nature: string | null, severity: Severity): string {
  if (nature) return nature;
  return severity === "retraction" ? "Retraction" : "Concern or correction";
}

const SEVERITY_NOUN: Record<Severity, string> = {
  retraction: "retraction",
  concern: "notice",
};

/**
 * The sentence under a hit. Takes the measured gap so each row reads about
 * its own dates rather than about its category — "cited 4 yr 8 mo before the
 * notice existed" rather than a generic line repeated down the page. Falls
 * back to the categorical wording when a date is missing.
 */
export function glossFor(
  status: Status,
  severity: Severity,
  citingDate: string | null = null,
  retractionDate: string | null = null,
): string {
  const noun = SEVERITY_NOUN[severity];
  const notARetraction =
    severity === "concern"
      ? " An expression of concern or correction is not a retraction."
      : "";
  const span = daysApart(citingDate, retractionDate);
  const gap = span === null ? null : spanWords(span);

  switch (status) {
    case "post_retraction":
      return `Cited ${gap ?? "more than 90 days"} after the ${noun} was already public. Worth checking whether the claim it supports still holds without it.${notARetraction}`;
    case "unclear_timing":
      return `The citation and the ${noun} fall ${gap ? `${span} days` : "within 90 days"} apart — normal publication lag. Not something anyone could have caught.${notARetraction}`;
    case "predates_retraction":
      return `Cited ${gap ? `${gap} before` : "before"} the ${noun} existed. Nothing here suggests an oversight — but the underlying claim may have moved.${notARetraction}`;
    case "unclear":
      return `The notice carries no date we can parse, so we cannot say which came first. Treat as unresolved, not as a finding.${notARetraction}`;
  }
}

/* -- dates ---------------------------------------------------------------- */

function parseDate(iso: string | null): Date | null {
  if (!iso) return null;
  // OpenAlex sometimes carries a year or year-month only.
  const padded =
    iso.length === 4 ? `${iso}-01-01` : iso.length === 7 ? `${iso}-01` : iso;
  const parsed = new Date(`${padded}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** "2024-12-16" → "16 Dec 2024". */
export function formatDate(iso: string | null): string | null {
  const parsed = parseDate(iso);
  if (!parsed) return null;
  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const DAY = 86_400_000;

/** Whole days between the citation and the notice, or null if either is missing. */
function daysApart(citingDate: string | null, retractionDate: string | null): number | null {
  const cited = parseDate(citingDate);
  const notice = parseDate(retractionDate);
  if (!cited || !notice) return null;
  return Math.round(Math.abs(cited.getTime() - notice.getTime()) / DAY);
}

export function spanWords(days: number): string {
  if (days < 45) return `${days} ${days === 1 ? "day" : "days"}`;
  const months = Math.round(days / 30.44);
  if (months < 12) return `${months} mo`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return rest === 0 ? `${years} yr` : `${years} yr ${rest} mo`;
}

/**
 * Days between citing and retraction, signed: positive means cited after the
 * retraction, negative before. Null if either date is missing — callers must
 * exclude those from a continuous axis rather than plotting them at zero.
 */
export function signedDaysApart(
  citingDate: string | null,
  retractionDate: string | null,
): number | null {
  const cited = parseDate(citingDate);
  const notice = parseDate(retractionDate);
  if (!cited || !notice) return null;
  return Math.round((cited.getTime() - notice.getTime()) / DAY);
}

/**
 * The sub-line under the status badge: how far apart the citation and the
 * notice actually were. Returns null when either date is missing, so the UI
 * says nothing rather than guessing.
 */
export function timingGap(
  citingDate: string | null,
  retractionDate: string | null,
  status: Status,
): string | null {
  const days = daysApart(citingDate, retractionDate);
  if (days === null) return null;

  if (status === "unclear_timing") return `${days} days apart · ambiguous`;
  if (status === "post_retraction") return `${spanWords(days)} later`;
  return `notice came ${spanWords(days)} after`;
}

/* -- reasons -------------------------------------------------------------- */

/**
 * `reason` arrives semicolon-separated with a trailing separator, so empties
 * have to go.
 */
export function splitReasons(reason: string | null): string[] {
  if (!reason) return [];
  return reason
    .split(";")
    .map((r) => r.trim())
    .filter((r) => r.length > 0);
}

/** The first clause only — the short reason shown beside the notice date. */
export function shortReason(reason: string | null): string | null {
  return splitReasons(reason)[0] ?? null;
}

/* -- authors -------------------------------------------------------------- */

/** "Mehra, Desai, Ruschitzka et al." — surname only, first three, then et al. */
export function formatAuthors(authors: string[], limit = 3): string | null {
  if (!authors || authors.length === 0) return null;
  const surname = (name: string) => {
    const parts = name.trim().split(/\s+/);
    return parts.length > 1 ? parts[parts.length - 1] : name.trim();
  };
  const shown = authors.slice(0, limit).map(surname);
  return authors.length > limit ? `${shown.join(", ")} et al.` : shown.join(", ");
}

/* -- counts --------------------------------------------------------------- */

const SMALL_NUMBERS = [
  "no",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];

function count(n: number): string {
  return n < SMALL_NUMBERS.length ? SMALL_NUMBERS[n] : String(n);
}

/**
 * The gloss under `post_retraction_count`. Generated rather than templated so
 * it stays grammatical at 0, at 1, at all, and everywhere between — and the
 * zero case is the common one.
 */
export function postRetractionGloss(post: number, total: number): string {
  const citations = total === 1 ? "flagged citation" : "flagged citations";

  if (total === 0) return "No flagged citations, so nothing to date.";

  if (post === 0) {
    return total === 1
      ? "The single flagged citation was made before its notice existed."
      : `None of the ${count(total)} ${citations} were made after a retraction — all of them predate their notices.`;
  }

  if (post === total) {
    return total === 1
      ? "The single flagged citation was made after the retraction was public."
      : `All ${count(total)} ${citations} were made after the retraction was public.`;
  }

  const others = total - post;
  const otherClause =
    others === 1 ? "the other one predates its notice" : `the other ${count(others)} predate their notices`;
  const verb = post === 1 ? "was" : "were";
  const subject =
    post === 1 ? "One" : count(post).replace(/^\w/, (c) => c.toUpperCase());

  return `${subject} of the ${count(total)} ${citations} ${verb} made after the notice was already public; ${otherClause}.`;
}

/* -- links ---------------------------------------------------------------- */

export function openAlexUrl(openalexId: string): string {
  return `https://openalex.org/${openalexId}`;
}

export function doiUrl(doi: string): string {
  return `https://doi.org/${doi}`;
}
