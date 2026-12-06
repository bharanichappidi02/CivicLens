import "server-only";

import { getTrustedSupabase } from "@/lib/supabase/trusted";

type Operation = "photo-analysis" | "location-search" | "reverse-geocoding" | "duplicate-lookup" |
  "report-submit" | "admin-assistant" | "resolution-read" | "resolution-submit";
type TrustedClient = NonNullable<ReturnType<typeof getTrustedSupabase>>;
type Unavailable = 429 | 503;

export async function withCivicRequest<T>(
  actor: string,
  operation: Operation,
  work: (trusted: TrustedClient) => Promise<T>,
  denied: (status: Unavailable) => T,
): Promise<T> {
  const trusted = getTrustedSupabase();
  if (!trusted) return denied(503);
  const acquired = await trusted.rpc("acquire_civic_request", { actor, operation_name: operation })
    .abortSignal(AbortSignal.timeout(5000));
  if (acquired.error) return denied(503);
  if (!acquired.data) return denied(429);

  try {
    return await work(trusted);
  } finally {
    // A lost release expires in the database.
    try {
      await trusted.rpc("release_civic_request", { lease: acquired.data }).abortSignal(AbortSignal.timeout(2000));
    } catch {
      console.error("Request lease release could not be confirmed");
    }
  }
}

export function civicRequestUnavailable(
  status: Unavailable,
  body: { error: string; status?: "failed" } = {
    error: status === 429 ? "Too many requests. Try again shortly." : "This service is temporarily unavailable.",
  },
) {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  if (status === 429) headers.set("Retry-After", "60");
  return Response.json(body, { status, headers });
}
