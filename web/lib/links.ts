/**
 * Repository URL, used for the methodology link on /findings. There is no
 * remote configured in this checkout, so rather than guess one the UI falls
 * back to naming the file in plain text — a dead link is worse than none.
 *
 * Set NEXT_PUBLIC_REPO_URL (e.g. https://github.com/you/ghostcite) to turn
 * the references into links.
 */
export const REPO_URL = (process.env.NEXT_PUBLIC_REPO_URL || "").replace(
  /\/$/,
  "",
);

export function repoFileUrl(path: string): string | null {
  return REPO_URL ? `${REPO_URL}/blob/main/${path}` : null;
}
