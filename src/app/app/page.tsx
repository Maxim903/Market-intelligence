import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { getPlan } from "@/lib/plans";
import { getUsageSummary } from "@/lib/usage";
import { Card, PageHeader, Stat } from "@/components/ui";

const FEATURE_ROUTE: Record<string, { label: string; href: string; param: boolean }> = {
  market: { label: "Rapport de marché", href: "/app/market", param: true },
  keywords: { label: "Mots-clés", href: "/app/keywords", param: true },
  domain: { label: "Domaine", href: "/app/domains", param: true },
  competitors: { label: "Concurrents", href: "/app/competitors", param: true },
  gap: { label: "Keyword gap", href: "/app/competitors", param: false },
  serp: { label: "SERP", href: "/app/serp", param: true },
  backlinks: { label: "Backlinks", href: "/app/backlinks", param: true },
  trends: { label: "Tendances", href: "/app/trends", param: true },
};

const QUICK = [
  { href: "/app/market", title: "Rapport de marché", text: "Taille, valeur, saisonnalité et acteurs dominants d'un marché." },
  { href: "/app/competitors", title: "Concurrents & gap", text: "Qui vous dispute vos mots-clés, et ce qu'ils captent sans vous." },
  { href: "/app/keywords", title: "Mots-clés", text: "Volumes, difficulté, CPC et intention de recherche." },
  { href: "/app/domains", title: "Analyse de domaine", text: "Trafic organique et mots-clés d'un site." },
];

export default async function Overview() {
  const user = await requireUser();
  const [usage, projects, searches, cachedHits] = await Promise.all([
    getUsageSummary(user.id, user.plan),
    prisma.project.findMany({ where: { userId: user.id }, include: { _count: { select: { keywords: true } } }, orderBy: { createdAt: "desc" }, take: 5 }),
    prisma.savedSearch.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 12 }),
    prisma.usageEvent.count({ where: { userId: user.id, cached: true } }),
  ]);
  const tracked = projects.reduce((s, p) => s + p._count.keywords, 0);

  return (
    <>
      <PageHeader title={`Bonjour${user.name ? `, ${user.name}` : ""}`} description="Votre poste de pilotage de l'intelligence de marché." />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Crédits restants ce mois" value={usage.remaining} hint={`sur ${usage.limit} · plan ${getPlan(user.plan).name}`} />
        <Stat label="Projets" value={projects.length} />
        <Stat label="Mots-clés suivis" value={tracked} />
        <Stat label="Requêtes servies par le cache" value={cachedHits} hint="Gratuites, aucun crédit consommé" />
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {QUICK.map((q) => (
          <Link key={q.href} href={q.href} className="rounded-xl border border-line bg-white p-5 transition-colors hover:border-brand">
            <div className="text-sm font-semibold">{q.title}</div>
            <p className="mt-1 text-xs text-ink-2">{q.text}</p>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card title="Recherches récentes" pad={false}>
          {searches.length ? (
            <ul className="divide-y divide-line">
              {searches.map((s) => {
                const f = FEATURE_ROUTE[s.feature];
                const href = f ? (f.param ? `${f.href}?q=${encodeURIComponent(s.query)}` : f.href) : "#";
                return (
                  <li key={s.id}>
                    <Link href={href} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm hover:bg-plane">
                      <span className="truncate">{s.query}</span>
                      <span className="shrink-0 text-xs text-ink-2">{f?.label ?? s.feature} · {s.createdAt.toLocaleDateString("fr-FR")}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="p-5 text-sm text-ink-2">Aucune recherche pour l'instant.</p>
          )}
        </Card>
        <Card title="Projets" pad={false} action={<Link href="/app/projects" className="text-xs font-medium text-brand hover:underline">Tous les projets →</Link>}>
          {projects.length ? (
            <ul className="divide-y divide-line">
              {projects.map((p) => (
                <li key={p.id}>
                  <Link href={`/app/projects/${p.id}`} className="flex items-center justify-between px-5 py-2.5 text-sm hover:bg-plane">
                    <span>{p.name} <span className="text-ink-2">· {p.domain}</span></span>
                    <span className="text-xs text-ink-2">{p._count.keywords} mots-clés</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-5 text-sm text-ink-2"><Link href="/app/projects" className="text-brand underline">Créez votre premier projet</Link> pour suivre vos positions.</p>
          )}
        </Card>
      </div>
    </>
  );
}
