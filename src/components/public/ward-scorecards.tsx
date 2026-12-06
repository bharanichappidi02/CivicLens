"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { wardVolume, wardVolumeStyles, type PublicWard } from "@/lib/public/ward-snapshot";
import { reportCategories } from "@/lib/reports/fields";

const WardHeatmap = dynamic(() => import("./ward-heatmap"), {
  ssr: false,
  loading: () => <p className="rounded-xl bg-muted p-4 text-sm" role="status">Loading ward map…</p>,
});

export function WardScorecards({ wards }: { wards: PublicWard[] }) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLocaleLowerCase();
  const filtered = wards.filter((ward) =>
    `${ward.corporation_code} ${ward.ward_number} ${ward.ward_name}`.toLocaleLowerCase().includes(term));

  return <div className="space-y-8">
    <section aria-labelledby="heatmap-title" className="space-y-3">
      <h2 id="heatmap-title" className="font-serif text-3xl">Issue volume by ward</h2>
      <WardHeatmap wards={wards} />
      <ul aria-label="Map legend" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {Object.values(wardVolumeStyles).map(({ color, label }) => <li key={label} className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-sm border border-black/20" style={{ background: color }} />
          {label}
        </li>)}
      </ul>
    </section>
    <section aria-labelledby="scorecards-title" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="scorecards-title" className="font-serif text-3xl">Ward scorecards</h2>
        <label className="text-sm font-medium">Find a ward
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
            className="mt-1 block rounded-lg border border-border bg-card px-3 py-2" />
        </label>
      </div>
      <div className="grid gap-3 lg:hidden">
        {filtered.map((ward) => <details key={`${ward.corporation_code}/${ward.ward_number}`}
          className="rounded-xl border border-border bg-card px-4 py-3 text-sm">
          <summary className="cursor-pointer font-semibold">{ward.ward_name}
            <span className="ml-2 text-xs font-normal text-muted-foreground">· {wardVolume(ward).label}</span>
          </summary>
          <p className="mt-2 text-xs text-muted-foreground">{ward.corporation_code} · Ward {ward.ward_number}</p>
          <dl className="mt-3 grid grid-cols-2 gap-3">
            {[
              ["Resolved", ward.resolved_volume], ["Open", ward.open_volume], ["Average resolution", ward.resolution_time],
              ["SLA breach %", ward.sla_breach_rate], ["Verified repairs", ward.verification_rate],
              ["On-time verification", ward.sla_rate], ["SLA sample", ward.sla_volume],
              ["Recurring categories", ward.recurring_categories?.map((category) => reportCategories[category]).join(", ")],
            ].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd>{value || "—"}</dd></div>)}
          </dl>
        </details>)}
      </div>
      <div className="hidden overflow-x-auto rounded-xl border border-border bg-card lg:block" tabIndex={0} role="region" aria-label="Scrollable ward scorecards">
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead className="bg-muted">
            <tr>{["Ward", "Reported issues (sample)", "Resolved", "Open", "Average resolution time",
              "SLA breach %", "Recurring categories", "Verified repairs", "On-time verification", "SLA sample"]
              .map((heading) => <th scope="col" className="px-4 py-3" key={heading}>{heading}</th>)}</tr>
          </thead>
          <tbody>{filtered.map((ward) => <tr key={`${ward.corporation_code}/${ward.ward_number}`} className="border-t border-border">
            <th scope="row" className="px-4 py-3 font-medium">{ward.ward_name}
              <span className="block text-xs font-normal text-muted-foreground">{ward.corporation_code} · Ward {ward.ward_number}</span>
            </th>
            <td className="px-4 py-3">{wardVolume(ward).label}</td>
            <td className="px-4 py-3">{ward.resolved_volume ?? "—"}</td>
            <td className="px-4 py-3">{ward.open_volume ?? "—"}</td>
            <td className="px-4 py-3">{ward.resolution_time ?? "—"}</td>
            <td className="px-4 py-3">{ward.sla_breach_rate ?? "—"}</td>
            <td className="px-4 py-3">{ward.recurring_categories?.map((category) => reportCategories[category]).join(", ") || "—"}</td>
            <td className="px-4 py-3">{ward.verification_rate ?? "—"}</td>
            <td className="px-4 py-3">{ward.sla_rate ?? "—"}</td>
            <td className="px-4 py-3">{ward.sla_volume ?? "—"}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {!filtered.length && <p className="px-4 py-3 text-sm" role="status">No wards match this search.</p>}
    </section>
  </div>;
}
