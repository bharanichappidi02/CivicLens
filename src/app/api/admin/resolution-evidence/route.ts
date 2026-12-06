import { z } from "zod";
import { getAdminAccess } from "@/lib/admin/access";
import { maxPhotoBytes, reportImageBucket } from "@/lib/reports/fields";
import { sanitizeReportPhoto } from "@/lib/reports/read-analysis-photo";
import { withCivicRequest } from "@/lib/security/civic-request";

const noStore = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const requestFields = z.object({ issue: z.uuid(), attempt: z.uuid(), side: z.enum(["before", "after"]) });

export async function GET(request: Request) {
  const access = await getAdminAccess();
  if (access.status !== 200) return new Response(null, { status: access.status, headers: noStore });
  if (process.env.CIVICLENS_ISSUE_TRIAGE !== "true") return new Response(null, { status: 404, headers: noStore });
  const query = new URL(request.url).searchParams;
  const parsed = requestFields.safeParse({ issue: query.get("issue"), attempt: query.get("attempt"), side: query.get("side") });
  if (!parsed.success) return new Response(null, { status: 400, headers: noStore });
  return withCivicRequest(access.userId, "resolution-read", () => readEvidence(access.supabase, parsed.data),
    (status) => new Response(null, { status, headers: status === 429 ? { ...noStore, "Retry-After": "60" } : noStore }));
}

async function readEvidence(
  supabase: Extract<Awaited<ReturnType<typeof getAdminAccess>>, { status: 200 }>["supabase"],
  { issue, attempt, side }: z.infer<typeof requestFields>,
) {
  const evidence = await supabase.rpc("admin_get_issue_resolutions", { target_issue: issue })
    .abortSignal(AbortSignal.timeout(8000));
  if (evidence.error) return new Response(null, { status: 503, headers: noStore });
  const entry = evidence.data.find(({ id }) => id === attempt);
  if (!entry) return new Response(null, { status: 404, headers: noStore });

  const before = side === "before";
  const { data } = await supabase.storage.from(before ? reportImageBucket : "resolution-evidence")
    .download(before ? entry.before_path : entry.after_path);
  const photo = data && data.size <= maxPhotoBytes && await sanitizeReportPhoto(Buffer.from(await data.arrayBuffer()));
  if (!photo) return new Response(null, { status: 404, headers: noStore });
  return new Response(Uint8Array.from(photo), { headers: { ...noStore, "Content-Type": "image/jpeg" } });
}
