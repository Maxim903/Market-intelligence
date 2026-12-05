import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { FEATURE_COST, PLANS, getPlan, type PlanId } from "@/lib/plans";

const getPlanName = (id: string) => getPlan(id).name;
import { getUsageSummary } from "@/lib/usage";
import { getAccountBalance, isMockMode } from "@/lib/dataforseo/client";
import { money } from "@/lib/format";
import { Card, PageHeader, Stat } from "@/components/ui";
import { PlanButton, PortalButton } from "@/components/plan-button";
import { stripeEnabled } from "@/lib/billing/stripe";

const STATUS: Record<string, string> = {
  active: "Actif", trialing: "Essai", past_due: "Paiement en retard", canceled: "Résilié", unpaid: "Impayé",
  incomplete: "Paiement incomplet", incomplete_expired: "Expiré", paused: "En pause",
};

const LABEL: Record<string, string> = {
  keywords: "Mots-clés", domain: "Domaine", competitors: "Concurrents", gap: "Keyword gap", serp: "SERP",
  backlinks: "Backlinks", trends: "Tendances", market: "Rapport de marché", rank_check: "Relevé de position (par mot-clé)",
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const session = await requireUser();
  const { checkout } = await searchParams;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.id } });
  const stripeOn = stripeEnabled();
  const devSwitch = !stripeOn && (process.env.NODE_ENV !== "production" || process.env.ALLOW_PLAN_SWITCH_WITHOUT_PAYMENT === "true");
  const subscribed = !!user.stripeSubscriptionId && ["active", "trialing", "past_due"].includes(user.subscriptionStatus ?? "");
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
      {checkout === "success" && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Paiement confirmé, merci ! Votre plan est activé dès réception de la confirmation Stripe (quelques secondes) — rechargez la page si besoin.
        </div>
      )}
      {checkout === "cancel" && <div className="mb-4 rounded-lg border border-line bg-white px-4 py-3 text-sm text-ink-2">Paiement annulé, aucun montant n'a été débité.</div>}
      {user.subscriptionStatus === "past_due" && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Le dernier paiement a échoué. Mettez à jour votre moyen de paiement pour conserver votre plan.
        </div>
      )}
      {(subscribed || user.stripeCustomerId) && stripeOn && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-white px-5 py-4">
          <div className="text-sm">
            <div className="font-medium">Abonnement {getPlanName(user.plan)} · {STATUS[user.subscriptionStatus ?? ""] ?? "Aucun abonnement"}</div>
            {user.currentPeriodEnd && (
              <div className="text-ink-2">
                {user.cancelAtPeriodEnd ? "Se termine le " : "Prochain renouvellement le "}
                {user.currentPeriodEnd.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}
              </div>
            )}
          </div>
          <PortalButton />
        </div>
      )}
      {!stripeOn && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {devSwitch
            ? "Stripe n'est pas configuré : les changements de plan sont appliqués sans paiement (mode développement uniquement)."
            : "Le paiement n'est pas encore disponible : Stripe n'est pas configuré sur ce serveur."}
        </div>
      )}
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
              <div className="mt-5"><PlanButton plan={id} current={current} stripe={stripeOn} subscribed={subscribed} disabled={!stripeOn && !devSwitch} /></div>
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
