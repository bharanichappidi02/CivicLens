import { getCitizen } from "@/lib/auth/session";
import { parseCoordinates } from "@/lib/reports/coordinates";
import { reportCategories, type ReportCategory } from "@/lib/reports/fields";
import { civicRequestUnavailable, withCivicRequest } from "@/lib/security/civic-request";
import { readBoundedJson } from "@/lib/security/request-body.mjs";

export async function POST(request: Request) {
  const citizen = await getCitizen();
  if (!citizen) return Response.json({ error: "Sign in to check for nearby reports." }, { status: 401 });

  const body = await readBoundedJson(request);
  const coordinates = parseCoordinates(body?.latitude, body?.longitude);
  if (!coordinates || typeof body?.category !== "string" || !Object.hasOwn(reportCategories, body.category)) {
    return Response.json({ error: "Choose a category and enter valid coordinates." }, { status: 400 });
  }

  return withCivicRequest(citizen.userId, "duplicate-lookup", async (trusted) => {
    const { data, error } = await trusted.rpc("has_nearby_report", {
      issue_category: body.category as ReportCategory,
      issue_latitude: coordinates.latitude,
      issue_longitude: coordinates.longitude,
    }).abortSignal(AbortSignal.timeout(8000));
    if (error) {
      console.error("Duplicate lookup failed", error.code);
      return civicRequestUnavailable(503, { error: "Nearby reports couldn’t be checked. You can still submit your report." });
    }
    return Response.json({ nearby: data === true }, { headers: { "Cache-Control": "private, no-store" } });
  }, civicRequestUnavailable);
}
