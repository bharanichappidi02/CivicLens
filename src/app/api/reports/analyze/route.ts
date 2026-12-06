import { getCitizen } from "@/lib/auth/session";
import { getAnalysisSigningKey, issueAnalysisReceipt, photoHash } from "@/lib/reports/analysis-receipt";
import { readAnalysisPhoto } from "@/lib/reports/read-analysis-photo";
import { analyzeReportPhoto, GeminiRequestError } from "@/lib/reports/vision";
import { getPhotoAnalysisProvider } from "@/lib/reports/vision-config";
import { civicRequestUnavailable, withCivicRequest } from "@/lib/security/civic-request";

export const runtime = "nodejs";

function reply(payload: object, status: number) {
  return Response.json(payload, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const citizen = await getCitizen();
  if (!citizen) return reply({ status: "failed", error: "Sign in to analyze a photo." }, 401);

  const key = getAnalysisSigningKey();
  if (!key) return reply({ status: "failed", error: "Photo analysis is unavailable. You can still submit your report." }, 503);

  const provider = getPhotoAnalysisProvider();
  if (provider === "gemini" && request.headers.get("x-civiclens-vision-provider") !== provider) {
    return reply({ status: "failed", error: "The analysis provider changed. Reload the form to review the photo-sharing option." }, 409);
  }

  return withCivicRequest(citizen.userId, "photo-analysis",
    () => analyze(request, citizen.userId, key, provider),
    (status) => civicRequestUnavailable(status, {
      status: "failed",
      error: status === 429 ? "Photo analysis is busy. Try again shortly or submit manually." : "Photo analysis is temporarily unavailable.",
    }));
}

async function analyze(request: Request, userId: string, key: string, provider: ReturnType<typeof getPhotoAnalysisProvider>) {
  const photo = await readAnalysisPhoto(request).catch(() => null);
  if (!photo) return reply({
    status: "failed", error: "Replace this photo with a readable JPEG, PNG, or WebP image up to 5 MB.", retryable: false,
  }, 400);

  const hash = photoHash(photo.original);
  const failure = (error: string, status: number) => reply({
    status: "failed", error, receipt: issueAnalysisReceipt(key, userId, hash, { status: "failed" }),
  }, status);
  const apiKey = (provider === "gemini" ? process.env.GEMINI_API_KEY : process.env.OPENAI_API_KEY)?.trim();
  if (!apiKey) return failure("Photo analysis isn’t configured. You can still submit your report.", 503);

  try {
    const findings = await analyzeReportPhoto(apiKey, photo.sanitized, provider);
    const receipt = issueAnalysisReceipt(key, userId, hash, { status: "completed", findings });
    return reply({ status: "completed", findings, receipt }, 200);
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error("Report image analysis failed", { provider, name, status: error instanceof GeminiRequestError ? error.status : undefined });
    if (name === "APIConnectionTimeoutError" || name === "TimeoutError") return failure("Photo analysis timed out. Try again or submit manually.", 504);
    if (error instanceof GeminiRequestError && error.status === 429) {
      return failure("Gemini’s request limit has been reached. Try again later or submit manually.", 429);
    }
    return failure("We couldn’t analyze this photo. Try again or submit manually.", 502);
  }
}
