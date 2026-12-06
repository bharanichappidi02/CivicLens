import { z } from "zod";
import { getAdminAccess } from "@/lib/admin/access";
import { answerQuestion, explainAggregate } from "@/lib/admin/assistant";
import { dateRange, getMetrics } from "@/lib/admin/data";
import { civicRequestUnavailable, withCivicRequest } from "@/lib/security/civic-request";
import { readBoundedJson } from "@/lib/security/request-body.mjs";

const querySchema = z.object({ question: z.string().trim().min(1).max(250), dates: dateRange });
const headers = { "Cache-Control": "private, no-store" };
function reply(body: object, status = 200) {
  return Response.json(body, { status, headers });
}

export async function POST(request: Request) {
  const access = await getAdminAccess();
  if (access.status !== 200) return reply({ error: "Administrator access is required." }, access.status);
  if (request.headers.get("sec-fetch-site") === "cross-site" || request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return reply({ error: "Expected a same-site JSON request." }, 415);
  }

  const parsed = querySchema.safeParse(await readBoundedJson(request));
  if (!parsed.success) return reply({ error: "Use a question of up to 250 characters and a valid date range of up to 366 days." }, 400);

  return withCivicRequest(access.userId, "admin-assistant", async () => {
    try {
      const metrics = await getMetrics(access.supabase, parsed.data.dates);
      const result = answerQuestion(parsed.data.question.toLowerCase(), metrics);
      if (!result) return reply({ error: "Ask about report categories, unresolved areas, unresolved high-severity reports, or the oldest open reports." }, 422);
      const { answer, aggregate, explanations } = result;
      const explanation = metrics.total ? await explainAggregate(aggregate, explanations) : undefined;
      return reply({ ...answer, explanation });
    } catch {
      return reply({ error: "Live report figures are temporarily unavailable." }, 503);
    }
  }, civicRequestUnavailable);
}
