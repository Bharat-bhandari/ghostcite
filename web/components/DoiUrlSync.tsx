"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useChecker } from "./CheckerProvider";

/**
 * The only thing in the tree that calls `useSearchParams`, kept in its own
 * leaf so only *this* component needs a Suspense boundary — CheckerProvider,
 * SiteHeader, and every other route (e.g. /findings) stay statically
 * prerenderable. Renders nothing; makes `?doi=` on load run that check, and
 * the param disappearing (the wordmark, back/forward) return to landing.
 */
export function DoiUrlSync() {
  const searchParams = useSearchParams();
  const { syncFromUrl } = useChecker();

  useEffect(() => {
    syncFromUrl(searchParams.get("doi"));
  }, [searchParams, syncFromUrl]);

  return null;
}
