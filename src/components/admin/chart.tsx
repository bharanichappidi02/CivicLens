"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Datum = { name: string; count: number };

export function ReportChart({ title, data, trend = false }: { title: string; data: Datum[]; trend?: boolean }) {
  const axes = <>
    <CartesianGrid vertical={false} stroke="#dce6e1" />
    <XAxis dataKey="name" tick={{ fontSize: 11 }} minTickGap={18} />
    <YAxis allowDecimals={false} width={36} tick={{ fontSize: 12 }} />
    <Tooltip />
  </>;
  return <section className="min-w-0 rounded-xl border border-border bg-card p-5 shadow-sm">
    <h2 className="mb-4 text-lg font-semibold">{title}</h2>
    <div className="h-56" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        {trend ? <LineChart data={data} accessibilityLayer={false}>{axes}<Line type="linear" dataKey="count" name="Reports" stroke="#26716d" strokeWidth={2} dot={false} isAnimationActive={false} /></LineChart>
          : <BarChart data={data} accessibilityLayer={false}>{axes}<Bar dataKey="count" name="Reports" fill="#26716d" radius={[4, 4, 0, 0]} isAnimationActive={false} /></BarChart>}
      </ResponsiveContainer>
    </div>
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer">View chart data</summary>
      <table className="mt-2 w-full text-left"><thead><tr><th scope="col">{trend ? "Week starting (UTC)" : "Group"}</th><th scope="col">Reports</th></tr></thead>
        <tbody>{data.map(({ name, count }) => <tr key={name}><td>{name}</td><td>{count}</td></tr>)}</tbody>
      </table>
    </details>
  </section>;
}
