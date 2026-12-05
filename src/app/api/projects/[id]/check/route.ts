import { prisma } from "@/lib/db";
import { apiUser, HttpError, json, route } from "@/lib/api";
import { getOwnedProject, parseCompetitors } from "@/lib/projects";
import { assertCredits, recordUsage } from "@/lib/usage";
import { checkRanks } from "@/lib/dataforseo/services";
import { isMockMode } from "@/lib/dataforseo/client";

type P = { params: Promise<{ id: string }> };

const CONCURRENCY = 5;

/** Relève les positions de tous les mots-clés suivis du projet (1 crédit par mot-clé). */
export const POST = route(async (_req: Request, { params }: P) => {
  const user = await apiUser();
  const project = await getOwnedProject(user.id, (await params).id);
  const keywords = await prisma.trackedKeyword.findMany({ where: { projectId: project.id } });
  if (!keywords.length) throw new HttpError(400, "Aucun mot-clé à suivre");
  await assertCredits(user.id, user.plan, "rank_check", keywords.length);

  const competitors = parseCompetitors(project.competitors);
  const domains = [project.domain, ...competitors];
  const ctx = { location: project.location, language: project.language };
  let cost = 0;
  let done = 0;
  const errors: string[] = [];

  const queue = [...keywords];
  async function worker() {
    for (let kw = queue.shift(); kw; kw = queue.shift()) {
      try {
        const r = await checkRanks(kw.keyword, domains, ctx);
        cost += r.meta.cost;
        let own = r.data[project.domain];
        if (isMockMode() && own.position == null) {
          // Démo : position simulée stable par mot-clé, avec une légère variation à chaque relevé.
          const seed = [...(kw.keyword + project.domain)].reduce((s, c) => s + c.charCodeAt(0), 0);
          const pos = seed % 7 === 0 ? null : Math.max(1, (seed % 45) + 1 + Math.round((Math.random() - 0.5) * 6));
          own = { position: pos, url: pos ? `https://www.${project.domain}/${kw.keyword.replace(/\s+/g, "-")}` : null };
        }
        const comp: Record<string, number | null> = {};
        for (const c of competitors) comp[c] = r.data[c]?.position ?? null;
        await prisma.rankSnapshot.create({
          data: { trackedKeywordId: kw.id, position: own.position, url: own.url, competitorRanks: JSON.stringify(comp) },
        });
        done++;
      } catch (e) {
        errors.push(`${kw.keyword}: ${(e as Error).message}`);
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  await recordUsage(user.id, "rank_check", { units: done, apiCost: cost, cached: false });
  return json({ checked: done, errors });
});
