import { Suspense } from "react";
import { Checker } from "@/components/Checker";
import { DoiUrlSync } from "@/components/DoiUrlSync";

// The page itself is static; only DoiUrlSync needs the Suspense boundary
// (it's the sole caller of useSearchParams, for the ?doi= share link) — kept
// tight around that one null-returning leaf so Checker's own markup stays
// prerenderable rather than bailing to client-only rendering.
export default function Home() {
  return (
    <main>
      <Suspense fallback={null}>
        <DoiUrlSync />
      </Suspense>
      <Checker />
    </main>
  );
}
