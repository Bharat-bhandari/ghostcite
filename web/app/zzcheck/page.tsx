// TEMPORARY verification route. Deleted before delivery.
import { ResultView } from "@/components/ResultView";
import type { Report } from "@/lib/types";

async function get(identifier: string): Promise<Report> {
  const res = await fetch("http://localhost:8000/api/check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier }),
    cache: "no-store",
  });
  return res.json();
}

export default async function Check({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const id = (await searchParams).id ?? "10.1016/S0140-6736(20)31180-6";
  const report = await get(id);
  return <ResultView report={report} />;
}
