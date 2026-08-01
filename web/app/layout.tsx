import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "GhostCite — second-hop retraction tracing",
  description:
    "Paste a DOI. GhostCite resolves its reference list, then the reference lists of those references, and checks both against the retraction record.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full">
      <body className="flex min-h-full flex-col">
        <div className="mx-auto w-full max-w-[1120px] flex-1 px-4 py-6 md:px-12 md:py-14">
          <div className="border border-border bg-surface">
            <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-b border-rule px-5 py-3.5 md:px-10">
              <div className="flex items-baseline gap-4.5">
                <Link
                  href="/"
                  className="border-b-0 font-serif text-[15px] tracking-[-0.01em] text-ink md:text-[17px]"
                >
                  GhostCite
                </Link>
                <span className="font-mono text-[11px] text-faint">v0.4 · beta</span>
              </div>
              <nav className="flex gap-5 text-[12.5px]">
                <Link href="/findings">Findings</Link>
                <Link href="/findings#method">Method</Link>
              </nav>
            </header>
            {children}
          </div>
        </div>
      </body>
    </html>
  );
}
