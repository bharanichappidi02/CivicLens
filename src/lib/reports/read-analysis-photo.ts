import "server-only";

import { isPhotoType, maxPhotoBytes } from "./fields";
import { reencodePhoto } from "./sanitize-photo.mjs";
import { readBoundedBytes } from "@/lib/security/request-body.mjs";

export async function readAnalysisPhoto(request: Request) {
  const declaredType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  if (!isPhotoType(declaredType) && declaredType !== "application/octet-stream") return null;
  const original = await readBoundedBytes(request, maxPhotoBytes);
  if (!original) return null;
  const sanitized = await sanitizeReportPhoto(original);
  return sanitized ? { original, sanitized } : null;
}

export function sanitizeReportPhoto(original: Buffer) {
  if (!original.byteLength || original.byteLength > maxPhotoBytes) return null;
  return reencodePhoto(original);
}
