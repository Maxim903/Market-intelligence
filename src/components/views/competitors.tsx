"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Competitor, GapKeyword } from "@/lib/dataforseo/types";
import { compact, fmt, money } from "@/lib/format";
import { Card, Empty, ErrorBox, IntentBadge, KdBadge, PageHeader, Position, Spinner } from "../ui";
import { CsvButton, LoadingBlock, MetaInfo, SearchBar, useMarket, useResearch } from "../research";
import { HBars } from "../charts";
import { useSort } from "../table";
import { AddToProject } from "../add-to-project";

export function CompetitorsView({ initial }: { initial?: string }) {
  const [market, setMarket] = useMarket();
  const [target, setTarget] = useState(initial ?? "");
  const [rival, setRival] = useState<string | null>(null);
  const comp = useResearch<Competitor[]>("competitors");
  const gap = useResearch<GapKeyword[]>("gap");
  const { sorted, Th } = useSort(gap.data ?? [], "volume");

  useEffect(() => {
    if (initial) comp.run({ domain: initial, ...market });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function runGap(c: string) {
    setRival(c);
    gap.run({ domain: target, competitor: c, ...market });
    setTimeout(() => document.getElementById("gap")?.scrollIntoView({ behavior: "smooth" }), 50);
  }

  return (
    <>
      <PageHeader title="Concurrents & keyword gap" description="Identifiez les sites qui se disputent vos mots-clés, puis découvrez les requêtes où ils sont visibles et pas vous." />
      <SearchBar placeholder="votre-domaine.fr" initial={initial} loading={comp.loading} market={market} onMarket={setMarket} onSearch={(q) => { setTarget(q); setRival(null); comp.run({ domain: q, ...market }); }} button="Trouver mes concurrents" />
      {comp.error && <ErrorBox message={comp.error} />}
      {comp.loading && !comp.data && <LoadingBlock />}
      {!comp.data && !comp.loading && !comp.error && <Empty title="Qui sont vos vrais concurrents dans Google ?">Ce ne sont pas toujours ceux que vous croyez : nous les détectons à partir du recouvrement de mots-clés.</Empty>}
      {comp.data && (
        <div className="grid gap-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Recouvrement de mots-clés" subtitle="Mots-clés communs avec votre domaine">
              <HBars items={comp.data.slice(0, 10).map((c) => ({ label: c.domain, value: c.intersections }))} />
            </Card>
            <Card className="lg:col-span-2" pad={false} title="Concurrents organiques" subtitle={<MetaInfo meta={comp.meta} />} action={<CsvButton filename="concurrents.csv" rows={comp.data} />}>
              <div className="max-h-[460px] overflow-auto">
                <table className="data">
                  <thead><tr><th>Domaine</th><th className="num">Communs</th><th className="num">Pos. moy.</th><th className="num">Mots-clés</th><th className="num">Trafic</th><th /></tr></thead>
                  <tbody>
                    {comp.data.map((c) => (
                      <tr key={c.domain}>
                        <td><Link className="hover:text-brand hover:underline" href={`/app/domains?q=${c.domain}`}>{c.domain}</Link></td>
                        <td className="num">{fmt(c.intersections)}</td>
                        <td className="num">{c.avgPosition.toFixed(1)}</td>
                        <td className="num">{compact(c.organicKeywords)}</td>
                        <td className="num">{compact(c.organicTraffic)}</td>
                        <td className="text-right">
                          <button onClick={() => runGap(c.domain)} className="rounded-md border border-line px-2 py-0.5 text-xs font-medium hover:bg-plane">
                            {gap.loading && rival === c.domain ? <Spinner /> : "Keyword gap"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <div id="gap">
            {gap.error && <ErrorBox message={gap.error} />}
            {rival && gap.data && (
              <Card
                pad={false}
                title={`Keyword gap : ${rival} vs ${target}`}
                subtitle={<span className="flex gap-2">Mots-clés où {rival} est positionné et pas vous · <MetaInfo meta={gap.meta} /></span>}
                action={<div className="flex items-center gap-2"><AddToProject keywords={sorted.slice(0, 50).map((k) => k.keyword)} /><CsvButton filename={`gap-${rival}.csv`} rows={sorted.map(({ trend, ...k }) => k)} /></div>}
              >
                <div className="max-h-[600px] overflow-auto">
                  <table className="data">
                    <thead><tr><Th k="keyword">Mot-clé</Th><Th k="intent">Intention</Th><Th k="volume" num>Volume</Th><Th k="difficulty" num>KD</Th><Th k="cpc" num>CPC</Th><Th k="competitorPosition" num>Pos. {rival}</Th><th>URL concurrente</th></tr></thead>
                    <tbody>
                      {sorted.map((k) => (
                        <tr key={k.keyword}>
                          <td><Link className="hover:text-brand hover:underline" href={`/app/serp?q=${encodeURIComponent(k.keyword)}`}>{k.keyword}</Link></td>
                          <td><IntentBadge intent={k.intent} /></td>
                          <td className="num">{fmt(k.volume)}</td>
                          <td className="num"><KdBadge value={k.difficulty} /></td>
                          <td className="num">{money(k.cpc)}</td>
                          <td className="num"><Position value={k.competitorPosition} /></td>
                          <td className="max-w-64 truncate text-xs text-ink-2">{k.competitorUrl?.replace(/^https?:\/\/(www\.)?/, "")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </div>
        </div>
      )}
    </>
  );
}
