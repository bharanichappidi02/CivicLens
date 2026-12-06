import sharp from "sharp";

const supportedFormats = new Set(["jpeg", "png", "webp"]);

/** @param {Buffer} original */
export async function reencodePhoto(original) {
  try {
    const image = sharp(original, { limitInputPixels: 40_000_000, failOn: "error" });
    const metadata = await image.metadata();
    if (!supportedFormats.has(metadata.format) || (metadata.pages ?? 1) > 1) return null;
    // Sharp drops source metadata by default. Apply orientation before discarding it.
    return await image.rotate().resize({
      width: 2048, height: 2048, fit: "inside", withoutEnlargement: true,
    }).flatten({ background: "white" }).jpeg({ quality: 85 }).toBuffer();
  } catch {
    return null;
  }
}

/**
 * @param {Buffer} original
 * @param {number} maxBytes
 * @param {(photo: Buffer) => Promise<boolean>} upload
 */
export async function storeSanitizedReportPhoto(original, maxBytes, upload) {
  if (!original.byteLength || original.byteLength > maxBytes) return "invalid";
  const photo = await reencodePhoto(original);
  if (!photo || photo.byteLength > maxBytes) return "invalid";
  try {
    return await upload(photo) ? "uploaded" : "unavailable";
  } catch {
    return "unavailable";
  }
}
