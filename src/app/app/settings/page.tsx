import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { FEATURE_COST, PLANS, type PlanId } from "@/lib/plans";
import { getUsageSummary } from "@/lib/usage";
import { getAccountBalance, isMockMode } from "@/lib/dataforseo/client";
import { money } from "@/lib/format";
import { Card, PageHeader, Stat } from "@/components/ui";
import { PlanButton } from "@/components/plan-button";

const LABEL: Record<string, string> = {
  keywords: "Mots-clés", domain: "Domaine", competitors: "Concurrents", gap: "Keyword gap", serp: "SERP",
  backlinks: "Backlinks", trends: "Tendances", market: "Rapport de marché", rank_check: "Relevé de position (par mot-clé)",
};

export default async function SettingsPage() {
  const user = await requireUser();
  const start = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [usage, byFeature, balance] = await Promise.all([
    getUsageSummary(user.id, user.plan),
    prisma.usageEvent.groupBy({ by: ["feature"], where: { userId: user.id, createdAt: { gte: start } }, _sum: { credits: true, apiCost: true }, _count: true }),
    getAccountBalance(),
  ]);
  const apiCost = byFeature.reduce((s, f) => s + (f._sum.apiCost ?? 0), 0);
  const mock = isMockMode();

  return (
    <>
      <PageHeader title="Plan & consommation" description="Vos crédits sont réinitialisés le 1er de chaque mois. Les résultats déjà en cache ne consomment aucun crédit." />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Crédits utilisés" value={`${usage.used} / ${usage.limit}`} />
        <Stat label="Crédits restants" value={usage.remaining} />
        <Stat label="Coût API DataForSEO ce mois" value={money(apiCost)} hint="Coût réel facturé par DataForSEO" />
        <Stat label="Connexion DataForSEO" value={mock ? "Mode démo" : "Connectée"} hint={mock ? "DATAFORSEO_LOGIN / PASSWORD absents" : balance ? `Solde : ${money(balance.balance)}` : "Solde indisponible"} tone={mock ? "bad" : "good"} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {(Object.keys(PLANS) as PlanId[]).map((id) => {
          const p = PLANS[id];
          const current = user.plan === id;
          return (
            <div key={id} className={"rounded-xl border bg-white p-5 " + (current ? "border-brand ring-2 ring-brand/15" : "border-line")}>
              <div className="flex items-baseline justify-between">
                <div className="font-semibold">{p.name}</div>
                <div><span className="text-2xl font-semibold">{p.price} €</span><span className="text-xs text-ink-2"> / mois</span></div>
              </div>
              <ul className="mt-4 space-y-1.5 text-sm text-ink-2">
                <li>{p.credits.toLocaleString("fr-FR")} crédits / mois</li>
                <li>{p.projects} projet(s), {p.trackedKeywords.toLocaleString("fr-FR")} mots-clés suivis</li>
                {p.features.map((f) => <li key={f}>{f}</li>)}
              </ul>
              <div className="mt-5"><PlanButton plan={id} current={current} /></div>
            </div>
          );
        })}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card title="Consommation du mois par fonctionnalité" pad={false}>
          <table className="data">
            <thead><tr><th>Fonctionnalité</th><th className="num">Requêtes</th><th className="num">Crédits</th><th className="num">Coût API</th></tr></thead>
            <tbody>
              {byFeature.length ? byFeature.map((f) => (
                <tr key={f.feature}><td>{LABEL[f.feature] ?? f.feature}</td><td className="num">{f._count}</td><td className="num">{f._sum.credits ?? 0}</td><td className="num">{money(f._sum.apiCost ?? 0)}</td></tr>
              )) : <tr><td colSpan={4} className="text-ink-2">Aucune consommation ce mois-ci.</td></tr>}
            </tbody>
          </table>
        </Card>
        <Card title="Grille de crédits" pad={false}>
          <table className="data">
            <thead><tr><th>Fonctionnalité</th><th className="num">Crédits</th></tr></thead>
            <tbody>{Object.entries(FEATURE_COST).map(([k, v]) => <tr key={k}><td>{LABEL[k]}</td><td className="num">{v}</td></tr>)}</tbody>
          </table>
        </Card>
      </div>
    </>
  );
}
