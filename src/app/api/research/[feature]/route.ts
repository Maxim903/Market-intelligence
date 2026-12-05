import { after } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiUser, HttpError, json, route } from "@/lib/api";
import { isValidMarket } from "@/lib/locations";
import { normalizeDomain } from "@/lib/format";
import { assertCredits, getUsageSummary, recordUsage } from "@/lib/usage";
import type { Feature } from "@/lib/plans";
import * as dfs from "@/lib/dataforseo/services";
import { recordIngestion } from "@/lib/warehouse/ingest";
import { flushOutbox } from "@/lib/warehouse/flush";

const ctxSchema = z.object({
  location: z.coerce.number().int().default(2250),
  language: z.string().min(2).max(5).default("fr"),
});

const domain = z.string().trim().min(3, "Domaine requis").transform(normalizeDomain).refine((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d), "Domaine invalide");
const keyword = z.string().trim().min(2, "Mot-clé requis").max(120).transform((s) => s.toLowerCase());

const handlers = {
  keywords: {
    schema: z.object({ keyword }),
    query: (b: { keyword: string }) => b.keyword,
    run: (b: { keyword: string }, ctx: z.infer<typeof ctxSchema>) => dfs.keywordIdeas([b.keyword], ctx, 100),
  },
  domain: {
    schema: z.object({ domain }),
    query: (b: { domain: string }) => b.domain,
    run: async (b: { domain: string }, ctx: z.infer<typeof ctxSchema>) => {
      const [overview, keywords] = await Promise.all([dfs.domainOverview(b.domain, ctx), dfs.rankedKeywords(b.domain, ctx, 100)]);
      return dfs.combine({ overview: overview.data, keywords: keywords.data }, overview, keywords);
    },
  },
  competitors: {
    schema: z.object({ domain }),
    query: (b: { domain: string }) => b.domain,
    run: (b: { domain: string }, ctx: z.infer<typeof ctxSchema>) => dfs.competitors(b.domain, ctx, 20),
  },
  gap: {
    schema: z.object({ domain, competitor: domain }),
    query: (b: { domain: string; competitor: string }) => `${b.domain} vs ${b.competitor}`,
    run: (b: { domain: string; competitor: string }, ctx: z.infer<typeof ctxSchema>) => dfs.keywordGap(b.domain, b.competitor, ctx, 100),
  },
  serp: {
    schema: z.object({ keyword, device: z.enum(["desktop", "mobile"]).default("desktop") }),
    query: (b: { keyword: string }) => b.keyword,
    run: (b: { keyword: string; device: "desktop" | "mobile" }, ctx: z.infer<typeof ctxSchema>) => dfs.serpAnalysis(b.keyword, ctx, 20, b.device),
  },
  backlinks: {
    schema: z.object({ domain }),
    query: (b: { domain: string }) => b.domain,
    run: (b: { domain: string }) => dfs.backlinkProfile(b.domain),
  },
  trends: {
    schema: z.object({
      keywords: z.array(keyword).min(1, "Au moins un mot-clé").max(5, "5 mots-clés maximum"),
      timeRange: z.enum(["past_30_days", "past_90_days", "past_12_months", "past_5_years"]).default("past_12_months"),
    }),
    query: (b: { keywords: string[] }) => b.keywords.join(", "),
    run: (b: { keywords: string[]; timeRange: string }, ctx: z.infer<typeof ctxSchema>) => dfs.trends(b.keywords, ctx, b.timeRange),
  },
  market: {
    schema: z.object({ keyword }),
    query: (b: { keyword: string }) => b.keyword,
    run: (b: { keyword: string }, ctx: z.infer<typeof ctxSchema>) => dfs.marketReport(b.keyword, ctx),
  },
} as const;

type Handler = { schema: z.ZodTypeAny; query: (b: never) => string; run: (b: never, ctx: z.infer<typeof ctxSchema>) => Promise<dfs.Result<unknown>> };

export const POST = route(async (req: Request, { params }: { params: Promise<{ feature: string }> }) => {
  const { feature } = await params;
  const h = (handlers as Record<string, Handler>)[feature];
  if (!h) throw new HttpError(404, "Fonctionnalité inconnue");

  const user = await apiUser();
  const raw = await req.json();
  const ctx = ctxSchema.parse(raw);
  if (feature !== "backlinks" && !isValidMarket(ctx.location, ctx.language)) throw new HttpError(400, "Marché / langue non supporté");
  const body = h.schema.parse(raw);

  await assertCredits(user.id, user.plan, feature as Feature);
  const result = await h.run(body as never, ctx);
  const query = h.query(body as never);
  await recordUsage(user.id, feature as Feature, { apiCost: result.meta.cost, cached: result.meta.cached });
  await prisma.savedSearch.create({ data: { userId: user.id, feature, query, params: JSON.stringify(ctx) } });

  // Journal + rapport qualité + mise en file pour BigQuery ; l'envoi se fait après la réponse.
  const ingestionId = await recordIngestion({ userId: user.id, feature, query, ctx: feature === "backlinks" ? undefined : ctx, result });
  if (ingestionId) after(() => flushOutbox().catch((e) => console.error("[warehouse] flush", e)));

  return json({ data: result.data, meta: result.meta, quality: result.quality, usage: await getUsageSummary(user.id, user.plan) });
});
