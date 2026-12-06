import { requireAdmin } from "@/lib/admin/access";
import { getReports, type Query } from "@/lib/admin/data";
import { Heading, Pagination, panel, ReportFilters, ReportTable } from "@/components/admin/workspace";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const supabase = await requireAdmin();
  const query = await searchParams;
  const results = await getReports(supabase, query);
  return <>
    <Heading title="Reports">Search submissions and open a report to review its evidence and update its status.</Heading>
    <ReportFilters path="/admin/reports" query={query} />
    <section aria-label="Matching reports" className={panel}><ReportTable reports={results.reports} /></section>
    <Pagination path="/admin/reports" query={query} {...results} />
  </>;
}
