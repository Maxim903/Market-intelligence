"use client";

import Link from "next/link";
import { useEffect } from "react";
import type { DomainOverview, RankedKeyword } from "@/lib/dataforseo/types";
import { compact, fmt, money } from "@/lib/format";
import { Card, Empty, ErrorBox, IntentBadge, KdBadge, PageHeader, Position, Stat } from "../ui";
import { CsvButton, LoadingBlock, MetaInfo, SearchBar, useMarket, useResearch } from "../research";
import { VBar } from "../charts";
import { useSort } from "../table";

type Data = { overview: DomainOverview; keywords: RankedKeyword[] };

export function DomainView({ initial }: { initial?: string }) {
  const [market, setMarket] = useMarket();
  const r = useResearch<Data>("domain");
  useEffect(() => {
    if (initial) r.run({ domain: initial, ...market });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { sorted, Th } = useSort(r.data?.keywords ?? [], "traffic");
  const o = r.data?.overview;
  const top10 = o ? o.positions.slice(0, 3).reduce((s, p) => s + p.count, 0) : 0;

  return (
    <>
      <PageHeader title="Analyse de domaine" description="Visibilité organique, trafic estimé, répartition des positions et mots-clés générateurs de trafic d'un site." />
      <SearchBar placeholder="exemple.fr" initial={initial} loading={r.loading} market={market} onMarket={setMarket} onSearch={(q) => r.run({ domain: q, ...market })} />
      {r.error && <ErrorBox message={r.error} />}
      {r.loading && !r.data && <LoadingBlock />}
      {!r.data && !r.loading && !r.error && <Empty title="Analysez n'importe quel domaine">Le vôtre ou celui d'un concurrent.</Empty>}
      {o && r.data && (
        <div className="grid gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">{o.target}</h2>
            <div className="flex items-center gap-3">
              <MetaInfo meta={r.meta} />
              <Link href={`/app/competitors?q=${o.target}`} className="text-xs font-medium text-brand hover:underline">Concurrents →</Link>
              <Link href={`/app/backlinks?q=${o.target}`} className="text-xs font-medium text-brand hover:underline">Backlinks →</Link>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Trafic organique / mois" value={compact(o.organicTraffic)} hint="Estimation (ETV)" />
            <Stat label="Mots-clés positionnés" value={compact(o.organicKeywords)} hint={`${fmt(top10)} dans le top 10`} />
            <Stat label="Valeur du trafic" value={money(o.trafficValue)} hint="Équivalent Google Ads" />
            <Stat
              label="Mouvements"
              value={<span className="text-base">+{fmt(o.movement.new)} nouveaux · −{fmt(o.movement.lost)} perdus</span>}
              hint={`${fmt(o.movement.up)} en hausse, ${fmt(o.movement.down)} en baisse`}
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Répartition des positions" subtitle="Nombre de mots-clés par tranche">
              <VBar data={o.positions} x="label" y="count" name="Mots-clés" />
            </Card>
            <Card className="lg:col-span-2" title="Payant (Google Ads)">
              <div className="grid grid-cols-2 gap-6">
                <div><div className="text-xs text-ink-2">Mots-clés achetés</div><div className="mt-1 text-2xl font-semibold">{compact(o.paidKeywords)}</div></div>
                <div><div className="text-xs text-ink-2">Trafic payant estimé</div><div className="mt-1 text-2xl font-semibold">{compact(o.paidTraffic)}</div></div>
              </div>
              <p className="mt-6 text-sm text-ink-2">
                Un ratio payant/organique élevé signale un concurrent qui achète sa visibilité : des opportunités SEO sur ses mots-clés payants sont souvent à saisir.
              </p>
            </Card>
          </div>
          <Card pad={false} title="Principaux mots-clés organiques" subtitle="Triés par trafic estimé" action={<CsvButton filename={`${o.target}-mots-cles.csv`} rows={sorted} />}>
            <div className="max-h-[600px] overflow-auto">
              <table className="data">
                <thead><tr><Th k="keyword">Mot-clé</Th><Th k="position" num>Pos.</Th><Th k="intent">Intention</Th><Th k="volume" num>Volume</Th><Th k="traffic" num>Trafic</Th><Th k="difficulty" num>KD</Th><Th k="cpc" num>CPC</Th><th>URL</th></tr></thead>
                <tbody>
                  {sorted.map((k) => (
                    <tr key={k.keyword + k.url}>
                      <td><Link className="hover:text-brand hover:underline" href={`/app/serp?q=${encodeURIComponent(k.keyword)}`}>{k.keyword}</Link></td>
                      <td className="num"><Position value={k.position} /></td>
                      <td><IntentBadge intent={k.intent} /></td>
                      <td className="num">{fmt(k.volume)}</td>
                      <td className="num">{fmt(k.traffic)}</td>
                      <td className="num"><KdBadge value={k.difficulty} /></td>
                      <td className="num">{money(k.cpc)}</td>
                      <td className="max-w-72 truncate text-xs text-ink-2"><a href={k.url} target="_blank" rel="noreferrer" className="hover:underline">{k.url.replace(/^https?:\/\/(www\.)?/, "")}</a></td>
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
