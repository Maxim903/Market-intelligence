"use client";

import { useEffect, useState } from "react";
import type { TrendData } from "@/lib/dataforseo/types";
import { Card, Empty, ErrorBox, PageHeader, inputCls } from "../ui";
import { LoadingBlock, MarketPicker, MetaInfo, useMarket, useResearch } from "../research";
import { MultiLine, SERIES } from "../charts";

const RANGES = [
  { v: "past_30_days", l: "30 jours" },
  { v: "past_90_days", l: "90 jours" },
  { v: "past_12_months", l: "12 mois" },
  { v: "past_5_years", l: "5 ans" },
];

export function TrendsView({ initial }: { initial?: string }) {
  const [market, setMarket] = useMarket();
  const [text, setText] = useState(initial ?? "");
  const [range, setRange] = useState("past_12_months");
  const r = useResearch<TrendData>("trends");
  const kws = text.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 5);

  useEffect(() => {
    if (initial) r.run({ keywords: kws, timeRange: range, ...market });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const d = r.data;
  const chart = d?.points.map((p) => {
    const row: Record<string, unknown> = { date: new Date(p.date).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "2-digit" }) };
    d.keywords.forEach((_, i) => (row[`k${i}`] = p.values[i]));
    return row;
  });

  return (
    <>
      <PageHeader title="Tendances" description="Comparez l'intérêt relatif pour jusqu'à 5 termes dans Google Trends (indice 0–100)." />
      <form className="mb-6 flex flex-wrap gap-2 rounded-xl border border-line bg-white p-3" onSubmit={(e) => { e.preventDefault(); if (kws.length) r.run({ keywords: kws, timeRange: range, ...market }); }}>
        <input className={inputCls + " min-w-64 flex-1"} placeholder="Termes séparés par des virgules — ex. : trottinette, vélo électrique" value={text} onChange={(e) => setText(e.target.value)} />
        <select className={inputCls + " w-auto"} value={range} onChange={(e) => setRange(e.target.value)}>
          {RANGES.map((x) => <option key={x.v} value={x.v}>{x.l}</option>)}
        </select>
        <MarketPicker value={market} onChange={setMarket} />
        <button disabled={r.loading || !kws.length} className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-50">{r.loading ? "Analyse…" : "Comparer"}</button>
      </form>
      {r.error && <ErrorBox message={r.error} />}
      {r.loading && !d && <LoadingBlock />}
      {!d && !r.loading && !r.error && <Empty title="Comparez des tendances de recherche">Idéal pour repérer un marché émergent ou anticiper un pic saisonnier.</Empty>}
      {d && chart && (
        <div className="grid gap-4">
          <Card title="Intérêt dans le temps" subtitle={<MetaInfo meta={r.meta} />}>
            <MultiLine data={chart} x="date" series={d.keywords.map((k, i) => ({ key: `k${i}`, name: k }))} yDomain={[0, 100]} />
          </Card>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            {d.keywords.map((k, i) => {
              const vals = d.points.map((p) => p.values[i] ?? 0);
              const q = Math.max(1, Math.floor(vals.length / 4));
              const first = vals.slice(0, q).reduce((s, v) => s + v, 0) / q;
              const last = vals.slice(-q).reduce((s, v) => s + v, 0) / q;
              const delta = first ? (last - first) / first : 0;
              return (
                <div key={k} className="rounded-xl border border-line bg-white px-4 py-3">
                  <div className="flex items-center gap-2 text-xs text-ink-2"><span className="h-2 w-2 rounded-full" style={{ background: SERIES[i] }} />{k}</div>
                  <div className="mt-1 text-2xl font-semibold">{d.averages[i] ?? "—"}</div>
                  <div className={"text-xs " + (delta >= 0 ? "text-good" : "text-bad")}>{delta >= 0 ? "▲" : "▼"} {Math.abs(delta * 100).toFixed(0)} % sur la période</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
