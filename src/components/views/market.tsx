"use client";

import Link from "next/link";
import { useEffect } from "react";
import type { MarketReport } from "@/lib/dataforseo/types";
import { compact, fmt, money, pct } from "@/lib/format";
import { Card, Empty, ErrorBox, INTENT_LABEL, IntentBadge, KdBadge, PageHeader, Stat } from "../ui";
import { CsvButton, LoadingBlock, MetaInfo, SearchBar, useMarket, useResearch } from "../research";
import { HBars, VBar } from "../charts";
import { AddToProject } from "../add-to-project";

export function MarketView({ initial }: { initial?: string }) {
  const [market, setMarket] = useMarket();
  const r = useResearch<MarketReport>("market");

  useEffect(() => {
    if (initial) r.run({ keyword: initial, ...market });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const d = r.data;
  const peak = d ? d.seasonality.reduce((a, b) => (b.volume > a.volume ? b : a), d.seasonality[0]) : null;
  const low = d ? d.seasonality.reduce((a, b) => (b.volume < a.volume ? b : a), d.seasonality[0]) : null;

  return (
    <>
      <PageHeader
        title="Rapport de marché"
        description="Taille de la demande, valeur du marché, intentions, saisonnalité et acteurs dominants dans Google — en une seule analyse."
      />
      <SearchBar placeholder="Un marché ou une thématique — ex. : assurance chien" initial={initial} loading={r.loading} market={market} onMarket={setMarket} onSearch={(q) => r.run({ keyword: q, ...market })} button="Générer le rapport" />
      {r.error && <ErrorBox message={r.error} />}
      {r.loading && !d && <LoadingBlock />}
      {!d && !r.loading && !r.error && (
        <Empty title="Générez votre premier rapport de marché">
          Saisissez une thématique : nous agrégeons jusqu'à 200 mots-clés, calculons la part de voix des domaines dans les SERP et la saisonnalité de la demande. Coût : 15 crédits.
        </Empty>
      )}
      {d && (
        <div className="grid gap-4">
          <div className="flex justify-end"><MetaInfo meta={r.meta} /></div>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Demande mensuelle" value={compact(d.totals.volume)} hint={`${fmt(d.totals.keywords)} mots-clés analysés`} />
            <Stat label="Valeur média estimée / mois" value={money(d.totals.marketValue)} hint="Volume × CPC (équivalent Google Ads)" />
            <Stat label="CPC moyen" value={money(d.totals.avgCpc)} />
            <Stat label="Difficulté SEO moyenne" value={d.totals.avgDifficulty == null ? "—" : Math.round(d.totals.avgDifficulty)} hint="sur 100" />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2" title="Saisonnalité de la demande" subtitle={peak && low ? `Pic : ${peak.month} · Creux : ${low.month}` : undefined}>
              <VBar data={d.seasonality} x="month" y="volume" name="Recherches" />
            </Card>
            <Card title="Demande par intention" subtitle="Volume de recherche mensuel">
              <HBars
                items={d.intents.map((i) => ({ label: INTENT_LABEL[i.intent] ?? i.intent, value: i.volume, sub: `${i.keywords} mc` }))}
                format={compact}
              />
              <div className="mt-6 border-t border-line pt-4">
                <div className="mb-3 text-xs font-medium text-ink-2">Répartition par difficulté</div>
                <HBars items={d.difficulty.map((b) => ({ label: b.band, value: b.keywords }))} />
              </div>
            </Card>
          </div>

          <Card
            title="Part de voix dans Google"
            subtitle="Domaines les plus visibles sur les 100 premiers mots-clés du marché"
            pad={false}
            action={<CsvButton filename={`part-de-voix-${d.seed}.csv`} rows={d.shareOfVoice} />}
          >
            <div className="grid lg:grid-cols-2">
              <div className="border-b border-line p-5 lg:border-r lg:border-b-0">
                <HBars items={d.shareOfVoice.slice(0, 10).map((s) => ({ label: s.domain, value: s.share }))} format={(n) => pct(n, 1)} />
              </div>
              <div className="max-h-[420px] overflow-auto">
                <table className="data">
                  <thead><tr><th>Domaine</th><th className="num">Mots-clés</th><th className="num">Pos. moy.</th><th className="num">Trafic est.</th></tr></thead>
                  <tbody>
                    {d.shareOfVoice.map((s) => (
                      <tr key={s.domain}>
                        <td><Link className="hover:text-brand hover:underline" href={`/app/domains?q=${s.domain}`}>{s.domain}</Link></td>
                        <td className="num">{fmt(s.keywords)}</td>
                        <td className="num">{s.avgPosition.toFixed(1)}</td>
                        <td className="num">{compact(s.traffic)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Opportunités" subtitle="Volume élevé, difficulté < 40, intention commerciale favorisée" pad={false} action={<AddToProject keywords={d.opportunities.map((o) => o.keyword)} />}>
              <KwTable rows={d.opportunities} />
            </Card>
            <Card title="Mots-clés principaux" subtitle="Par volume de recherche" pad={false} action={<Link href={`/app/keywords?q=${encodeURIComponent(d.seed)}`} className="text-xs font-medium text-brand hover:underline">Tout voir →</Link>}>
              <KwTable rows={d.topKeywords.slice(0, 15)} />
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

function KwTable({ rows }: { rows: MarketReport["topKeywords"] }) {
  if (!rows.length) return <p className="p-5 text-sm text-ink-2">Aucun mot-clé ne correspond.</p>;
  return (
    <div className="max-h-[460px] overflow-auto">
      <table className="data">
        <thead><tr><th>Mot-clé</th><th>Intention</th><th className="num">Volume</th><th className="num">KD</th><th className="num">CPC</th></tr></thead>
        <tbody>
          {rows.map((k) => (
            <tr key={k.keyword}>
              <td><Link className="hover:text-brand hover:underline" href={`/app/serp?q=${encodeURIComponent(k.keyword)}`}>{k.keyword}</Link></td>
              <td><IntentBadge intent={k.intent} /></td>
              <td className="num">{fmt(k.volume)}</td>
              <td className="num"><KdBadge value={k.difficulty} /></td>
              <td className="num">{money(k.cpc)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
