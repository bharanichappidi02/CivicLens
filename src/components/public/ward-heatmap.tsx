"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { wardVolume, type PublicWard } from "@/lib/public/ward-snapshot";

export default function WardHeatmap({ wards }: { wards: PublicWard[] }) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current, { scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      maxZoom: 19,
    }).addTo(map);
    const areas = L.featureGroup().addTo(map);
    for (const ward of wards) {
      const volume = wardVolume(ward);
      const label = document.createElement("span");
      label.textContent = `${ward.ward_name} · ${volume.label}`;
      const rings = ward.boundary.coordinates.map((polygon) => polygon.map((ring) =>
        ring.map(([longitude, latitude]): L.LatLngTuple => [latitude, longitude])));
      L.polygon(rings, { color: "#615c55", weight: 1, fillColor: volume.color, fillOpacity: 0.82 })
        .bindTooltip(label, { sticky: true }).addTo(areas);
    }
    const bounds = areas.getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [16, 16], maxZoom: 13 });
    return () => { map.remove(); };
  }, [wards]);

  return <div ref={container} className="isolate h-[52vh] min-h-80 rounded-xl bg-muted" role="region" aria-label="Civic issue volume by ward" />;
}
