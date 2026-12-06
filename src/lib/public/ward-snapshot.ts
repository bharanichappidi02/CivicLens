import { z } from "zod";
import { reportCategories, type ReportCategory } from "@/lib/reports/fields";

const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const band = z.enum(["5–9", "10–19", "20–49", "50+"]);
const rate = z.enum(["0–24%", "25–49%", "50–74%", "75–100%"]);
export const impactCategory = z.custom<ReportCategory>((value) => typeof value === "string" && Object.hasOwn(reportCategories, value));

export const wardSnapshotSchema = z.object({
  month_start: z.iso.date(),
  boundary_version: z.string().regex(/^[0-9a-f]{64}$/),
  boundary_source: z.url().refine((url) => url.startsWith("https://")),
  attribution: z.string().min(1),
  generated_at: z.iso.datetime({ offset: true }),
  published_at: z.iso.datetime({ offset: true }),
  wards: z.array(z.object({
    corporation_code: z.string(), ward_number: z.string(), ward_name: z.string(),
    coverage: z.enum(["covered", "unavailable"]),
    issue_volume: z.union([band, z.literal("zero"), z.literal("suppressed")]).nullable(),
    verification_rate: rate.nullable(),
    sla_rate: rate.nullable(),
    sla_volume: band.nullable(),
    resolved_volume: band.nullable().optional(),
    open_volume: band.nullable().optional(),
    resolution_time: z.enum(["Under 1 day", "1–6 days", "7–29 days", "30+ days"]).nullable().optional(),
    sla_breach_rate: rate.nullable().optional(),
    recurring_categories: z.array(impactCategory).optional(),
    boundary: z.object({
      type: z.literal("MultiPolygon"),
      coordinates: z.array(z.array(z.array(position).min(4)).min(1)).min(1),
    }),
  })).max(2000),
});

export type PublicWard = z.infer<typeof wardSnapshotSchema>["wards"][number];

export const heatmapSchema = z.object({
  month_count: z.number().int().min(0).max(12),
  cells: z.array(z.object({
    month: z.iso.date(),
    x: z.number().int().min(-9000).max(8999),
    y: z.number().int().min(-4500).max(4499),
    volume: band,
  })),
});
export type HeatmapCell = z.infer<typeof heatmapSchema>["cells"][number];

export const wardVolumeStyles = {
  "50+": { label: "50+ issues", color: "#573049" },
  "20–49": { label: "20–49 issues", color: "#9e4147" },
  "10–19": { label: "10–19 issues", color: "#ce6d43" },
  "5–9": { label: "5–9 issues", color: "#e6a44c" },
  zero: { label: "0 issues", color: "#d9e7de" },
  suppressed: { label: "Suppressed", color: "#8d9cab" },
  unavailable: { label: "Outside reporting coverage", color: "#e1e3e3" },
} as const;

export function wardVolume(ward: PublicWard) {
  return wardVolumeStyles[ward.issue_volume ?? "unavailable"];
}
