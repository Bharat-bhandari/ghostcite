"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useChecker } from "./CheckerProvider";

/**
 * Sticky site header. Condenses (tighter padding) once the page has
 * scrolled past ~100px, so the hairline rule and wordmark stay put without
 * taking up as much room. The DOI input only appears on the checker route,
 * once a search is under way — before that, the Landing hero input is the
 * primary entry point, and there's nothing yet to keep on screen.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const { identifier, setIdentifier, loading, atRest, submit } = useChecker();
  const [condensed, setCondensed] = useState(false);

  useEffect(() => {
    const onScroll = () => setCondensed(window.scrollY > 100);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const showSearch = pathname === "/" && !atRest;

  return (
    <header
      className={`sticky top-0 z-20 flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-rule bg-surface px-5 transition-[padding] md:px-10 ${
        condensed ? "py-2" : "py-3.5"
      }`}
    >
      <div className="flex items-baseline gap-4.5">
        <Link
          href="/"
          className="border-b-0 font-serif text-[15px] tracking-[-0.01em] text-ink md:text-[17px]"
        >
          GhostCite
        </Link>
        <span className="font-mono text-[11px] text-faint">v0.4 · beta</span>
      </div>

      {/*
        Below `sm`, nav has nowhere to go once the input starts shrinking —
        it has `min-w-0` so it just shrinks toward unreadable instead of
        wrapping, and Trace ends up crowding "Findings". Ordering the form
        after nav in the DOM but giving it `w-full` below `sm` forces it onto
        its own row there; from `sm` up there's room for all three inline.
      */}
      <nav className="order-2 ml-auto flex gap-5 text-[12.5px] sm:order-3">
        <Link href="/findings">Findings</Link>
        <Link href="/findings#method">Method</Link>
      </nav>

      {showSearch ? (
        <form
          onSubmit={submit}
          className="order-3 flex w-full min-w-0 items-center gap-2 sm:order-2 sm:w-auto sm:flex-1 md:flex-none"
        >
          <label htmlFor="identifier" className="font-mono text-[11px] text-muted">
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
    </header>
  );
}
