"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export type MapPoint = {
  id: string;
  latitude: number;
  longitude: number;
  category: string;
  severity: string;
  status: string;
  location: string;
};

export default function LeafletMap({ points }: { points: MapPoint[] }) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [selectedId, setSelectedId] = useState<string>();
  const selected = points.find((point) => point.id === selectedId);

  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current, { scrollWheelZoom: false });
    mapRef.current = map;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      maxZoom: 19,
    }).addTo(map);
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !points.length) return;
    const layer = L.layerGroup().addTo(map);
    const locations: L.LatLngTuple[] = [];
    for (const point of points) {
      const location: L.LatLngTuple = [point.latitude, point.longitude];
      locations.push(location);
      const color = point.severity === "High" ? "#a62932" : "#164e63";
      L.marker(location, {
        title: point.category + " · " + point.location,
        alt: point.category + " · " + point.location,
        icon: L.divIcon({
          className: "",
          html: '<span style="display:block;width:18px;height:18px;border:2px solid white;border-radius:50%;background:' + color + ';box-shadow:0 1px 4px #333"></span>',
          iconSize: [18, 18],
        }),
      }).on("click", () => setSelectedId(point.id)).addTo(layer);
    }
    map.fitBounds(L.latLngBounds(locations), { padding: [24, 24], maxZoom: 15 });
    return () => { layer.remove(); };
  }, [points]);

  return <>
    <div ref={container} className="isolate h-[55vh] min-h-72 rounded-lg bg-muted" role="region" aria-label="Civic report locations" />
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-medium">Select a report
        <select className="mt-1 block w-full rounded border border-border bg-white p-2" value={selected?.id ?? ""} onChange={(event) => {
          const point = points.find(({ id }) => id === event.target.value);
          setSelectedId(point?.id);
          if (point) mapRef.current?.panTo([point.latitude, point.longitude]);
        }}>
          <option value="">Choose a report</option>
          {points.map((point) => <option key={point.id} value={point.id}>{point.category} · {point.location}</option>)}
        </select>
      </label>
      <div aria-live="polite" className="text-sm">{selected ? <>
        <p className="font-semibold">{selected.category} · {selected.location}</p>
        <p className="my-1">{selected.severity} severity · {selected.status}</p>
        <Link className="font-medium underline" href={"/admin/reports/" + selected.id}>Open report details</Link>
      </> : <p className="text-muted-foreground">Select a marker or choose a report to see its details.</p>}</div>
    </div>
  </>;
}
