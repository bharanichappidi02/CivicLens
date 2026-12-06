import { z } from "zod";
import type { ReportCategory } from "./fields";

export const severityLevels = ["low", "medium", "high"] as const;

export const severityLabels = {
  low: "Low",
  medium: "Medium",
  high: "High",
} as const;

const aiCategories = ["pothole", "garbage", "broken_streetlight", "water_leakage", "unknown"] as const;

export const findingSchema = z.object({
  category: z.enum(aiCategories),
  description: z.string().trim().min(10).max(500),
  confidence: z.number().min(0).max(1),
  visual_evidence: z.array(z.string().trim().min(1).max(180)).max(5),
  severity: z.enum(severityLevels),
  severity_reason: z.string().trim().min(1).max(500),
}).strict();

export type Finding = z.infer<typeof findingSchema>;

export const analysisResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("completed"), findings: findingSchema, receipt: z.string() }),
  z.object({ status: z.literal("failed"), error: z.string(), receipt: z.string().optional(), retryable: z.boolean().optional() }),
]);

export type AnalysisResult = z.infer<typeof analysisResultSchema>;

export function suggestedReportCategory(category: Finding["category"]): ReportCategory | undefined {
  if (category === "unknown") return undefined;
  return category === "garbage" ? "garbage_accumulation" : category;
}
