import "server-only";

export function getPhotoAnalysisProvider() {
  return process.env.PHOTO_ANALYSIS_PROVIDER === "gemini" ? "gemini" : "openai";
}
