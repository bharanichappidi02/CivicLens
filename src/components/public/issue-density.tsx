"use client";

import dynamic from "next/dynamic";
import { type HeatmapCell, wardVolumeStyles } from "@/lib/public/ward-snapshot";

const IssueDensityMap = dynamic(() => import("./issue-density-map"), {
  ssr: false,
  loading: () => <p className="rounded-xl bg-muted p-4 text-sm" role="status">Loading the interactive map…</p>,
});
const minimums = { "5–9": 5, "10–19": 10, "20–49": 20, "50+": 50 } as const;
const bands = ["50+", "20–49", "10–19", "5–9"] as const;
export type DensityCell = { x: number; y: number; minimum: number; months: number; band: HeatmapCell["volume"] };

export function IssueDensity({ cells }: { cells: HeatmapCell[] }) {
  const byCell = new Map<string, DensityCell>();
  for (const { x, y, volume } of cells) {
    const key = `${x}/${y}`;
    const previous = byCell.get(key);
    const minimum = minimums[volume] + (previous?.minimum ?? 0);
    const band = bands.find((entry) => minimum >= minimums[entry]) ?? "5–9";
    byCell.set(key, { x, y, band, minimum, months: (previous?.months ?? 0) + 1 });
  }
  const mapped = [...byCell.values()];
  return <div className="space-y-3">
    <IssueDensityMap cells={mapped} />
    <ul aria-label="Map legend, published minimum issues per cell" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {bands.slice().reverse().map((band) => <li key={band} className="flex items-center gap-2">
        <span aria-hidden="true" className="size-3 rounded-sm border border-black/20" style={{ background: wardVolumeStyles[band].color }} />
        {band}
      </li>)}
    </ul>
    <details className="rounded-lg border border-border px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium">Map data for {mapped.length} approximate grid cells</summary>
      <ul className="mt-2 max-h-56 space-y-2 overflow-auto" tabIndex={0}>
        {mapped.map(({ x, y, minimum, months }) => <li key={`${x}/${y}`}>
          Grid area {(y / 50).toFixed(2)}°, {(x / 50).toFixed(2)}° · At least {minimum} issues · {months} {months === 1 ? "month" : "months"}
        </li>)}
      </ul>
    </details>
  </div>;
}
