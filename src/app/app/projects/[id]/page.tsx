import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { marketName } from "@/lib/locations";
import { parseCompetitors } from "@/lib/projects";
import { PageHeader } from "@/components/ui";
import { DeleteProject, ProjectDetail, type KwRow } from "@/components/views/project-detail";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const project = await prisma.project.findFirst({
    where: { id, userId: user.id },
    include: {
      keywords: {
        orderBy: [{ volume: "desc" }, { keyword: "asc" }],
        include: { snapshots: { orderBy: { checkedAt: "asc" }, take: 90 } },
      },
    },
  });
  if (!project) notFound();
  const competitors = parseCompetitors(project.competitors);

  const keywords: KwRow[] = project.keywords.map((k) => ({
    id: k.id,
    keyword: k.keyword,
    volume: k.volume,
    difficulty: k.difficulty,
    history: k.snapshots.map((s) => ({
      date: s.checkedAt.toISOString(),
      position: s.position,
      url: s.url,
      competitors: JSON.parse(s.competitorRanks || "{}"),
    })),
  }));

  return (
    <>
      <div className="mb-2 text-xs text-ink-2"><Link href="/app/projects" className="hover:underline">Projets</Link> /</div>
      <PageHeader title={project.name} description={`${project.domain} · ${marketName(project.location)} (${project.language.toUpperCase()})${competitors.length ? ` · vs ${competitors.join(", ")}` : ""}`}>
        <div className="flex gap-2">
          <Link href={`/app/domains?q=${project.domain}`} className="rounded-lg border border-line bg-white px-3.5 py-2 text-sm font-medium hover:bg-plane">Analyse du domaine</Link>
          <DeleteProject id={project.id} />
        </div>
      </PageHeader>
      <ProjectDetail project={{ id: project.id, name: project.name, domain: project.domain }} keywords={keywords} competitors={competitors} />
    </>
  );
}
