import Link from "next/link";
import { Activity, AlertTriangle, CheckCircle2, ClipboardList } from "lucide-react";
import { requireAdmin } from "@/lib/admin/access";
import { getMetrics, getReports, label, type Query } from "@/lib/admin/data";
import { Heading, panel, ReportFilters, ReportTable } from "@/components/admin/workspace";
import { reportCategories } from "@/lib/reports/fields";

export default async function AdminPage({ searchParams }: { searchParams: Promise<Query> }) {
  const supabase = await requireAdmin();
  const query = await searchParams;
  const [metrics, { reports }] = await Promise.all([getMetrics(supabase), getReports(supabase, { ...query, page: "1" }, 8)]);
  const cards = [
    { name: "Total reports", value: metrics.total, icon: ClipboardList },
    { name: "Unresolved", value: metrics.unresolved, icon: Activity },
    { name: "High severity", value: metrics.high, icon: AlertTriangle },
    { name: "Resolved", value: metrics.resolved, icon: CheckCircle2 },
  ];
  return <>
    <Heading title="Operations overview">All-time totals and category distribution. Filters apply to recent submissions.</Heading>
    <section aria-label="Report totals" className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {cards.map(({ name, value, icon: Icon }) => <div key={name} className={panel}>
        <Icon size={20} className="mb-3 text-[#31635f]" aria-hidden />
        <p className="text-sm text-muted-foreground">{name}</p><p className="text-3xl font-bold tabular-nums">{value.toLocaleString()}</p>
      </div>)}
    </section>
    <section className={panel}>
      <h2 className="mb-3 text-lg font-semibold">Category distribution</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Object.keys(reportCategories).map((key) => {
        const count = metrics.categories[key] ?? 0;
        return <div key={key}><div className="mb-1 flex justify-between gap-2 text-sm"><span>{label(key)}</span><strong>{count}</strong></div>
          <progress aria-label={label(key)} className="w-full accent-[#357873]" max={metrics.total || 1} value={count} /></div>;
      })}</div>
    </section>
    <ReportFilters path="/admin" query={query} />
    <section className={panel}><div className="mb-2 flex items-center justify-between gap-2"><h2 className="text-lg font-semibold">Recent submissions</h2>
      <Link className="text-sm font-medium underline" href="/admin/reports">View all reports</Link></div>
      <ReportTable reports={reports} />
    </section>
  </>;
}
