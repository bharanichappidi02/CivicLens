import { requireAdmin } from "@/lib/admin/access";
import { getReports, label, type Query } from "@/lib/admin/data";
import { Heading, Pagination, panel, ReportFilters } from "@/components/admin/workspace";
import { ReportMap } from "@/components/admin/report-map";

export default async function MapPage({ searchParams }: { searchParams: Promise<Query> }) {
  const supabase = await requireAdmin();
  const query = await searchParams;
  const results = await getReports(supabase, query, 100);
  const points = results.reports.flatMap((report) => report.latitude === null || report.longitude === null ? [] : [{
    id: report.id, latitude: report.latitude, longitude: report.longitude,
    category: label(report.category), severity: label(report.severity ?? "unrated"),
    status: label(report.status), location: report.location_text,
  }]);
  return <>
    <Heading title="Civic issue map">Explore locations supplied with reports. Use the filters to narrow the map.</Heading>
    <ReportFilters path="/admin/map" query={query} />
    <section className={panel} aria-label="Report map">
      <p className="mb-3 text-sm text-muted-foreground">{points.length} mapped on this page · {results.reports.length - points.length} without coordinates</p>
      {points.length ? <ReportMap points={points} /> : <p>No reports on this page have coordinates.</p>}
    </section>
    <Pagination path="/admin/map" query={query} {...results} />
  </>;
}
