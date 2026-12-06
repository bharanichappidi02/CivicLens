"use server";

import { redirect } from "next/navigation";
import { requireCitizen } from "@/lib/auth/session";
import { getAnalysisSigningKey, photoHash, verifyAnalysisReceipt } from "@/lib/reports/analysis-receipt";
import { parseCoordinates } from "@/lib/reports/coordinates";
import { maxPhotoBytes, reportImageBucket, type ReportFormState } from "@/lib/reports/fields";
import { severityLevels } from "@/lib/reports/intelligence";
import { validateReport } from "@/lib/reports/validation";
import { withCivicRequest } from "@/lib/security/civic-request";
import { storeSanitizedReportPhoto } from "@/lib/reports/sanitize-photo.mjs";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const databaseError = "We couldn’t confirm your submission. Try again from this form.";

export async function submitReport(
  submissionKey: string,
  _previous: ReportFormState,
  formData: FormData,
): Promise<ReportFormState> {
  const { supabase, userId } = await requireCitizen();
  if (typeof submissionKey !== "string" || !uuidPattern.test(submissionKey)) return { error: databaseError };

  const parsed = await validateReport(formData);
  if (!parsed.ok) return { fields: parsed.fields };

  const latitude = formData.get("latitude");
  const longitude = formData.get("longitude");
  const coordinates = parseCoordinates(latitude, longitude);
  const accuracyInput = formData.get("locationAccuracy");
  const accuracy = typeof accuracyInput === "string" && accuracyInput.trim() ? Number(accuracyInput) : NaN;
  if ((latitude || longitude) && !coordinates) {
    return { fields: { coordinates: "Enter a valid latitude and longitude, or leave both fields empty." } };
  }
  const severityInput = formData.get("severity");
  const severity = severityLevels.find((level) => level === severityInput);
  if (severityInput && !severity) return { fields: { severity: "Choose a supported severity." } };

  return withCivicRequest<ReportFormState>(userId, "report-submit", async (trusted) => {
    const findSubmission = () => supabase.from("reports")
      .select("id, image_path")
      .eq("reporter_id", userId)
      .eq("submission_key", submissionKey)
      .abortSignal(AbortSignal.timeout(8000))
      .maybeSingle();

    const previous = await findSubmission();
    if (previous.data) redirect("/dashboard?submitted=1");
    if (previous.error) {
      console.error("Report lookup failed", previous.error.code);
      return { error: databaseError };
    }

    const bucket = trusted.storage.from(reportImageBucket);
    async function discardPhoto(path: string) {
      const result = await bucket.remove([path]).catch(() => null);
      if (!result?.data?.length || result.error) {
        console.error("Report photo cleanup could not be confirmed", result?.error?.name);
      }
    }

    const receipt = formData.get("analysisReceipt");
    const bytes = await parsed.photo?.file.arrayBuffer();
    const signingKey = getAnalysisSigningKey();
    const analysis = bytes && signingKey && typeof receipt === "string"
      ? verifyAnalysisReceipt(signingKey, receipt, userId, photoHash(bytes))
      : null;
    let imagePath: string | null = null;
    if (bytes) {
      const path = `${userId}/${crypto.randomUUID()}.jpg`;
      const result = await storeSanitizedReportPhoto(Buffer.from(bytes), maxPhotoBytes, async (photo) => {
        const { error } = await bucket.upload(path, Uint8Array.from(photo), { contentType: "image/jpeg", upsert: false });
        return !error;
      });
      if (result === "invalid") return { fields: { photo: "Choose a readable JPEG, PNG, or WebP photo within the size limits." } };
      if (result === "unavailable") {
        await discardPhoto(path);
        return { fields: { photo: "We couldn’t upload your photo. Try again or remove it and submit without a photo." } };
      }
      imagePath = path;
    }

    const submission = {
      category: parsed.category,
      description: parsed.description,
      location_text: parsed.location,
      image_path: imagePath,
      submission_key: submissionKey,
      ...coordinates,
      ...(coordinates && Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= 100000
        ? { location_accuracy_meters: accuracy } : {}),
      ...(severity && { severity }),
      ...(analysis && typeof receipt === "string" && {
        analysis_status: analysis.status,
        ai_findings: analysis.status === "completed" ? analysis.findings : null,
        analysis_receipt: receipt,
      }),
    };
    const result = await trusted.rpc("submit_trusted_report", { actor: userId, submission });
    if (!result.error) redirect("/dashboard?submitted=1");

    const saved = await findSubmission();
    if (saved.data) {
      if (imagePath && imagePath !== saved.data.image_path) await discardPhoto(imagePath);
      redirect("/dashboard?submitted=1");
    }

    // Only a database rejection confirms that this insert did not commit.
    if (imagePath && /^[0-9A-Z]{5}$/.test(result.error.code)) await discardPhoto(imagePath);
    console.error("Report insert failed", { code: result.error.code, status: result.status });
    return { error: databaseError };
  }, (status) => ({ error: status === 429 ? "Report submission is busy. Try again shortly from this form." : databaseError }));
}
