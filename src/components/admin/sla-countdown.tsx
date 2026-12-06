"use client";

import { useEffect, useState } from "react";

export function SlaCountdown({ due, asOf }: { due: string; asOf: string }) {
  const [clock, setClock] = useState(Date.parse(asOf));
  useEffect(() => {
    const started = performance.now();
    const timer = window.setInterval(() => setClock(Date.parse(asOf) + performance.now() - started), 1000);
    return () => window.clearInterval(timer);
  }, [asOf]);
  const remaining = Date.parse(due) - clock;
  if (remaining < 0) return <p>Overdue · awaiting evaluator</p>;
  const seconds = Math.ceil(remaining / 1000);
  return <p>{Math.floor(seconds / 3600)} h {Math.floor((seconds % 3600) / 60)} min {seconds % 60} s remaining</p>;
}
