import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { findingSchema, type Finding } from "./intelligence";

const resultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("completed"), findings: findingSchema }),
  z.object({ status: z.literal("failed") }),
]);
const receiptSchema = z.object({
  version: z.literal(1),
  owner: z.string().uuid(),
  photoHash: z.string().regex(/^[a-f0-9]{64}$/),
  expiresAt: z.number().int(),
  result: resultSchema,
});

export function photoHash(bytes: ArrayBuffer | Uint8Array) {
  return createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
}

export function getAnalysisSigningKey() {
  const key = process.env.CIVICLENS_ANALYSIS_SIGNING_KEY?.trim();
  return key && key.length >= 32 ? key : undefined;
}

function sign(payload: string, key: string) {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

export function issueAnalysisReceipt(
  key: string,
  owner: string,
  hash: string,
  result: { status: "completed"; findings: Finding } | { status: "failed" },
) {
  const payload = Buffer.from(JSON.stringify({
    version: 1, owner, photoHash: hash, expiresAt: Date.now() + 2 * 60 * 60 * 1000, result,
  })).toString("base64url");
  return `${payload}.${sign(payload, key)}`;
}

export function verifyAnalysisReceipt(key: string, receipt: string, owner: string, hash: string) {
  if (receipt.length > 12000 || !/^[\w-]+\.[\w-]{43}$/.test(receipt)) return null;
  const [payload, signature] = receipt.split(".");
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(payload, key)))) return null;

  try {
    const parsed = receiptSchema.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    if (!parsed.success || parsed.data.owner !== owner || parsed.data.photoHash !== hash || parsed.data.expiresAt < Date.now()) {
      return null;
    }
    return parsed.data.result;
  } catch {
    return null;
  }
}
