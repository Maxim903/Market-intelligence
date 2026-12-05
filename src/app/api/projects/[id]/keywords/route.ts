import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiUser, HttpError, json, route } from "@/lib/api";
import { getOwnedProject } from "@/lib/projects";
import { getPlan } from "@/lib/plans";
import { keywordOverview } from "@/lib/dataforseo/services";

type P = { params: Promise<{ id: string }> };

const add = z.object({ keywords: z.array(z.string().trim().toLowerCase().min(2).max(120)).min(1).max(200) });
const del = z.object({ ids: z.array(z.string()).min(1) });

export const POST = route(async (req: Request, { params }: P) => {
  const user = await apiUser();
  const project = await getOwnedProject(user.id, (await params).id);
  const { keywords } = add.parse(await req.json());
  const unique = [...new Set(keywords)];

  const existing = await prisma.trackedKeyword.findMany({ where: { projectId: project.id }, select: { keyword: true } });
  const known = new Set(existing.map((k) => k.keyword));
  const fresh = unique.filter((k) => !known.has(k));
  if (!fresh.length) return json({ added: 0 });

  const totalTracked = await prisma.trackedKeyword.count({ where: { project: { userId: user.id } } });
  const limit = getPlan(user.plan).trackedKeywords;
  if (totalTracked + fresh.length > limit) throw new HttpError(402, `Limite de ${limit} mots-clés suivis atteinte pour votre plan`);

  // Enrichissement volume / difficulté (une seule requête DataForSEO, mise en cache).
  const metrics = new Map<string, { volume: number; difficulty: number | null }>();
  try {
    const ov = await keywordOverview(fresh, { location: project.location, language: project.language });
    for (const r of ov.data) metrics.set(r.keyword, { volume: r.volume, difficulty: r.difficulty });
  } catch (e) {
    console.warn("Enrichissement des mots-clés impossible", e);
  }

  await prisma.trackedKeyword.createMany({
    data: fresh.map((keyword) => ({
      projectId: project.id,
      keyword,
      volume: metrics.get(keyword)?.volume ?? null,
      difficulty: metrics.get(keyword)?.difficulty ?? null,
    })),
  });
  return json({ added: fresh.length }, 201);
});

export const DELETE = route(async (req: Request, { params }: P) => {
  const user = await apiUser();
  const project = await getOwnedProject(user.id, (await params).id);
  const { ids } = del.parse(await req.json());
  const r = await prisma.trackedKeyword.deleteMany({ where: { projectId: project.id, id: { in: ids } } });
  return json({ deleted: r.count });
});
