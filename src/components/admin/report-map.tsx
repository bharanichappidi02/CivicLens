"use client";

import dynamic from "next/dynamic";
import type { MapPoint } from "./leaflet-map";

const Map = dynamic(() => import("./leaflet-map"), {
  ssr: false,
  loading: () => <p className="p-4 text-sm" role="status">Loading map…</p>,
});

export function ReportMap({ points }: { points: MapPoint[] }) {
  return <Map points={points} />;
}
