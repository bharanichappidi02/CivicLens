import Link from "next/link";
import { filterValues, label, type Query } from "@/lib/admin/data";
import { reportCategories, reportStatusLabels } from "@/lib/reports/fields";

export const panel = "rounded-xl border border-border bg-card p-5 shadow-sm";
export const input = "w-full rounded-lg border border-border bg-white px-3 py-2 text-sm";
export const button = "rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-[#235462]";

export function Heading({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><p className="mb-2 text-sm font-semibold text-[#31635f]">Live CivicLens data</p><h1 className="text-3xl font-bold tracking-tight">{title}</h1><p className="mt-2 text-sm text-muted-foreground">{children}</p></div>;
}

export function ReportFilters({ query, path }: { query: Query; path: string }) {
  const values = filterValues(query);
  return (
    <form action={path} className={panel + " flex flex-wrap items-end gap-3"}>
      <label className="min-w-40 flex-1 text-sm font-medium">Search
        <input className={input} name="q" type="search" placeholder="Description or location" defaultValue={values.q} maxLength={100} />
      </label>
      {[
        ["category", "Category", Object.keys(reportCategories)],
        ["severity", "Severity", ["low", "medium", "high"]],
        ["status", "Status", Object.keys(reportStatusLabels)],
      ].map(([name, title, options]) => {
        const key = name as "category" | "severity" | "status";
        return <label key={key} className="min-w-32 flex-1 text-sm font-medium">{title}
          <select className={input} name={key} defaultValue={values[key] ?? ""}>
            <option value="">All</option>
            {(options as string[]).map((value) => <option key={value} value={value}>{label(value)}</option>)}
          </select>
        </label>;
      })}
      <button className={button}>Apply filters</button>
      <Link href={path} className="px-2 py-2 text-sm underline">Reset</Link>
    </form>
  );
}

export function Pagination({ path, query, page, count, size }: { path: string; query: Query; page: number; count: number; size: number }) {
  const pages = Math.max(1, Math.ceil(count / size));
  function href(target: number) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) if (typeof value === "string") params.set(key, value);
    params.set("page", String(target));
    return path + "?" + params.toString();
  }
  return <nav aria-label="Report pages" className="flex flex-wrap items-center gap-4 text-sm">
    <span>{count.toLocaleString()} reports · Page {page} of {pages}</span>
    {page > 1 && <Link className="underline" href={href(Math.min(page - 1, pages))}>Previous</Link>}
    {page < pages && <Link className="underline" href={href(page + 1)}>Next</Link>}
  </nav>;
}

export function ReportTable({ reports }: { reports: { id: string; category: string; location_text: string; status: string; severity: string | null; created_at: string }[] }) {
  if (!reports.length) return <p className="py-4 text-muted-foreground">No reports match these filters.</p>;
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm">
    <thead className="border-b border-border text-muted-foreground"><tr>{["Category", "Location", "Severity", "Status", "Submitted (UTC)"].map((name) => <th scope="col" key={name} className="px-3 py-3 font-medium">{name}</th>)}</tr></thead>
    <tbody>{reports.map((report) => <tr key={report.id} className="border-b border-border last:border-0">
      <td className="px-3 py-4"><Link className="font-semibold text-primary underline underline-offset-4" href={"/admin/reports/" + report.id}>{label(report.category)}</Link></td>
      <td className="min-w-36 px-3 py-4">{report.location_text}</td>
      <td className={"px-3 py-4 " + (report.severity === "high" ? "font-semibold text-red-800" : "")}>{label(report.severity ?? "unrated")}</td>
      <td className="px-3 py-4"><span className="whitespace-nowrap rounded-full bg-muted px-2.5 py-1">{label(report.status)}</span></td>
      <td className="whitespace-nowrap px-3 py-4"><time dateTime={report.created_at}>{report.created_at.slice(0, 10)}</time></td>
    </tr>)}</tbody>
  </table></div>;
}
