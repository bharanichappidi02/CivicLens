import { z } from "zod";
import { findingSchema } from "./intelligence";

export const evidenceSignals = [
  "road_surface_damage",
  "road_mostly_blocked",
  "garbage_overflow",
  "pedestrian_path_blocked",
  "streetlight_fixture_damaged",
  "exposed_wiring",
  "leaning_pole",
  "water_accumulation",
  "travel_path_flooded",
] as const;

const evidenceSignalSchema = z.enum(evidenceSignals);
type EvidenceSignal = z.infer<typeof evidenceSignalSchema>;

const rules = {
  pothole: {
    high: { road_mostly_blocked: "The damage appears to block most of the visible road." },
    medium: { road_surface_damage: "The photo shows road surface damage in the travel path." },
  },
  garbage: {
    high: { pedestrian_path_blocked: "Waste appears to block the visible pedestrian path." },
    medium: { garbage_overflow: "Visible waste spills beyond the container or collection area." },
  },
  broken_streetlight: {
    high: {
      exposed_wiring: "Exposed wiring is visible. The image cannot show whether it is energized.",
      leaning_pole: "The pole appears to lean. The image cannot establish whether it is stable.",
    },
    medium: { streetlight_fixture_damaged: "Visible damage to the streetlight fixture warrants review." },
  },
  water_leakage: {
    high: { travel_path_flooded: "Water appears to cover the visible travel path." },
    medium: { water_accumulation: "There is visible water accumulation near the reported issue." },
  },
} satisfies Record<string, Record<"high" | "medium", Partial<Record<EvidenceSignal, string>>>>;

export const modelFindingSchema = findingSchema.extend({
  evidence_signals: z.array(evidenceSignalSchema).max(evidenceSignals.length),
});

export function applySeverityRules(input: z.infer<typeof modelFindingSchema>) {
  const { evidence_signals, ...finding } = input;
  const low = (reason: string) => ({ ...finding, severity: "low" as const, severity_reason: reason });

  if (finding.category === "unknown" || finding.confidence < 0.6 || !finding.visual_evidence.length) {
    return low("There isn’t enough clear visual evidence to recommend a higher priority. The issue may still need attention.");
  }

  const categoryRules = rules[finding.category];
  function match(level: "high" | "medium") {
    return Object.entries(categoryRules[level]).find(([signal]) =>
      evidence_signals.includes(signal as EvidenceSignal),
    )?.[1];
  }

  const high = match("high");
  if (high && finding.confidence >= 0.8) {
    return { ...finding, severity: "high" as const, severity_reason: high };
  }
  const medium = match("medium");
  if (high) return { ...finding, severity: "medium" as const, severity_reason: `${high} The image is too uncertain for a high recommendation.` };
  if (medium) return { ...finding, severity: "medium" as const, severity_reason: medium };

  return low("The photo does not show the category-specific evidence required for a higher recommendation.");
}
