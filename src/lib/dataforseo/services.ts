import { dfsPost } from "./client";
import type * as R from "./raw";
import type {
  BacklinkProfile, Competitor, Ctx, DomainOverview, GapKeyword, Intent, KeywordRow, MarketReport, Meta,
  RankedKeyword, SerpAnalysis, ShareOfVoice, TrendData,
} from "./types";

type WithMeta<T> = { data: T; meta: Meta };

function mergeMeta(...metas: Meta[]): Meta {
  return {
    cost: metas.reduce((s, m) => s + m.cost, 0),
    cached: metas.every((m) => m.cached),
    mock: metas.some((m) => m.mock),
  };
}

function loc(ctx: Ctx) {
  return { location_code: ctx.location, language_code: ctx.language };
}

const INTENTS = new Set(["informational", "navigational", "commercial", "transactional"]);

function toKeywordRow(k: R.RawLabsKeyword): KeywordRow {
  const info = k.keyword_info;
  const months = [...(info?.monthly_searches ?? [])]
    .sort((a, b) => a.year - b.year || a.month - b.month)
    .slice(-12)
    .map((m) => m.search_volume ?? 0);
  const intent = k.search_intent_info?.main_intent ?? null;
  return {
    keyword: k.keyword,
    volume: info?.search_volume ?? 0,
    cpc: info?.cpc ?? null,
    competition: info?.competition ?? null,
    difficulty: k.keyword_properties?.keyword_difficulty ?? null,
    intent: intent && INTENTS.has(intent) ? (intent as Intent) : null,
    trend: months,
  };
}

function positionBuckets(m: R.RawOrganicMetrics = {}) {
  return [
    { label: "1", count: m.pos_1 ?? 0 },
    { label: "2–3", count: m.pos_2_3 ?? 0 },
    { label: "4–10", count: m.pos_4_10 ?? 0 },
    { label: "11–20", count: m.pos_11_20 ?? 0 },
    { label: "21–50", count: (m.pos_21_30 ?? 0) + (m.pos_31_40 ?? 0) + (m.pos_41_50 ?? 0) },
    {
      label: "51–100",
      count: (m.pos_51_60 ?? 0) + (m.pos_61_70 ?? 0) + (m.pos_71_80 ?? 0) + (m.pos_81_90 ?? 0) + (m.pos_91_100 ?? 0),
    },
  ];
}

// ---------- Mots-clés ----------

export async function keywordIdeas(seeds: string[], ctx: Ctx, limit = 100): Promise<WithMeta<KeywordRow[]>> {
  const r = await dfsPost<R.RawKeywordList>("/dataforseo_labs/google/keyword_ideas/live", {
    keywords: seeds.slice(0, 20),
    ...loc(ctx),
    limit,
    include_serp_info: false,
    order_by: ["keyword_info.search_volume,desc"],
  });
  const rows = (r.result.items ?? []).map(toKeywordRow);
  return { data: rows, meta: r };
}

export async function keywordOverview(keywords: string[], ctx: Ctx): Promise<WithMeta<KeywordRow[]>> {
  const r = await dfsPost<R.RawKeywordList>("/dataforseo_labs/google/keyword_overview/live", {
    keywords: keywords.slice(0, 700),
    ...loc(ctx),
  });
  return { data: (r.result.items ?? []).map(toKeywordRow), meta: r };
}

// ---------- Domaines ----------

export async function domainOverview(target: string, ctx: Ctx): Promise<WithMeta<DomainOverview>> {
  const r = await dfsPost<R.RawDomainRankOverview>("/dataforseo_labs/google/domain_rank_overview/live", { target, ...loc(ctx) });
  const m = r.result.items?.[0]?.metrics;
  const o = m?.organic ?? {};
  const p = m?.paid ?? {};
  return {
    data: {
      target,
      organicKeywords: o.count ?? 0,
      organicTraffic: o.etv ?? 0,
      trafficValue: o.estimated_paid_traffic_cost ?? 0,
      paidKeywords: p.count ?? 0,
      paidTraffic: p.etv ?? 0,
      positions: positionBuckets(o),
      movement: { new: o.is_new ?? 0, up: o.is_up ?? 0, down: o.is_down ?? 0, lost: o.is_lost ?? 0 },
    },
    meta: r,
  };
}

export async function rankedKeywords(target: string, ctx: Ctx, limit = 100): Promise<WithMeta<RankedKeyword[]>> {
  const r = await dfsPost<R.RawRankedKeywords>("/dataforseo_labs/google/ranked_keywords/live", {
    target,
    ...loc(ctx),
    limit,
    order_by: ["ranked_serp_element.serp_item.etv,desc"],
  });
  const rows = (r.result.items ?? []).map((it) => {
    const k = toKeywordRow(it.keyword_data);
    const s = it.ranked_serp_element.serp_item;
    return {
      keyword: k.keyword,
      position: s.rank_group,
      url: s.url,
      volume: k.volume,
      difficulty: k.difficulty,
      cpc: k.cpc,
      traffic: s.etv ?? 0,
      intent: k.intent,
    };
  });
  return { data: rows, meta: r };
}

export async function competitors(target: string, ctx: Ctx, limit = 20): Promise<WithMeta<Competitor[]>> {
  const r = await dfsPost<R.RawCompetitorsDomain>("/dataforseo_labs/google/competitors_domain/live", {
    target,
    ...loc(ctx),
    limit: limit + 1,
    exclude_top_domains: true,
  });
  const rows = (r.result.items ?? [])
    .filter((c) => c.domain !== target)
    .slice(0, limit)
    .map((c) => ({
      domain: c.domain,
      intersections: c.intersections,
      avgPosition: c.avg_position,
      organicTraffic: c.full_domain_metrics?.organic?.etv ?? c.metrics?.organic?.etv ?? 0,
      organicKeywords: c.full_domain_metrics?.organic?.count ?? c.metrics?.organic?.count ?? 0,
    }));
  return { data: rows, meta: r };
}

/** Mots-clés sur lesquels `competitor` est positionné et pas `target`. */
export async function keywordGap(target: string, competitor: string, ctx: Ctx, limit = 100): Promise<WithMeta<GapKeyword[]>> {
  const r = await dfsPost<R.RawDomainIntersection>("/dataforseo_labs/google/domain_intersection/live", {
    target1: competitor,
    target2: target,
    ...loc(ctx),
    intersections: false,
    limit,
    order_by: ["keyword_data.keyword_info.search_volume,desc"],
  });
  const rows = (r.result.items ?? []).map((it) => ({
    ...toKeywordRow(it.keyword_data),
    competitorPosition: it.first_domain_serp_element?.rank_group ?? null,
    competitorUrl: it.first_domain_serp_element?.url ?? null,
    yourPosition: it.second_domain_serp_element?.rank_group ?? null,
  }));
  return { data: rows, meta: r };
}

// ---------- SERP ----------

export async function serpAnalysis(keyword: string, ctx: Ctx, depth = 20, device: "desktop" | "mobile" = "desktop"): Promise<WithMeta<SerpAnalysis>> {
  const r = await dfsPost<R.RawSerp>("/serp/google/organic/live/advanced", { keyword, ...loc(ctx), depth, device });
  return {
    data: {
      keyword,
      resultsCount: r.result.se_results_count ?? 0,
      features: (r.result.item_types ?? []).filter((t) => t !== "organic"),
      items: (r.result.items ?? []).map((i) => ({
        position: i.rank_absolute,
        type: i.type,
        domain: i.domain ?? null,
        title: i.title ?? null,
        url: i.url ?? null,
        description: i.description ?? null,
      })),
    },
    meta: r,
  };
}

/** Positions organiques (rank_group) d'une liste de domaines sur un mot-clé, top 100. */
export async function checkRanks(keyword: string, domains: string[], ctx: Ctx) {
  const r = await dfsPost<R.RawSerp>(
    "/serp/google/organic/live/advanced",
    { keyword, ...loc(ctx), depth: 100 },
    { cache: false },
  );
  const organic = (r.result.items ?? []).filter((i) => i.type === "organic");
  const out: Record<string, { position: number | null; url: string | null }> = {};
  for (const d of domains) {
    const hit = organic.find((i) => i.domain === d || i.domain?.endsWith(`.${d}`));
    out[d] = { position: hit?.rank_group ?? null, url: hit?.url ?? null };
  }
  return { data: out, meta: r as Meta };
}

// ---------- Backlinks ----------

export async function backlinkProfile(target: string): Promise<WithMeta<BacklinkProfile>> {
  const [s, rd] = await Promise.all([
    dfsPost<R.RawBacklinksSummary>("/backlinks/summary/live", { target, include_subdomains: true }),
    dfsPost<R.RawReferringDomains>("/backlinks/referring_domains/live", { target, limit: 25, order_by: ["rank,desc"] }),
  ]);
  const x = s.result;
  const toList = (o: Record<string, number> | undefined) =>
    Object.entries(o ?? {}).sort((a, b) => b[1] - a[1]);
  return {
    data: {
      target,
      rank: x.rank ?? 0,
      backlinks: x.backlinks ?? 0,
      referringDomains: x.referring_domains ?? 0,
      referringIps: x.referring_ips ?? 0,
      brokenBacklinks: x.broken_backlinks ?? 0,
      spamScore: x.backlinks_spam_score ?? 0,
      nofollowDomains: x.referring_domains_nofollow ?? 0,
      linkTypes: toList(x.referring_links_types).map(([type, count]) => ({ type, count })),
      tlds: toList(x.referring_links_tld).slice(0, 8).map(([tld, count]) => ({ tld, count })),
      topReferrers: (rd.result.items ?? []).map((i) => ({
        domain: i.domain,
        rank: i.rank,
        backlinks: i.backlinks,
        firstSeen: i.first_seen ?? null,
      })),
    },
    meta: mergeMeta(s, rd),
  };
}

// ---------- Tendances ----------

export async function trends(keywords: string[], ctx: Ctx, timeRange = "past_12_months"): Promise<WithMeta<TrendData>> {
  const r = await dfsPost<R.RawTrends>("/keywords_data/google_trends/explore/live", {
    keywords: keywords.slice(0, 5),
    location_code: ctx.location,
    language_code: ctx.language,
    time_range: timeRange,
    type: "web",
  });
  const graph = r.result.items?.find((i) => i.type === "google_trends_graph");
  return {
    data: {
      keywords: graph?.keywords ?? keywords,
      points: (graph?.data ?? []).filter((d) => !d.missing_data).map((d) => ({ date: d.date_from, values: d.values })),
      averages: graph?.averages ?? [],
    },
    meta: r,
  };
}

// ---------- Rapport de marché ----------

export async function serpShareOfVoice(keywords: string[], ctx: Ctx, limit = 15): Promise<WithMeta<ShareOfVoice[]>> {
  const r = await dfsPost<R.RawSerpCompetitors>("/dataforseo_labs/google/serp_competitors/live", {
    keywords: keywords.slice(0, 200),
    ...loc(ctx),
    limit,
    item_types: ["organic"],
  });
  const items = r.result.items ?? [];
  const totalVis = items.reduce((s, i) => s + (i.visibility ?? 0), 0) || 1;
  return {
    data: items.map((i) => ({
      domain: i.domain,
      visibility: i.visibility ?? 0,
      share: (i.visibility ?? 0) / totalVis,
      traffic: i.etv ?? 0,
      keywords: i.keywords_count ?? 0,
      avgPosition: i.avg_position ?? 0,
    })),
    meta: r,
  };
}

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

export async function marketReport(seed: string, ctx: Ctx): Promise<WithMeta<MarketReport>> {
  const ideas = await keywordIdeas([seed], ctx, 200);
  const rows = ideas.data;
  const sov = await serpShareOfVoice(rows.slice(0, 100).map((r) => r.keyword).concat(rows.length ? [] : [seed]), ctx);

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

  // Saisonnalité agrégée : somme des volumes mensuels de tous les mots-clés, sur 12 mois.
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

  return {
    data: {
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
    meta: mergeMeta(ideas.meta, sov.meta),
  };
}
