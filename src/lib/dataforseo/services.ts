import { cachedClean, dfsPost, type CacheEntry } from "./client";
import type * as R from "./raw";
import type {
  BacklinkProfile, Competitor, Ctx, DomainOverview, GapKeyword, KeywordRow, MarketReport, Meta, RankedKeyword,
  SerpAnalysis, ShareOfVoice, TrendData, WarehouseBatch,
} from "./types";
import {
  cleanBacklinks, cleanCompetitors, cleanDomainOverview, cleanGap, cleanKeywordList, cleanRankedKeywords, cleanSerp,
  cleanShareOfVoice, cleanTrends, toKeywordRow, type CleanKeyword,
} from "../pipeline/clean";
import type { QualitySnapshot } from "../pipeline/quality";

/** Résultat d'un service : données propres pour l'UI + rapport qualité + lots pour l'entrepôt. */
export type Result<D> = { data: D; meta: Meta; quality: QualitySnapshot[]; sinks: WarehouseBatch[] };

function loc(ctx: Ctx) {
  return { location_code: ctx.location, language_code: ctx.language };
}

function ctxCols(ctx: Ctx) {
  return { location_code: ctx.location, language_code: ctx.language };
}

function toResult<D>(e: CacheEntry<D> & { cached: boolean; mock: boolean }): Result<D> {
  return { data: e.data, meta: { cost: e.cost, cached: e.cached, mock: e.mock }, quality: e.quality, sinks: e.cached ? [] : e.sinks };
}

export function combine<D>(data: D, ...parts: Result<unknown>[]): Result<D> {
  return {
    data,
    meta: {
      cost: parts.reduce((s, p) => s + p.meta.cost, 0),
      cached: parts.every((p) => p.meta.cached),
      mock: parts.some((p) => p.meta.mock),
    },
    quality: parts.flatMap((p) => p.quality),
    sinks: parts.flatMap((p) => p.sinks),
  };
}

function keywordSinkRows(rows: CleanKeyword[], ctx: Ctx, source: string, seed: string | null) {
  return rows.map((k) => ({
    ...ctxCols(ctx),
    keyword: k.keyword,
    volume: k.volume,
    cpc: k.cpc,
    competition: k.competition,
    competition_level: k.competitionLevel,
    difficulty: k.difficulty,
    intent: k.intent,
    monthly_searches: k.monthly.map((m) => ({ month: m.month, volume: m.volume })),
    source,
    seed,
  }));
}

// ---------- Mots-clés ----------

async function keywordIdeasClean(seeds: string[], ctx: Ctx, limit: number) {
  const task = { keywords: seeds.slice(0, 20), ...loc(ctx), limit, include_serp_info: false, order_by: ["keyword_info.search_volume,desc"] };
  return cachedClean<CleanKeyword[]>("keyword_ideas", task, async () => {
    const r = await dfsPost<R.RawKeywordList>("/dataforseo_labs/google/keyword_ideas/live", task);
    const { rows, quality } = cleanKeywordList(r.result);
    return { data: rows, quality: [quality], cost: r.cost, sinks: [{ table: "keyword_metrics", rows: keywordSinkRows(rows, ctx, "keyword_ideas", seeds.join(", ")) }] };
  });
}

export async function keywordIdeas(seeds: string[], ctx: Ctx, limit = 100): Promise<Result<KeywordRow[]>> {
  const r = toResult(await keywordIdeasClean(seeds, ctx, limit));
  return { ...r, data: r.data.map(toKeywordRow) };
}

export async function keywordOverview(keywords: string[], ctx: Ctx): Promise<Result<KeywordRow[]>> {
  const task = { keywords: keywords.slice(0, 700), ...loc(ctx) };
  const e = await cachedClean<CleanKeyword[]>("keyword_overview", task, async () => {
    const r = await dfsPost<R.RawKeywordList>("/dataforseo_labs/google/keyword_overview/live", task);
    const { rows, quality } = cleanKeywordList(r.result);
    return { data: rows, quality: [quality], cost: r.cost, sinks: [{ table: "keyword_metrics", rows: keywordSinkRows(rows, ctx, "keyword_overview", null) }] };
  });
  const r = toResult(e);
  return { ...r, data: r.data.map(toKeywordRow) };
}

// ---------- Domaines ----------

export async function domainOverview(target: string, ctx: Ctx): Promise<Result<DomainOverview>> {
  const task = { target, ...loc(ctx) };
  return toResult(
    await cachedClean<DomainOverview>("domain_rank_overview", task, async () => {
      const r = await dfsPost<R.RawDomainRankOverview>("/dataforseo_labs/google/domain_rank_overview/live", task);
      const { overview: o, quality } = cleanDomainOverview(r.result, target);
      const b = Object.fromEntries(o.positions.map((p, i) => [["pos_1", "pos_2_3", "pos_4_10", "pos_11_20", "pos_21_50", "pos_51_100"][i], p.count]));
      return {
        data: o,
        quality: [quality],
        cost: r.cost,
        sinks: quality.rowsOut
          ? [{
              table: "domain_metrics",
              rows: [{
                ...ctxCols(ctx), domain: target, organic_keywords: o.organicKeywords, organic_traffic: o.organicTraffic, traffic_value: o.trafficValue,
                paid_keywords: o.paidKeywords, paid_traffic: o.paidTraffic, ...b,
                keywords_new: o.movement.new, keywords_up: o.movement.up, keywords_down: o.movement.down, keywords_lost: o.movement.lost,
              }],
            }]
          : [],
      };
    }),
  );
}

export async function rankedKeywords(target: string, ctx: Ctx, limit = 100): Promise<Result<RankedKeyword[]>> {
  const task = { target, ...loc(ctx), limit, order_by: ["ranked_serp_element.serp_item.etv,desc"] };
  return toResult(
    await cachedClean<RankedKeyword[]>("ranked_keywords", task, async () => {
      const r = await dfsPost<R.RawRankedKeywords>("/dataforseo_labs/google/ranked_keywords/live", task);
      const { rows, quality } = cleanRankedKeywords(r.result, target);
      return {
        data: rows.map(({ keywordData: _k, rankAbsolute: _r, ...x }) => x),
        quality: [quality],
        cost: r.cost,
        sinks: [
          { table: "domain_rankings", rows: rows.map((x) => ({ ...ctxCols(ctx), domain: target, keyword: x.keyword, position: x.position, rank_absolute: x.rankAbsolute, url: x.url, traffic: x.traffic, volume: x.keywordData.volume })) },
          { table: "keyword_metrics", rows: keywordSinkRows(rows.map((x) => x.keywordData), ctx, "ranked_keywords", target) },
        ],
      };
    }),
  );
}

export async function competitors(target: string, ctx: Ctx, limit = 20): Promise<Result<Competitor[]>> {
  const task = { target, ...loc(ctx), limit: limit + 1, exclude_top_domains: true };
  return toResult(
    await cachedClean<Competitor[]>("competitors_domain", task, async () => {
      const r = await dfsPost<R.RawCompetitorsDomain>("/dataforseo_labs/google/competitors_domain/live", task);
      const { rows, quality } = cleanCompetitors(r.result, target, limit);
      return {
        data: rows,
        quality: [quality],
        cost: r.cost,
        sinks: [{ table: "competitor_overlaps", rows: rows.map((c) => ({ ...ctxCols(ctx), domain: target, competitor: c.domain, intersections: c.intersections, avg_position: c.avgPosition, organic_traffic: c.organicTraffic, organic_keywords: c.organicKeywords })) }],
      };
    }),
  );
}

/** Mots-clés sur lesquels `competitor` est positionné et pas `target`. */
export async function keywordGap(target: string, competitor: string, ctx: Ctx, limit = 100): Promise<Result<GapKeyword[]>> {
  const task = { target1: competitor, target2: target, ...loc(ctx), intersections: false, limit, order_by: ["keyword_data.keyword_info.search_volume,desc"] };
  return toResult(
    await cachedClean<GapKeyword[]>("domain_intersection", task, async () => {
      const r = await dfsPost<R.RawDomainIntersection>("/dataforseo_labs/google/domain_intersection/live", task);
      const { rows, quality } = cleanGap(r.result);
      return {
        data: rows,
        quality: [quality],
        cost: r.cost,
        sinks: [{ table: "keyword_gaps", rows: rows.map((k) => ({ ...ctxCols(ctx), domain: target, competitor, keyword: k.keyword, competitor_position: k.competitorPosition, competitor_url: k.competitorUrl, your_position: k.yourPosition, volume: k.volume, difficulty: k.difficulty, cpc: k.cpc, intent: k.intent })) }],
      };
    }),
  );
}

// ---------- SERP ----------

function serpSink(s: SerpAnalysis, ctx: Ctx, device: string): WarehouseBatch {
  return {
    table: "serp_results",
    rows: s.items.map((i) => ({ ...ctxCols(ctx), keyword: s.keyword, device, position: i.position, rank_group: i.rankGroup, type: i.type, domain: i.domain, url: i.url, title: i.title, description: i.description, results_count: s.resultsCount })),
  };
}

export async function serpAnalysis(keyword: string, ctx: Ctx, depth = 20, device: "desktop" | "mobile" = "desktop"): Promise<Result<SerpAnalysis>> {
  const task = { keyword, ...loc(ctx), depth, device };
  return toResult(
    await cachedClean<SerpAnalysis>("serp_organic", task, async () => {
      const r = await dfsPost<R.RawSerp>("/serp/google/organic/live/advanced", task);
      const { serp, quality } = cleanSerp(r.result, keyword);
      return { data: serp, quality: [quality], cost: r.cost, sinks: [serpSink(serp, ctx, device)] };
    }),
  );
}

/** Positions organiques d'une liste de domaines sur un mot-clé, top 100 (jamais mis en cache). */
export async function checkRanks(keyword: string, domains: string[], ctx: Ctx) {
  const task = { keyword, ...loc(ctx), depth: 100 };
  const e = await cachedClean<Record<string, { position: number | null; url: string | null }>>(
    "rank_check",
    task,
    async () => {
      const r = await dfsPost<R.RawSerp>("/serp/google/organic/live/advanced", task);
      const { serp, quality } = cleanSerp(r.result, keyword);
      const organic = serp.items.filter((i) => i.type === "organic");
      const out: Record<string, { position: number | null; url: string | null }> = {};
      for (const d of domains) {
        const hit = organic.find((i) => i.domain === d || i.domain?.endsWith(`.${d}`));
        out[d] = { position: hit?.rankGroup ?? null, url: hit?.url ?? null };
      }
      return { data: out, quality: [quality], cost: r.cost, sinks: [serpSink(serp, ctx, "desktop")] };
    },
    { cache: false },
  );
  return toResult(e);
}

// ---------- Backlinks ----------

export async function backlinkProfile(target: string): Promise<Result<BacklinkProfile>> {
  const s = { target, include_subdomains: true };
  const rd = { target, limit: 25, order_by: ["rank,desc"] };
  return toResult(
    await cachedClean<BacklinkProfile>("backlinks", { s, rd }, async () => {
      const [a, b] = await Promise.all([
        dfsPost<R.RawBacklinksSummary>("/backlinks/summary/live", s),
        dfsPost<R.RawReferringDomains>("/backlinks/referring_domains/live", rd),
      ]);
      const { profile: p, quality } = cleanBacklinks(a.result, b.result, target);
      return {
        data: p,
        quality: [quality],
        cost: a.cost + b.cost,
        sinks: [
          { table: "backlink_profiles", rows: [{ domain: target, rank: p.rank, backlinks: p.backlinks, referring_domains: p.referringDomains, referring_ips: p.referringIps, broken_backlinks: p.brokenBacklinks, spam_score: p.spamScore, nofollow_domains: p.nofollowDomains }] },
          { table: "referring_domains", rows: p.topReferrers.map((t) => ({ domain: target, referring_domain: t.domain, rank: t.rank, backlinks: t.backlinks, first_seen: t.firstSeen })) },
        ],
      };
    }),
  );
}

// ---------- Tendances ----------

export async function trends(keywords: string[], ctx: Ctx, timeRange = "past_12_months"): Promise<Result<TrendData>> {
  const task = { keywords: keywords.slice(0, 5), location_code: ctx.location, language_code: ctx.language, time_range: timeRange, type: "web" };
  return toResult(
    await cachedClean<TrendData>("google_trends", task, async () => {
      const r = await dfsPost<R.RawTrends>("/keywords_data/google_trends/explore/live", task);
      const { trend, quality } = cleanTrends(r.result, keywords);
      return {
        data: trend,
        quality: [quality],
        cost: r.cost,
        sinks: [{
          table: "search_trends",
          rows: trend.points.flatMap((p) => trend.keywords.map((k, i) => ({ ...ctxCols(ctx), keyword: k, date: p.date, value: p.values[i], time_range: timeRange, compared_with: trend.keywords.filter((x) => x !== k) }))),
        }],
      };
    }),
  );
}

// ---------- Rapport de marché ----------

export async function serpShareOfVoice(keywords: string[], ctx: Ctx, seed: string, limit = 15): Promise<Result<ShareOfVoice[]>> {
  const task = { keywords: keywords.slice(0, 200), ...loc(ctx), limit, item_types: ["organic"] };
  return toResult(
    await cachedClean<ShareOfVoice[]>("serp_competitors", task, async () => {
      const r = await dfsPost<R.RawSerpCompetitors>("/dataforseo_labs/google/serp_competitors/live", task);
      const { rows, quality } = cleanShareOfVoice(r.result);
      return {
        data: rows,
        quality: [quality],
        cost: r.cost,
        sinks: [{ table: "serp_share_of_voice", rows: rows.map((s) => ({ ...ctxCols(ctx), seed, domain: s.domain, visibility: s.visibility, share: s.share, traffic: s.traffic, keywords: s.keywords, avg_position: s.avgPosition, keywords_analyzed: task.keywords.length })) }],
      };
    }),
  );
}

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

export async function marketReport(seed: string, ctx: Ctx): Promise<Result<MarketReport>> {
  const ideas = await keywordIdeas([seed], ctx, 200);
  const rows = ideas.data;
  const sov = await serpShareOfVoice(rows.length ? rows.slice(0, 100).map((r) => r.keyword) : [seed], ctx, seed);

  const volume = rows.reduce((s, r) => s + r.volume, 0);
  const withCpc = rows.filter((r) => r.cpc != null);
  const withKd = rows.filter((r) => r.difficulty != null);

  const intentMap = new Map<string, { volume: number; keywords: number }>();
  for (const r of rows) {
    const k = r.intent ?? "unknown";
    const e = intentMap.get(k) ?? { volume: 0, keywords: 0 };
    e.volume += r.volume;
    e.keywords += 1;
    intentMap.set(k, e);
  }

  const bands = [
    { band: "Facile (0–29)", min: 0, max: 29 },
    { band: "Moyen (30–49)", min: 30, max: 49 },
    { band: "Difficile (50–69)", min: 50, max: 69 },
    { band: "Très difficile (70+)", min: 70, max: 100 },
  ];

  // Saisonnalité agrégée sur les 12 derniers mois disponibles.
  const now = new Date();
  const seasonality = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 12 + i, 1);
    return {
      month: `${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`,
      volume: rows.reduce((s, r) => s + (r.trend.length === 12 ? r.trend[i] : r.volume), 0),
    };
  });

  // Opportunités : volume élevé, difficulté faible, intention commerciale/transactionnelle favorisée.
  const opportunities = rows
    .filter((r) => r.difficulty != null && r.difficulty < 40 && r.volume > 0)
    .map((r) => ({ r, score: (r.volume * (r.intent === "commercial" || r.intent === "transactional" ? 1.5 : 1)) / (1 + (r.difficulty ?? 0)) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 15)
    .map((x) => x.r);

  return combine<MarketReport>(
    {
      seed,
      totals: {
        keywords: rows.length,
        volume,
        avgCpc: withCpc.length ? withCpc.reduce((s, r) => s + (r.cpc ?? 0), 0) / withCpc.length : null,
        avgDifficulty: withKd.length ? withKd.reduce((s, r) => s + (r.difficulty ?? 0), 0) / withKd.length : null,
        marketValue: rows.reduce((s, r) => s + r.volume * (r.cpc ?? 0), 0),
      },
      intents: [...intentMap.entries()].map(([intent, v]) => ({ intent, ...v })).sort((a, b) => b.volume - a.volume),
      difficulty: bands.map((b) => ({
        band: b.band,
        keywords: withKd.filter((r) => (r.difficulty ?? 0) >= b.min && (r.difficulty ?? 0) <= b.max).length,
      })),
      topKeywords: rows.slice(0, 20),
      opportunities,
      shareOfVoice: sov.data,
      seasonality,
    },
    ideas,
    sov,
  );
}
