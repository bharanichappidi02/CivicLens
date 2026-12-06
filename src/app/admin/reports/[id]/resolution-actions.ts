"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/access";
import { photoHash } from "@/lib/reports/analysis-receipt";
import { maxPhotoBytes, reportImageBucket } from "@/lib/reports/fields";
import { sanitizeReportPhoto } from "@/lib/reports/read-analysis-photo";
import { withCivicRequest } from "@/lib/security/civic-request";

const evidenceBucket = "resolution-evidence";
const identifiers = z.object({ report: z.uuid(), issue: z.uuid(), attempt: z.uuid() });
const gpsReading = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().positive(),
});

function resolutionLocation(form: FormData) {
  const reason = form.get("manual_reason");
  const reading = form.get("gps_reading");
  if (form.get("gps_consent") === "yes" && typeof reading === "string" && reason === null) {
    try {
      const result = gpsReading.safeParse(JSON.parse(reading));
      if (result.success) return {
        gps_consent: true, latitude: result.data.latitude, longitude: result.data.longitude,
        accuracy_meters: result.data.accuracy, manual_reason: null,
      };
    } catch {
      return null;
    }
  }
  if (reading === null && form.get("gps_consent") === null) {
    const result = z.string().trim().min(1).max(2000).safeParse(reason);
    if (result.success) return {
      gps_consent: false, latitude: null, longitude: null, accuracy_meters: null, manual_reason: result.data,
    };
  }
  return null;
}

export async function submitResolution(report: string, issue: string, attempt: string, form: FormData) {
  const supabase = await requireAdmin();
  if (process.env.CIVICLENS_ISSUE_TRIAGE !== "true" || !identifiers.safeParse({ report, issue, attempt }).success) return;
  const location = "/admin/reports/" + report;
  const description = z.string().trim().min(1).max(2000).safeParse(form.get("details"));
  const after = form.get("after");
  const verification = resolutionLocation(form);
  if (!verification) redirect(location + "?resolution=location-required");
  if (!description.success || !(after instanceof File) || !after.size || after.size > maxPhotoBytes) {
    redirect(location + "?resolution=invalid");
  }
  const identity = await supabase.auth.getClaims();
  const actor = identity.data?.claims.sub;
  if (!actor) redirect(location + "?resolution=invalid");

  return withCivicRequest<void>(actor, "resolution-submit", async () => {
    const [link, beforeReport] = await Promise.all([
      supabase.rpc("admin_get_report_issue", { target_report: report }),
      supabase.from("reports").select("image_path").eq("id", report).maybeSingle(),
    ]);
    if (link.data !== issue || !beforeReport.data?.image_path) redirect(location + "?resolution=invalid");

    const before = await supabase.storage.from(reportImageBucket).download(beforeReport.data.image_path);
    if (!before.data || before.data.size > maxPhotoBytes) redirect(location + "?resolution=unavailable");
    const [beforePhoto, afterPhoto] = await Promise.all([
      before.data.arrayBuffer().then((bytes) => sanitizeReportPhoto(Buffer.from(bytes))),
      after.arrayBuffer().then((bytes) => sanitizeReportPhoto(Buffer.from(bytes))),
    ]);
    if (!beforePhoto || !afterPhoto) redirect(location + "?resolution=invalid");
    const beforeDigest = photoHash(beforePhoto);
    const afterDigest = photoHash(afterPhoto);
    if (beforeDigest === afterDigest) redirect(location + "?resolution=duplicate");

    const bucket = supabase.storage.from(evidenceBucket);
    const path = actor + "/" + attempt + ".jpg";
    const uploaded = await bucket.upload(path, Uint8Array.from(afterPhoto), { contentType: "image/jpeg", upsert: false });
    if (uploaded.error) {
      const existing = await bucket.download(path);
      if (!existing.data || photoHash(await existing.data.arrayBuffer()) !== afterDigest) {
        redirect(location + "?resolution=unavailable");
      }
    }

    const saved = await supabase.rpc("admin_submit_issue_resolution", {
      target_issue: issue, attempt, source_report: report, repair_details: description.data,
      before_digest: beforeDigest, after_digest: afterDigest, ...verification,
    });
    if (!saved.error) redirect(location + "?resolution=saved");
    // A SQLSTATE confirms rejection. An ambiguous response may have committed.
    if (/^[A-Z0-9]{5}$/.test(saved.error.code)) await bucket.remove([path]);
    const locationErrors: Record<string, string> = {
      "Resolution GPS accuracy is insufficient": "gps-accuracy",
      "Original issue coordinates are unavailable": "gps-unavailable",
      "Resolution GPS is outside the permitted radius": "gps-distance",
    };
    const feedback = saved.error.code === "23505" ? "duplicate"
      : locationErrors[saved.error.message] ?? "unavailable";
    redirect(location + "?resolution=" + feedback);
  }, (status) => redirect(location + (status === 429 ? "?resolution=busy" : "?resolution=unavailable")));
}

export async function reviewResolution(report: string, issue: string, attempt: string, form: FormData) {
  const supabase = await requireAdmin();
  if (process.env.CIVICLENS_ISSUE_TRIAGE !== "true" || !identifiers.safeParse({ report, issue, attempt }).success) return;
  const location = "/admin/reports/" + report;
  const decision = z.object({ outcome: z.enum(["verified", "rejected"]), reason: z.string().trim().min(1).max(2000) })
    .safeParse({ outcome: form.get("outcome"), reason: form.get("reason") });
  const link = await supabase.rpc("admin_get_report_issue", { target_report: report });
  if (!decision.success || link.data !== issue) redirect(location + "?resolution=invalid");

  const result = await supabase.rpc("admin_review_issue_resolution", {
    target_issue: issue, attempt, outcome: decision.data.outcome, reason: decision.data.reason,
  });
  redirect(location + (result.error ? "?resolution=unavailable" : "?resolution=reviewed"));
}
