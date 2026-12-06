import { createClient } from "@supabase/supabase-js";
import { Map, PieChart } from "lucide-react";
import { notFound } from "next/navigation";
import { IssueDensity } from "@/components/public/issue-density";
import { WardScorecards } from "@/components/public/ward-scorecards";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { demoEntryUrl } from "@/lib/demo/config";
import { heatmapPeriod } from "@/lib/public/heatmap-period";
import { heatmapSchema, impactCategory, wardSnapshotSchema } from "@/lib/public/ward-snapshot";
import { reportCategories } from "@/lib/reports/fields";
import { getSupabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/lib/supabase/database.types";
import { supabaseFetch } from "@/lib/supabase/network";

export const dynamic = "force-dynamic";
export const metadata = { title: "Civic impact | CivicLens" };

const monthFormat = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const filterStyle = "mt-1 block w-full rounded-lg border border-border bg-card px-3 py-2";
const messageStyle = "rounded-xl border border-border bg-card p-5";

function closedMonth() {
  const parts = new Intl.DateTimeFormat("en-IN", { year: "numeric", month: "2-digit", timeZone: "Asia/Kolkata" }).formatToParts(new Date());
  const year = Number(parts.find(({ type }) => type === "year")?.value);
  const month = Number(parts.find(({ type }) => type === "month")?.value);
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
}

export default async function WardsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (process.env.CIVICLENS_PUBLIC_WARDS !== "true") notFound();
  const query = await searchParams;
  const latest = closedMonth();
  const first = query.from ?? latest;
  const last = query.to ?? latest;
  const period = typeof first === "string" && typeof last === "string" && last <= latest ? heatmapPeriod(first, last) : null;
  const category = impactCategory.safeParse(query.category ?? "pothole");
  const config = getSupabaseConfig();
  const supabase = config && createClient<Database>(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => (supabaseFetch ?? fetch)(input, { ...init, cache: "no-store" }) },
  });
  const [wardResult, mapResult] = await Promise.all([
    supabase ? supabase.rpc("get_public_ward_impact") : null,
    supabase && period && category.success
      ? supabase.rpc("get_public_issue_heatmap", { ...period, issue_category: category.data }) : null,
  ]);
  const snapshot = wardResult?.data ? wardSnapshotSchema.safeParse(wardResult.data).data : undefined;
  const heatmap = mapResult?.data ? heatmapSchema.safeParse(mapResult.data).data : undefined;
  const demo = demoEntryUrl();

  return <>
    <SiteHeader />
    <main id="main" tabIndex={-1} className="mx-auto max-w-7xl space-y-10 px-5 py-8 sm:px-8 sm:py-12">
      <header className="flex flex-wrap items-end justify-between gap-5 rounded-2xl bg-[#13343b] p-6 text-white sm:p-9">
        <div>
          <h1 className="font-serif text-4xl tracking-tight sm:text-6xl">Civic impact</h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-teal-50 sm:text-base">
            Explore published issue density and accountability measures from CivicLens.
          </p>
        </div>
        {demo && <a href={demo} referrerPolicy="no-referrer" className={buttonVariants({ variant: "outline" })}>Try Demo Mode</a>}
      </header>
      <section aria-labelledby="density" className="space-y-4">
        <h2 id="density" className="flex items-center gap-2 font-serif text-3xl"><Map size={23} aria-hidden="true" /> Civic issue heatmap</h2>
        <form method="get" action="/wards#density" className="grid items-end gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_auto]">
          <label className="text-sm font-medium">Issue category
            <select name="category" className={filterStyle} defaultValue={category.data ?? "pothole"}>
              {Object.entries(reportCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">From month
            <input type="month" name="from" required max={latest} defaultValue={period ? String(first) : latest} className={filterStyle} />
          </label>
          <label className="text-sm font-medium">Through month
            <input type="month" name="to" required max={latest} defaultValue={period ? String(last) : latest} className={filterStyle} />
          </label>
          <button type="submit" className={buttonVariants()}>Apply filters</button>
        </form>
        {!period || !category.success ? <p className={messageStyle} role="alert">Choose a category and a range of up to 12 closed months.</p>
          : !heatmap ? <p className={messageStyle} role="status">The heatmap is temporarily unavailable.</p>
          : !heatmap.month_count ? <p className={messageStyle}>There are no published heatmap releases in this period.</p>
          : !heatmap.cells.length ? <p className={messageStyle}>No cells meet the publication threshold for this category and period.</p>
          : <IssueDensity cells={heatmap.cells} />}
        {heatmap && heatmap.month_count > 0 && <p className="text-sm text-muted-foreground">Based on {heatmap.month_count} published {heatmap.month_count === 1 ? "month" : "months"} in the selected range.</p>}
        <p className="text-sm text-muted-foreground">
          Counts group duplicate submissions into shared issues. Each grid cell covers roughly 2 km across near Bengaluru. Each published month and category must contain at least five issues in a cell. Multi-month figures sum the lower bounds for published cells.
        </p>
      </section>
      <section aria-labelledby="ward-impact" className="space-y-4 border-t border-border pt-7">
        <header>
          <h2 id="ward-impact" className="flex items-center gap-2 font-serif text-3xl"><PieChart size={23} aria-hidden="true" /> Bengaluru ward impact</h2>
          {snapshot && <p className="mt-2 text-muted-foreground">
            {monthFormat.format(new Date(snapshot.month_start))} · Published {dateFormat.format(new Date(snapshot.published_at))} IST
          </p>}
        </header>
        {snapshot ? <>
          <WardScorecards wards={snapshot.wards} />
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>The issue cohort covers shared issues opened during the reporting month. Resolved and open counts reflect month-end. Average resolution time uses independently verified issues. SLA breach percentage uses issues with an eligible verification deadline during the month.</p>
            <p>Counts and percentages appear in bands. A dash indicates an unavailable or suppressed metric. Coverage reflects CivicLens routing verification and approved public boundary reuse.</p>
            <p>Boundary version <code>{snapshot.boundary_version.slice(0, 12)}</code> · {snapshot.attribution} · <a className="underline" href={snapshot.boundary_source}>Boundary source</a></p>
          </div>
        </> : <p className={messageStyle} role="status">
          {wardResult && !wardResult.error && wardResult.data === null
            ? "No public ward scorecards have been published. Ward coverage requires verified routing and approved boundary reuse."
            : "Ward scorecards are temporarily unavailable."}
        </p>}
      </section>
    </main>
  </>;
}
