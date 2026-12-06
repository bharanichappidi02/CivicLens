import { requireAdmin } from "@/lib/admin/access";
import { getDates, getMetrics, label, weeklySeries, type Query } from "@/lib/admin/data";
import { button, Heading, input, panel } from "@/components/admin/workspace";
import { ReportChart } from "@/components/admin/chart";
import { reportCategories, reportStatusLabels } from "@/lib/reports/fields";

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const supabase = await requireAdmin();
  const query = await searchParams;
  let dates = getDates({});
  let invalid = false;
  try { dates = getDates(query); } catch { invalid = true; }
  const metrics = invalid ? null : await getMetrics(supabase, dates);
  const series = (values: string[], counts: Record<string, number>) =>
    values.map((key) => ({ name: label(key), count: counts[key] ?? 0 }));

  return <>
    <Heading title="Civic analytics">Reports are grouped by submission date in UTC. Status and severity reflect the current record.</Heading>
    <form action="/admin/analytics" className={panel + " flex flex-wrap items-end gap-3"}>
      <label className="text-sm font-medium">From <input className={input} type="date" name="from" defaultValue={typeof query.from === "string" ? query.from : dates.from} required /></label>
      <label className="text-sm font-medium">Through <input className={input} type="date" name="to" defaultValue={typeof query.to === "string" ? query.to : dates.to} required /></label>
      <button className={button}>Apply date range</button>
    </form>
    {metrics ? <>
      <section className={panel}>
        <h2 className="font-semibold">Unresolved high-severity reports</h2>
        <p className="mt-2 text-3xl font-bold">{metrics.urgent.toLocaleString()}</p>
        <p className="mt-1 text-sm text-muted-foreground">Among {metrics.total.toLocaleString()} reports submitted between {dates.from} and {dates.to}.</p>
      </section>
      <div className="grid gap-5 lg:grid-cols-2">
        <ReportChart title="Reports by category" data={series(Object.keys(reportCategories), metrics.categories)} />
        <ReportChart title="Reports by severity" data={series(["low", "medium", "high", "unrated"], metrics.severities)} />
        <ReportChart title="Reports by status" data={series(Object.keys(reportStatusLabels), metrics.statuses)} />
        <ReportChart title="Weekly submissions" data={weeklySeries(metrics, dates)} trend />
      </div>
      <section className={panel}>
        <h2 className="text-lg font-semibold">Geographic hotspots</h2>
        <p className="my-2 text-sm text-muted-foreground">Top ten areas by unresolved reports with coordinates, grouped by latitude and longitude rounded to 0.01°.</p>
        {metrics.hotspots.length ? <table className="mt-3 w-full max-w-md text-left text-sm">
          <thead><tr><th scope="col">Latitude</th><th scope="col">Longitude</th><th scope="col">Unresolved</th></tr></thead>
          <tbody>{metrics.hotspots.map(({ lat, lng, count }) => <tr key={lat + "," + lng} className="border-t border-border">
            <td className="py-2">{lat.toFixed(2)}</td><td>{lng.toFixed(2)}</td><td>{count}</td>
          </tr>)}</tbody>
        </table> : <p>No unresolved reports with coordinates in this date range.</p>}
      </section>
    </> : <p role="alert" className="text-sm text-red-800">Choose a valid date range of 366 days or fewer.</p>}
  </>;
}
