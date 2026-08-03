import type { Metadata } from "next";
import { CheckerProvider } from "@/components/CheckerProvider";
import { SiteHeader } from "@/components/SiteHeader";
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
            {/*
              CheckerProvider holds no `useSearchParams` itself (that's
              isolated to DoiUrlSync inside the home page), so wrapping every
              route here doesn't force /findings off static rendering — it's
              just shared state for the header's search input.
            */}
            <CheckerProvider>
              <SiteHeader />
              {children}
            </CheckerProvider>
          </div>
        </div>
      </body>
    </html>
  );
}
