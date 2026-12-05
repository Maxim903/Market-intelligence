"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { KeywordRow } from "@/lib/dataforseo/types";
import { compact, fmt, money } from "@/lib/format";
import { Card, Empty, ErrorBox, IntentBadge, KdBadge, PageHeader, Stat, inputCls } from "../ui";
import { CsvButton, LoadingBlock, MetaInfo, SearchBar, useMarket, useResearch } from "../research";
import { Sparkline } from "../charts";
import { useSort } from "../table";
import { AddToProject } from "../add-to-project";

export function KeywordsView({ initial }: { initial?: string }) {
  const [market, setMarket] = useMarket();
  const r = useResearch<KeywordRow[]>("keywords");
  const [minVol, setMinVol] = useState(0);
  const [maxKd, setMaxKd] = useState(100);
  const [intent, setIntent] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (initial) r.run({ keyword: initial, ...market });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = useMemo(
    () => (r.data ?? []).filter((k) => k.volume >= minVol && (k.difficulty ?? 0) <= maxKd && (!intent || k.intent === intent)),
    [r.data, minVol, maxKd, intent],
  );
  const { sorted, Th } = useSort(rows, "volume");
  const total = rows.reduce((s, k) => s + k.volume, 0);
  const kd = rows.filter((k) => k.difficulty != null);
  const cpc = rows.filter((k) => k.cpc != null);

  const toggle = (k: string) => {
    const s = new Set(selected);
    if (s.has(k)) s.delete(k);
    else s.add(k);
    setSelected(s);
  };

  return (
    <>
      <PageHeader title="Recherche de mots-clés" description="Explorez la demande de recherche autour d'un sujet : volumes, difficulté, CPC, intention et saisonnalité." />
      <SearchBar placeholder="Ex. : vélo électrique" initial={initial} loading={r.loading} market={market} onMarket={setMarket} onSearch={(q) => { setSelected(new Set()); r.run({ keyword: q, ...market }); }} button="Rechercher" />
      {r.error && <ErrorBox message={r.error} />}
      {r.loading && !r.data && <LoadingBlock />}
      {!r.data && !r.loading && !r.error && <Empty title="Saisissez un mot-clé pour commencer">Nous récupérons jusqu'à 100 idées de mots-clés associées depuis DataForSEO Labs.</Empty>}
      {r.data && (
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Mots-clés" value={fmt(rows.length)} />
            <Stat label="Volume mensuel cumulé" value={compact(total)} />
            <Stat label="Difficulté moyenne" value={kd.length ? Math.round(kd.reduce((s, k) => s + (k.difficulty ?? 0), 0) / kd.length) : "—"} />
            <Stat label="CPC moyen" value={cpc.length ? money(cpc.reduce((s, k) => s + (k.cpc ?? 0), 0) / cpc.length) : "—"} />
          </div>
          <Card
            pad={false}
            title="Idées de mots-clés"
            subtitle={<MetaInfo meta={r.meta} />}
            action={<CsvButton filename="mots-cles.csv" rows={sorted.map(({ trend, ...k }) => ({ ...k, trend: trend.join("|") }))} />}
          >
            <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3 text-xs">
              <label className="flex items-center gap-2">Volume min.<input type="number" min={0} className={inputCls + " w-24 py-1"} value={minVol} onChange={(e) => setMinVol(Number(e.target.value) || 0)} /></label>
              <label className="flex items-center gap-2">Difficulté max.<input type="number" min={0} max={100} className={inputCls + " w-20 py-1"} value={maxKd} onChange={(e) => setMaxKd(Number(e.target.value) || 0)} /></label>
              <label className="flex items-center gap-2">Intention
                <select className={inputCls + " w-auto py-1"} value={intent} onChange={(e) => setIntent(e.target.value)}>
                  <option value="">Toutes</option>
                  <option value="informational">Informationnelle</option>
                  <option value="commercial">Commerciale</option>
                  <option value="transactional">Transactionnelle</option>
                  <option value="navigational">Navigationnelle</option>
                </select>
              </label>
              <div className="ml-auto"><AddToProject keywords={[...selected]} onDone={() => setSelected(new Set())} /></div>
            </div>
            <div className="max-h-[640px] overflow-auto">
              <table className="data">
                <thead>
                  <tr>
                    <th className="w-8"><input type="checkbox" aria-label="Tout sélectionner" checked={selected.size > 0 && selected.size === sorted.length} onChange={(e) => setSelected(e.target.checked ? new Set(sorted.map((k) => k.keyword)) : new Set())} /></th>
                    <Th k="keyword">Mot-clé</Th>
                    <Th k="intent">Intention</Th>
                    <Th k="volume" num>Volume</Th>
                    <th>Tendance 12 m</th>
                    <Th k="difficulty" num>KD</Th>
                    <Th k="cpc" num>CPC</Th>
                    <Th k="competition" num>Conc.</Th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((k) => (
                    <tr key={k.keyword}>
                      <td><input type="checkbox" aria-label={`Sélectionner ${k.keyword}`} checked={selected.has(k.keyword)} onChange={() => toggle(k.keyword)} /></td>
                      <td><Link className="hover:text-brand hover:underline" href={`/app/serp?q=${encodeURIComponent(k.keyword)}`}>{k.keyword}</Link></td>
                      <td><IntentBadge intent={k.intent} /></td>
                      <td className="num">{fmt(k.volume)}</td>
                      <td><Sparkline values={k.trend} /></td>
                      <td className="num"><KdBadge value={k.difficulty} /></td>
                      <td className="num">{money(k.cpc)}</td>
                      <td className="num">{k.competition == null ? "—" : k.competition.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
