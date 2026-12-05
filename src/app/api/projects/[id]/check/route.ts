import { after } from "next/server";
import { prisma } from "@/lib/db";
import { apiUser, HttpError, json, route } from "@/lib/api";
import { getOwnedProject, parseCompetitors } from "@/lib/projects";
import { assertCredits, recordUsage } from "@/lib/usage";
import { checkRanks } from "@/lib/dataforseo/services";
import { isMockMode } from "@/lib/dataforseo/client";
import { recordIngestion } from "@/lib/warehouse/ingest";
import { flushOutbox } from "@/lib/warehouse/flush";
import type { QualitySnapshot } from "@/lib/pipeline/quality";
import type { WarehouseBatch } from "@/lib/dataforseo/types";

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
  let mock = false;
  const quality: QualitySnapshot[] = [];
  const sinks: WarehouseBatch[] = [];
  const tracking: Record<string, unknown>[] = [];
  const errors: string[] = [];

  const queue = [...keywords];
  async function worker() {
    for (let kw = queue.shift(); kw; kw = queue.shift()) {
      try {
        const r = await checkRanks(kw.keyword, domains, ctx);
        cost += r.meta.cost;
        mock ||= r.meta.mock;
        quality.push(...r.quality);
        sinks.push(...r.sinks);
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
        const loc = { location_code: project.location, language_code: project.language, project_id: project.id, keyword: kw.keyword };
        tracking.push({ ...loc, domain: project.domain, is_competitor: false, position: own.position, url: own.url });
        for (const c of competitors) tracking.push({ ...loc, domain: c, is_competitor: true, position: r.data[c]?.position ?? null, url: r.data[c]?.url ?? null });
        done++;
      } catch (e) {
        errors.push(`${kw.keyword}: ${(e as Error).message}`);
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  await recordUsage(user.id, "rank_check", { units: done, apiCost: cost, cached: false });
  if (done) {
    const id = await recordIngestion({
      userId: user.id,
      feature: "rank_check",
      query: project.domain,
      ctx,
      result: { meta: { cost, cached: false, mock }, quality, sinks: [...sinks, { table: "rank_tracking", rows: tracking }] },
    });
    if (id) after(() => flushOutbox().catch((e) => console.error("[warehouse] flush", e)));
  }
  return json({ checked: done, errors });
});
