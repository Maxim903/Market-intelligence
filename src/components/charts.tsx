"use client";

import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend,
} from "recharts";
import { compact, fmt } from "@/lib/format";

// Palette catégorielle validée (ordre fixe, jamais cyclé).
export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const GRID = "#e7e7e7";
const AXIS = { fontSize: 11, fill: "#666666" };

function TipBox({ label, rows }: { label?: string; rows: { name: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-sm">
      {label && <div className="mb-1 font-medium text-ink">{label}</div>}
      {rows.map((r) => (
        <div key={r.name} className="flex items-center gap-2 text-ink-2">
          {r.color && <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />}
          <span>{r.name}</span>
          <span className="ml-auto pl-3 font-medium text-ink tnum">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Sparkline SVG minimaliste (tendance 12 mois). */
export function Sparkline({ values, width = 80, height = 22 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <span className="text-ink-2">—</span>;
  const max = Math.max(...values, 1);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * width},${height - 2 - ((v - min) / span) * (height - 4)}`).join(" ");
  const up = values[values.length - 1] >= values[0];
  return (
    <svg width={width} height={height} aria-label={`Tendance ${up ? "hausse" : "baisse"}`} role="img">
      <polyline points={pts} fill="none" stroke={SERIES[0]} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function VBar({ data, x, y, height = 240, name, format = fmt }: { data: Record<string, unknown>[]; x: string; y: string; height?: number; name: string; format?: (n: number) => string }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap={6}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} tick={AXIS} axisLine={{ stroke: "#c2c2c2" }} tickLine={false} />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} tickFormatter={(v) => compact(v)} width={44} />
        <Tooltip cursor={{ fill: "rgba(37,125,224,0.06)" }} content={({ active, payload, label }) => active && payload?.length ? <TipBox label={String(label)} rows={[{ name, value: format(Number(payload[0].value)), color: SERIES[0] }]} /> : null} />
        <Bar dataKey={y} fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={48} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Barres horizontales avec libellé et valeur affichés (lisibles sans couleur). */
export function HBars({ items, format = fmt, max }: { items: { label: string; value: number; sub?: string }[]; format?: (n: number) => string; max?: number }) {
  const m = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-2.5">
      {items.map((i) => (
        <li key={i.label} className="group">
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate">{i.label}</span>
            <span className="shrink-0 text-ink-2 tnum">
              {format(i.value)}
              {i.sub && <span className="ml-2 text-xs">{i.sub}</span>}
            </span>
          </div>
          <div className="h-2 rounded-full bg-zinc-100">
            <div className="h-2 rounded-full transition-[width]" style={{ width: `${Math.max(1, (i.value / m) * 100)}%`, background: SERIES[0] }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function MultiLine({ data, x, series, height = 300, reversed, yDomain, format = fmt }: {
  data: Record<string, unknown>[]; x: string; series: { key: string; name: string }[]; height?: number; reversed?: boolean; yDomain?: [number, number]; format?: (n: number) => string;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} tick={AXIS} axisLine={{ stroke: "#c2c2c2" }} tickLine={false} minTickGap={24} />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} reversed={reversed} domain={yDomain ?? ["auto", "auto"]} width={40} allowDecimals={false} />
        <Tooltip
          cursor={{ stroke: "#c2c2c2" }}
          content={({ active, payload, label }) =>
            active && payload?.length ? (
              <TipBox label={String(label)} rows={payload.map((p) => ({ name: String(p.name), value: p.value == null ? "—" : format(Number(p.value)), color: String(p.color) }))} />
            ) : null
          }
        />
        {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "#666666" }} />}
        {series.map((s, i) => (
          <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={SERIES[i % SERIES.length]} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} connectNulls />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
