"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { DensityCell } from "./issue-density";
import { wardVolumeStyles } from "@/lib/public/ward-snapshot";

export default function IssueDensityMap({ cells }: { cells: DensityCell[] }) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current, { scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      maxZoom: 19,
    }).addTo(map);
    const grid = L.featureGroup().addTo(map);
    for (const cell of cells) {
      const bounds: L.LatLngBoundsExpression = [[cell.y / 50, cell.x / 50], [(cell.y + 1) / 50, (cell.x + 1) / 50]];
      const label = document.createElement("span");
      label.textContent = `At least ${cell.minimum} issues across ${cell.months} published ${cell.months === 1 ? "cell-month" : "cell-months"}`;
      L.rectangle(bounds, { color: "#443e39", weight: 1, fillColor: wardVolumeStyles[cell.band].color, fillOpacity: 0.82 })
        .bindTooltip(label, { sticky: true }).bindPopup(label.cloneNode(true) as HTMLElement).addTo(grid);
    }
    const bounds = grid.getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [20, 20], maxZoom: 13 });
    return () => { map.remove(); };
  }, [cells]);

  return <div ref={container} className="isolate h-[50vh] min-h-72 rounded-xl bg-muted" role="region"
    aria-label="Issue density by approximate grid cell" />;
}
