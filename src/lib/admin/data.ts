import "server-only";

import { z } from "zod";
import { reportCategories, reportStatusLabels } from "@/lib/reports/fields";
import { requireAdmin } from "./access";

export type Query = Record<string, string | string[] | undefined>;
export const categories = z.enum(["pothole", "garbage_accumulation", "broken_streetlight", "water_leakage"]);
export const statuses = z.enum(["submitted", "in_review", "in_progress", "resolved"]);
export const severities = z.enum(["low", "medium", "high"]);

const dayMs = 86_400_000;
const date = z.iso.date();
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
export const dateRange = z.object({ from: date, to: date }).refine(({ from, to }) => {
  const span = Date.parse(to) - Date.parse(from);
  return from >= "0001-01-01" && to < "9999-12-31" && span >= 0 && span < 366 * dayMs;
});

export function getDates(query: Query) {
  if (!query.from && !query.to) {
    const now = Date.now();
    return { from: iso(now - 89 * dayMs), to: iso(now) };
  }
  return dateRange.parse({ from: query.from, to: query.to });
}

export const label = (value: string) =>
  reportCategories[value as keyof typeof reportCategories] ??
  reportStatusLabels[value as keyof typeof reportStatusLabels] ??
  value.replace(/^./, (first) => first.toUpperCase());

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const distribution = z.record(z.string(), count);
const metricsSchema = z.object({
  total: count, unresolved: count, high: count, resolved: count, urgent: count,
  categories: distribution, severities: distribution, statuses: distribution,
  weeks: z.record(date, count),
  hotspots: z.array(z.object({ lat: z.number(), lng: z.number(), count })),
  oldest: z.array(z.object({ id: z.uuid(), category: categories, created_at: z.iso.datetime({ offset: true }) })),
});

export async function getMetrics(supabase: Awaited<ReturnType<typeof requireAdmin>>, dates?: ReturnType<typeof getDates>) {
  const { data, error } = await supabase.rpc("admin_report_metrics", dates ? {
    since_date: dates.from, before_date: iso(Date.parse(dates.to) + dayMs),
  } : {});
  if (error) throw new Error("Civic analytics could not be loaded.");
  return metricsSchema.parse(data);
}

export function weeklySeries(metrics: z.infer<typeof metricsSchema>, dates: ReturnType<typeof getDates>) {
  const first = new Date(dates.from);
  first.setUTCDate(first.getUTCDate() - (first.getUTCDay() + 6) % 7);
  const weeks = [];
  for (let time = first.getTime(); time <= Date.parse(dates.to); time += 7 * dayMs) {
    const week = iso(time);
    weeks.push({ name: week, count: metrics.weeks[week] ?? 0 });
  }
  return weeks;
}

export function filterValues(query: Query) {
  return {
    category: categories.safeParse(query.category).data,
    severity: severities.safeParse(query.severity).data,
    status: statuses.safeParse(query.status).data,
    q: typeof query.q === "string" ? query.q.trim().slice(0, 100) : "",
  };
}

export async function getReports(supabase: Awaited<ReturnType<typeof requireAdmin>>, query: Query, size = 20) {
  const filters = filterValues(query);
  const page = z.coerce.number().int().min(1).max(100000).safeParse(query.page).data ?? 1;
  let request = supabase.from("reports")
    .select("id,category,status,severity,created_at,location_text,latitude,longitude", { count: "exact" });
  if (filters.category) request = request.eq("category", filters.category);
  if (filters.status) request = request.eq("status", filters.status);
  if (filters.severity) request = request.eq("severity", filters.severity);
  if (filters.q) {
    const pattern = filters.q.replace(/[\\%_]/g, "\\$&");
    // PostgREST also treats asterisks as LIKE wildcards.
    const term = pattern.replace(/\*/g, "\\*").replace(/[\\"]/g, "\\$&");
    request = request.or(`description.ilike."%${term}%",location_text.ilike."%${term}%"`);
  }
  const { data, error, count } = await request.order("created_at", { ascending: false })
    .order("id", { ascending: false }).range((page - 1) * size, page * size - 1);
  if (error || count === null) throw new Error("Reports could not be loaded.");
  return { reports: data, count, page, size };
}

