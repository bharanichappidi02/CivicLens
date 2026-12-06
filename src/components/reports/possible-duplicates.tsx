"use client";

import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import { parseCoordinates } from "@/lib/reports/coordinates";

export function PossibleDuplicates({ category, latitude, longitude }: { category: string; latitude: string; longitude: string }) {
  const coordinates = parseCoordinates(latitude, longitude);
  const query = coordinates && category ? JSON.stringify({ category, ...coordinates }) : null;
  const [settled, setSettled] = useState<{ query: string; nearby?: boolean; error?: string }>();
  const result = settled?.query === query ? settled : undefined;

  useEffect(() => {
    if (!query) return;
    const selectedQuery = query;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/reports/duplicates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: selectedQuery,
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Lookup failed");
        const { nearby } = await response.json() as { nearby: boolean };
        if (!controller.signal.aborted) setSettled({ query: selectedQuery, nearby });
      } catch {
        if (!controller.signal.aborted) {
          setSettled({ query: selectedQuery, error: "Nearby reports couldn’t be checked. You can still submit your report." });
        }
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);

  if (!query) return null;

  return (
    <section aria-labelledby="duplicates-title" className="grid gap-3 rounded-xl border border-border bg-muted/40 p-4">
      <h2 id="duplicates-title" className="flex items-center gap-2 font-bold">
        <MapPin aria-hidden="true" size={18} /> Possible duplicate reports
      </h2>
      {!result && <p role="status" className="text-sm text-muted-foreground">Checking nearby reports…</p>}
      {result?.error && <p role="status" className="text-sm text-muted-foreground">{result.error}</p>}
      {result?.nearby === false && <p role="status" className="text-sm text-muted-foreground">No recent reports in this category were found nearby.</p>}
      {result?.nearby && <p role="status" className="text-sm text-muted-foreground">
        A recent report in this category may describe the same issue. If you’re reporting a distinct issue, continue with your submission.
      </p>}
    </section>
  );
}
