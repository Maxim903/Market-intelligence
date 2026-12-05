import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { marketName } from "@/lib/locations";
import { getPlan } from "@/lib/plans";
import { parseCompetitors } from "@/lib/projects";
import { Empty, PageHeader } from "@/components/ui";
import { NewProjectForm } from "@/components/views/projects";

export default async function ProjectsPage() {
  const user = await requireUser();
  const projects = await prisma.project.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { keywords: true } } },
  });
  const plan = getPlan(user.plan);

  return (
    <>
      <PageHeader title="Projets & suivi de positions" description={`Suivez vos positions Google et celles de vos concurrents. ${projects.length} / ${plan.projects} projet(s) sur le plan ${plan.name}.`}>
        <NewProjectForm />
      </PageHeader>
      {!projects.length ? (
        <Empty title="Aucun projet">Créez un projet pour suivre les positions de votre site sur vos mots-clés stratégiques.</Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <Link key={p.id} href={`/app/projects/${p.id}`} className="rounded-xl border border-line bg-white p-5 transition-colors hover:border-brand">
              <div className="font-semibold">{p.name}</div>
              <div className="text-sm text-ink-2">{p.domain}</div>
              <div className="mt-4 flex gap-4 text-xs text-ink-2">
                <span>{p._count.keywords} mots-clés</span>
                <span>{marketName(p.location)} · {p.language.toUpperCase()}</span>
                <span>{parseCompetitors(p.competitors).length} concurrents</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
