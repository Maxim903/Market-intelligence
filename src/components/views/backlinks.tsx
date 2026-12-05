"use client";

import Link from "next/link";
import { useEffect } from "react";
import type { BacklinkProfile } from "@/lib/dataforseo/types";
import { compact, fmt } from "@/lib/format";
import { Card, Empty, ErrorBox, PageHeader, Stat } from "../ui";
import { CsvButton, LoadingBlock, MetaInfo, SearchBar, useMarket, useResearch } from "../research";
import { HBars } from "../charts";

export function BacklinksView({ initial }: { initial?: string }) {
  const [market, setMarket] = useMarket();
  const r = useResearch<BacklinkProfile>("backlinks");
  useEffect(() => {
    if (initial) r.run({ domain: initial, ...market });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const d = r.data;

  return (
    <>
      <PageHeader title="Backlinks" description="Autorité, domaines référents et qualité du profil de liens d'un site." />
      <SearchBar placeholder="exemple.fr" initial={initial} loading={r.loading} market={market} onMarket={setMarket} hideMarket onSearch={(q) => r.run({ domain: q, ...market })} />
      {r.error && <ErrorBox message={r.error} />}
      {r.loading && !d && <LoadingBlock />}
      {!d && !r.loading && !r.error && <Empty title="Analysez un profil de liens">Comparez l'autorité de votre site à celle de vos concurrents.</Empty>}
      {d && (
        <div className="grid gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">{d.target}</h2>
            <MetaInfo meta={r.meta} />
          </div>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Domain rank" value={fmt(d.rank)} hint="Échelle DataForSEO 0–1000" />
            <Stat label="Backlinks" value={compact(d.backlinks)} hint={`${fmt(d.brokenBacklinks)} cassés`} />
            <Stat label="Domaines référents" value={compact(d.referringDomains)} hint={`${fmt(d.referringIps)} IP distinctes`} />
            <Stat label="Score de spam" value={`${d.spamScore} / 100`} tone={d.spamScore > 30 ? "bad" : "good"} hint={d.spamScore > 30 ? "Profil à surveiller" : "Profil sain"} />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Types de liens">
              <HBars items={d.linkTypes.map((t) => ({ label: t.type, value: t.count }))} format={compact} />
              <div className="mt-6 border-t border-line pt-4 text-sm">
                <div className="flex justify-between"><span className="text-ink-2">Domaines en nofollow</span><span className="tnum">{fmt(d.nofollowDomains)}</span></div>
                <div className="mt-1 flex justify-between"><span className="text-ink-2">Domaines en dofollow</span><span className="tnum">{fmt(Math.max(0, d.referringDomains - d.nofollowDomains))}</span></div>
              </div>
            </Card>
            <Card title="Extensions des domaines référents">
              <HBars items={d.tlds.map((t) => ({ label: `.${t.tld}`, value: t.count }))} format={compact} />
            </Card>
            <Card pad={false} title="Meilleurs domaines référents" action={<CsvButton filename={`${d.target}-referents.csv`} rows={d.topReferrers} />}>
              <div className="max-h-[420px] overflow-auto">
                <table className="data">
                  <thead><tr><th>Domaine</th><th className="num">Rank</th><th className="num">Liens</th></tr></thead>
                  <tbody>
                    {d.topReferrers.map((t) => (
                      <tr key={t.domain}>
                        <td><Link href={`/app/backlinks?q=${t.domain}`} className="hover:text-brand hover:underline">{t.domain}</Link></td>
                        <td className="num">{t.rank}</td>
                        <td className="num">{fmt(t.backlinks)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
