"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SerpAnalysis } from "@/lib/dataforseo/types";
import { compact } from "@/lib/format";
import { Badge, Card, Empty, ErrorBox, PageHeader } from "../ui";
import { CsvButton, LoadingBlock, MetaInfo, SearchBar, useMarket, useResearch } from "../research";

const FEATURE_LABEL: Record<string, string> = {
  featured_snippet: "Extrait optimisé",
  people_also_ask: "Autres questions",
  local_pack: "Pack local",
  video: "Vidéos",
  images: "Images",
  top_stories: "À la une",
  shopping: "Shopping",
  knowledge_graph: "Knowledge graph",
  related_searches: "Recherches associées",
  paid: "Annonces",
  ai_overview: "AI Overview",
};

export function SerpView({ initial }: { initial?: string }) {
  const [market, setMarket] = useMarket();
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const r = useResearch<SerpAnalysis>("serp");
  useEffect(() => {
    if (initial) r.run({ keyword: initial, device, ...market });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const d = r.data;
  const organic = d?.items.filter((i) => i.type === "organic") ?? [];

  return (
    <>
      <PageHeader title="Analyse SERP" description="La page de résultats Google en temps réel : qui est positionné, quelles fonctionnalités SERP occupent l'espace.">
        <div className="flex rounded-lg border border-line bg-white p-0.5 text-xs">
          {(["desktop", "mobile"] as const).map((d) => (
            <button key={d} onClick={() => setDevice(d)} className={"rounded-md px-3 py-1 " + (device === d ? "bg-brand-soft font-medium text-brand-dark" : "text-ink-2")}>{d === "desktop" ? "Ordinateur" : "Mobile"}</button>
          ))}
        </div>
      </PageHeader>
      <SearchBar placeholder="Mot-clé" initial={initial} loading={r.loading} market={market} onMarket={setMarket} onSearch={(q) => r.run({ keyword: q, device, ...market })} />
      {r.error && <ErrorBox message={r.error} />}
      {r.loading && !d && <LoadingBlock />}
      {!d && !r.loading && !r.error && <Empty title="Inspectez une page de résultats">Top 20 en direct, avec les fonctionnalités SERP détectées.</Empty>}
      {d && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4">
            <Card title={`« ${d.keyword} »`} subtitle={<MetaInfo meta={r.meta} />}>
              <div className="text-xs text-ink-2">Résultats indexés</div>
              <div className="mt-1 text-2xl font-semibold">{compact(d.resultsCount)}</div>
              <div className="mt-5 text-xs font-medium text-ink-2">Fonctionnalités SERP</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {d.features.length ? d.features.map((f) => <Badge key={f} className="bg-brand-soft text-brand-dark">{FEATURE_LABEL[f] ?? f}</Badge>) : <span className="text-sm text-ink-2">Aucune — SERP 100 % organique</span>}
              </div>
              <div className="mt-5 flex gap-3 text-xs">
                <Link href={`/app/keywords?q=${encodeURIComponent(d.keyword)}`} className="font-medium text-brand hover:underline">Idées de mots-clés →</Link>
                <Link href={`/app/market?q=${encodeURIComponent(d.keyword)}`} className="font-medium text-brand hover:underline">Rapport de marché →</Link>
              </div>
            </Card>
          </div>
          <Card className="lg:col-span-2" pad={false} title="Résultats" action={<CsvButton filename={`serp-${d.keyword}.csv`} rows={d.items} />}>
            <ol className="divide-y divide-line">
              {d.items.map((i) => (
                <li key={`${i.position}-${i.type}`} className="flex gap-4 px-5 py-3">
                  <span className="w-6 shrink-0 pt-0.5 text-right text-sm font-medium text-ink-2 tnum">{i.type === "organic" ? organic.indexOf(i) + 1 : "·"}</span>
                  <div className="min-w-0 flex-1">
                    {i.type !== "organic" && <Badge className="mb-1 bg-amber-50 text-amber-800">{FEATURE_LABEL[i.type] ?? i.type}</Badge>}
                    {i.title && <div className="truncate text-sm font-medium">{i.url ? <a href={i.url} target="_blank" rel="noreferrer" className="hover:underline">{i.title}</a> : i.title}</div>}
                    {i.domain && <Link href={`/app/domains?q=${i.domain.replace(/^www\./, "")}`} className="text-xs text-good hover:underline">{i.domain}</Link>}
                    {i.description && <p className="mt-0.5 line-clamp-2 text-xs text-ink-2">{i.description}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      )}
    </>
  );
}
