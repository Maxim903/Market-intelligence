/**
 * Nettoyage des réponses DataForSEO, entité par entité. Chaque fonction :
 *  - valide et normalise chaque champ (primitives.ts),
 *  - rejette les lignes inexploitables (mot-clé/domaine/URL invalide, doublon…),
 *  - renvoie des données propres + un rapport de qualité.
 * Ces données propres sont les seules à être mises en cache, enregistrées en base
 * ou envoyées vers l'entrepôt BigQuery.
 */
import type * as R from "../dataforseo/raw";
import type {
  BacklinkProfile, Competitor, DomainOverview, GapKeyword, KeywordRow, RankedKeyword, SerpAnalysis, ShareOfVoice, TrendData,
} from "../dataforseo/types";
import { QualityReport } from "./quality";
import {
  cleanDate, cleanDomain, cleanInt, cleanIntent, cleanKeyword, cleanNumber, cleanText, cleanUrl, dedupeBy, type CleanIntent,
} from "./primitives";

// Bornes métier. Au-delà de `outlier`, la valeur est considérée comme corrompue.
const VOLUME = { min: 0, outlier: 2_000_000_000 };
const CPC = { min: 0, outlier: 1_000, decimals: 2 };
const COMPETITION = { min: 0, max: 1, decimals: 4 };
const DIFFICULTY = { min: 0, max: 100 };
const POSITION = { min: 1, max: 200 };
const COUNT = { min: 0, outlier: 1e13 };

export type MonthlyVolume = { month: string; volume: number }; // month = "YYYY-MM-01"

export type CleanKeyword = {
  keyword: string;
  volume: number | null;
  cpc: number | null;
  competition: number | null;
  competitionLevel: "LOW" | "MEDIUM" | "HIGH" | null;
  difficulty: number | null;
  intent: CleanIntent | null;
  monthly: MonthlyVolume[];
};

function cleanMonthly(v: unknown, q: QualityReport): MonthlyVolume[] {
  if (!Array.isArray(v)) return [];
  const now = new Date();
  const maxKey = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const map = new Map<string, number>();
  for (const m of v as { year?: unknown; month?: unknown; search_volume?: unknown }[]) {
    const y = cleanInt(m?.year);
    const mo = cleanInt(m?.month);
    const vol = cleanInt(m?.search_volume, VOLUME, q, "monthly.volume");
    if (y == null || mo == null || mo < 1 || mo > 12 || y < 2000 || y * 12 + mo - 1 > maxKey || vol == null) {
      q.fix("monthly.invalid_point");
      continue;
    }
    const key = `${y}-${String(mo).padStart(2, "0")}-01`;
    if (map.has(key)) q.fix("monthly.duplicate");
    map.set(key, vol);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, volume]) => ({ month, volume }));
}

function cleanLevel(v: unknown): CleanKeyword["competitionLevel"] {
  const s = typeof v === "string" ? v.toUpperCase() : null;
  return s === "LOW" || s === "MEDIUM" || s === "HIGH" ? s : null;
}

export function cleanLabsKeyword(k: R.RawLabsKeyword | null | undefined, q: QualityReport): CleanKeyword | null {
  const keyword = cleanKeyword(k?.keyword, q);
  if (!keyword) {
    q.drop("invalid_keyword");
    return null;
  }
  const info = k?.keyword_info ?? null;
  const volume = cleanInt(info?.search_volume, VOLUME, q, "volume");
  const competition = cleanNumber(info?.competition, COMPETITION, q, "competition");
  return {
    keyword,
    volume,
    cpc: cleanNumber(info?.cpc, CPC, q, "cpc"),
    competition,
    competitionLevel: cleanLevel(info?.competition_level) ?? (competition == null ? null : competition > 0.66 ? "HIGH" : competition > 0.33 ? "MEDIUM" : "LOW"),
    difficulty: cleanInt(k?.keyword_properties?.keyword_difficulty, DIFFICULTY, q, "difficulty"),
    intent: cleanIntent(k?.search_intent_info?.main_intent, q),
    monthly: cleanMonthly(info?.monthly_searches, q),
  };
}

/** En cas de doublon, on garde la version la plus renseignée (volume le plus élevé). */
const preferRicher = (a: CleanKeyword, b: CleanKeyword) => ((b.volume ?? -1) > (a.volume ?? -1) ? b : a);

export function toKeywordRow(c: CleanKeyword): KeywordRow {
  return {
    keyword: c.keyword,
    volume: c.volume ?? 0,
    cpc: c.cpc,
    competition: c.competition,
    difficulty: c.difficulty,
    intent: c.intent,
    trend: c.monthly.slice(-12).map((m) => m.volume),
  };
}

export function cleanKeywordList(raw: R.RawKeywordList | null | undefined) {
  const q = new QualityReport("keywords");
  const items = raw?.items ?? [];
  q.rowsIn = items.length;
  const rows = dedupeBy(
    items.map((k) => cleanLabsKeyword(k, q)).filter((k): k is CleanKeyword => !!k),
    (k) => k.keyword,
    q,
    preferRicher,
  ).sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0));
  q.rowsOut = rows.length;
  return { rows, quality: q.toJSON() };
}

// ---------- Domaines ----------

export function cleanDomainOverview(raw: R.RawDomainRankOverview | null | undefined, target: string) {
  const q = new QualityReport("domain_overview");
  const m = raw?.items?.[0]?.metrics;
  q.rowsIn = raw?.items?.length ?? 0;
  const n = (v: unknown, f: string) => cleanInt(v, COUNT, q, f) ?? 0;
  const o = (m?.organic ?? {}) as Record<string, unknown>;
  const p = (m?.paid ?? {}) as Record<string, unknown>;
  const sum = (...keys: string[]) => keys.reduce((s, k) => s + n(o[k], `organic.${k}`), 0);
  const overview: DomainOverview = {
    target,
    organicKeywords: n(o.count, "organic.count"),
    organicTraffic: cleanNumber(o.etv, { min: 0, outlier: 1e12, decimals: 2 }, q, "organic.etv") ?? 0,
    trafficValue: cleanNumber(o.estimated_paid_traffic_cost, { min: 0, outlier: 1e12, decimals: 2 }, q, "organic.value") ?? 0,
    paidKeywords: n(p.count, "paid.count"),
    paidTraffic: cleanNumber(p.etv, { min: 0, outlier: 1e12, decimals: 2 }, q, "paid.etv") ?? 0,
    positions: [
      { label: "1", count: sum("pos_1") },
      { label: "2–3", count: sum("pos_2_3") },
      { label: "4–10", count: sum("pos_4_10") },
      { label: "11–20", count: sum("pos_11_20") },
      { label: "21–50", count: sum("pos_21_30", "pos_31_40", "pos_41_50") },
      { label: "51–100", count: sum("pos_51_60", "pos_61_70", "pos_71_80", "pos_81_90", "pos_91_100") },
    ],
    movement: { new: n(o.is_new, "is_new"), up: n(o.is_up, "is_up"), down: n(o.is_down, "is_down"), lost: n(o.is_lost, "is_lost") },
  };
  // Cohérence : la somme des tranches ne peut pas dépasser le total de mots-clés.
  const bucketTotal = overview.positions.reduce((s, b) => s + b.count, 0);
  if (bucketTotal > overview.organicKeywords) {
    q.fix("organic.count_inconsistent");
    overview.organicKeywords = bucketTotal;
  }
  q.rowsOut = m ? 1 : 0;
  if (!m) q.drop("no_metrics");
  return { overview, quality: q.toJSON() };
}

export type CleanRanked = RankedKeyword & { rankAbsolute: number | null; keywordData: CleanKeyword };

export function cleanRankedKeywords(raw: R.RawRankedKeywords | null | undefined, target: string) {
  const q = new QualityReport("ranked_keywords");
  const items = raw?.items ?? [];
  q.rowsIn = items.length;
  const out: CleanRanked[] = [];
  for (const it of items) {
    const k = cleanLabsKeyword(it?.keyword_data, q);
    if (!k) continue;
    const s = it?.ranked_serp_element?.serp_item;
    const position = cleanInt(s?.rank_group, POSITION, q, "position");
    const url = cleanUrl(s?.url, q);
    if (position == null) {
      q.drop("missing_position");
      continue;
    }
    if (!url) {
      q.drop("invalid_url");
      continue;
    }
    // L'URL doit appartenir au domaine analysé (sinon ligne incohérente).
    const host = cleanDomain(url);
    if (host && host !== target && !host.endsWith(`.${target}`)) {
      q.drop("foreign_url");
      continue;
    }
    out.push({
      keyword: k.keyword,
      position,
      rankAbsolute: cleanInt(s?.rank_absolute, POSITION, q, "rank_absolute"),
      url,
      volume: k.volume ?? 0,
      difficulty: k.difficulty,
      cpc: k.cpc,
      traffic: cleanNumber(s?.etv, { min: 0, outlier: 1e10, decimals: 2 }, q, "etv") ?? 0,
      intent: k.intent,
      keywordData: k,
    });
  }
  const rows = dedupeBy(out, (r) => `${r.keyword}|${r.url}`, q, (a, b) => (b.position < a.position ? b : a)).sort((a, b) => b.traffic - a.traffic);
  q.rowsOut = rows.length;
  return { rows, quality: q.toJSON() };
}

export function cleanCompetitors(raw: R.RawCompetitorsDomain | null | undefined, target: string, limit: number) {
  const q = new QualityReport("competitors");
  const items = raw?.items ?? [];
  q.rowsIn = items.length;
  const out: Competitor[] = [];
  for (const c of items) {
    const domain = cleanDomain(c?.domain, q);
    if (!domain) {
      q.drop("invalid_domain");
      continue;
    }
    if (domain === target) {
      q.drop("self");
      continue;
    }
    const intersections = cleanInt(c?.intersections, COUNT, q, "intersections");
    if (!intersections) {
      q.drop("no_intersection");
      continue;
    }
    const org = c?.full_domain_metrics?.organic ?? c?.metrics?.organic;
    out.push({
      domain,
      intersections,
      avgPosition: cleanNumber(c?.avg_position, { min: 1, max: 100, decimals: 2 }, q, "avg_position") ?? 0,
      organicTraffic: cleanNumber(org?.etv, { min: 0, outlier: 1e12, decimals: 2 }, q, "etv") ?? 0,
      organicKeywords: cleanInt(org?.count, COUNT, q, "count") ?? 0,
    });
  }
  const rows = dedupeBy(out, (c) => c.domain, q, (a, b) => (b.intersections > a.intersections ? b : a))
    .sort((a, b) => b.intersections - a.intersections)
    .slice(0, limit);
  q.rowsOut = rows.length;
  return { rows, quality: q.toJSON() };
}

export function cleanGap(raw: R.RawDomainIntersection | null | undefined) {
  const q = new QualityReport("keyword_gap");
  const items = raw?.items ?? [];
  q.rowsIn = items.length;
  const out: GapKeyword[] = [];
  for (const it of items) {
    const k = cleanLabsKeyword(it?.keyword_data, q);
    if (!k) continue;
    const first = it?.first_domain_serp_element;
    const competitorPosition = cleanInt(first?.rank_group, POSITION, q, "competitor_position");
    if (competitorPosition == null) {
      q.drop("missing_competitor_position");
      continue;
    }
    out.push({
      ...toKeywordRow(k),
      competitorPosition,
      competitorUrl: cleanUrl(first?.url, q),
      yourPosition: cleanInt(it?.second_domain_serp_element?.rank_group, POSITION, q, "your_position"),
    });
  }
  const rows = dedupeBy(out, (r) => r.keyword, q).sort((a, b) => b.volume - a.volume);
  q.rowsOut = rows.length;
  return { rows, quality: q.toJSON() };
}

// ---------- SERP ----------

const SERP_TYPES = /^[a-z_]{2,40}$/;

export function cleanSerp(raw: R.RawSerp | null | undefined, keyword: string) {
  const q = new QualityReport("serp");
  const items = raw?.items ?? [];
  q.rowsIn = items.length;
  const out: SerpAnalysis["items"] = [];
  for (const i of items) {
    const type = typeof i?.type === "string" && SERP_TYPES.test(i.type) ? i.type : null;
    const position = cleanInt(i?.rank_absolute, { min: 1, max: 1000 }, q, "rank_absolute");
    if (!type || position == null) {
      q.drop("invalid_item");
      continue;
    }
    const url = cleanUrl(i.url, q);
    const domain = cleanDomain(i.domain ?? url, q);
    if (type === "organic" && (!url || !domain)) {
      q.drop("organic_without_url");
      continue;
    }
    out.push({
      position,
      type,
      rankGroup: cleanInt(i.rank_group, { min: 1, max: 1000 }, q, "rank_group"),
      domain,
      title: cleanText(i.title, 300, q, "title"),
      url,
      description: cleanText(i.description, 600, q, "description"),
    });
  }
  const rows = dedupeBy(out, (r) => `${r.type}|${r.position}`, q).sort((a, b) => a.position - b.position);
  q.rowsOut = rows.length;
  const features = [...new Set((raw?.item_types ?? []).filter((t) => typeof t === "string" && SERP_TYPES.test(t) && t !== "organic"))];
  return {
    serp: { keyword, resultsCount: cleanInt(raw?.se_results_count, COUNT, q, "results_count") ?? 0, features, items: rows } satisfies SerpAnalysis,
    quality: q.toJSON(),
  };
}

// ---------- Backlinks ----------

export function cleanBacklinks(summary: R.RawBacklinksSummary | null | undefined, referrers: R.RawReferringDomains | null | undefined, target: string) {
  const q = new QualityReport("backlinks");
  const s = summary ?? {};
  const n = (v: unknown, f: string) => cleanInt(v, COUNT, q, f) ?? 0;
  const list = (o: unknown, key: (k: string) => string | null) => {
    const m = new Map<string, number>();
    if (o && typeof o === "object")
      for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
        const kk = key(k);
        const vv = cleanInt(v, COUNT);
        if (!kk || !vv) continue;
        m.set(kk, (m.get(kk) ?? 0) + vv);
      }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const items = referrers?.items ?? [];
  q.rowsIn = items.length + 1;
  const top = dedupeBy(
    items.flatMap((i) => {
      const domain = cleanDomain(i?.domain, q);
      if (!domain || domain === target) {
        q.drop(domain ? "self" : "invalid_domain");
        return [];
      }
      return [{ domain, rank: cleanInt(i.rank, { min: 0, max: 1000 }, q, "rank") ?? 0, backlinks: n(i.backlinks, "backlinks"), firstSeen: cleanDate(i.first_seen, q, "first_seen") }];
    }),
    (r) => r.domain,
    q,
  ).sort((a, b) => b.rank - a.rank);

  const referringDomains = n(s.referring_domains, "referring_domains");
  let nofollow = n(s.referring_domains_nofollow, "referring_domains_nofollow");
  if (nofollow > referringDomains) {
    q.fix("nofollow_inconsistent");
    nofollow = referringDomains;
  }
  const profile: BacklinkProfile = {
    target,
    rank: cleanInt(s.rank, { min: 0, max: 1000 }, q, "rank") ?? 0,
    backlinks: n(s.backlinks, "backlinks"),
    referringDomains,
    referringIps: n(s.referring_ips, "referring_ips"),
    brokenBacklinks: n(s.broken_backlinks, "broken_backlinks"),
    spamScore: cleanInt(s.backlinks_spam_score, { min: 0, max: 100 }, q, "spam_score") ?? 0,
    nofollowDomains: nofollow,
    linkTypes: list(s.referring_links_types, (k) => cleanKeyword(k)).map(([type, count]) => ({ type, count })),
    tlds: list(s.referring_links_tld, (k) => (/^[a-z0-9-]{2,63}$/i.test(k.replace(/^\./, "")) ? k.replace(/^\./, "").toLowerCase() : null))
      .slice(0, 8)
      .map(([tld, count]) => ({ tld, count })),
    topReferrers: top,
  };
  q.rowsOut = top.length + 1;
  return { profile, quality: q.toJSON() };
}

// ---------- Tendances ----------

export function cleanTrends(raw: R.RawTrends | null | undefined, requested: string[]) {
  const q = new QualityReport("trends");
  const graph = raw?.items?.find((i) => i?.type === "google_trends_graph");
  const keywords = (graph?.keywords ?? requested).map((k) => cleanKeyword(k, q) ?? k);
  const data = graph?.data ?? [];
  q.rowsIn = data.length;
  const points = dedupeBy(
    data.flatMap((d) => {
      const date = cleanDate(d?.date_from, q, "date_from");
      if (!date) {
        q.drop("invalid_date");
        return [];
      }
      if (d.missing_data) {
        q.drop("missing_data");
        return [];
      }
      const values = keywords.map((_, i) => cleanInt(d.values?.[i], { min: 0, max: 100 }, q, "value"));
      return [{ date: date.slice(0, 10), values }];
    }),
    (p) => p.date,
    q,
  ).sort((a, b) => a.date.localeCompare(b.date));
  q.rowsOut = points.length;
  const trend: TrendData = {
    keywords,
    points,
    averages: keywords.map((_, i) => cleanInt(graph?.averages?.[i], { min: 0, max: 100 }, q, "average")),
  };
  return { trend, quality: q.toJSON() };
}

// ---------- Part de voix ----------

export function cleanShareOfVoice(raw: R.RawSerpCompetitors | null | undefined) {
  const q = new QualityReport("share_of_voice");
  const items = raw?.items ?? [];
  q.rowsIn = items.length;
  const rows = dedupeBy(
    items.flatMap((i) => {
      const domain = cleanDomain(i?.domain, q);
      if (!domain) {
        q.drop("invalid_domain");
        return [];
      }
      const visibility = cleanNumber(i.visibility, { min: 0, outlier: 1e9, decimals: 4 }, q, "visibility") ?? 0;
      return [{
        domain,
        visibility,
        share: 0,
        traffic: cleanNumber(i.etv, { min: 0, outlier: 1e12, decimals: 2 }, q, "etv") ?? 0,
        keywords: cleanInt(i.keywords_count, COUNT, q, "keywords_count") ?? 0,
        avgPosition: cleanNumber(i.avg_position, { min: 1, max: 100, decimals: 2 }, q, "avg_position") ?? 0,
      }];
    }),
    (r) => r.domain,
    q,
    (a, b) => (b.visibility > a.visibility ? b : a),
  ).sort((a, b) => b.visibility - a.visibility);
  const total = rows.reduce((s, r) => s + r.visibility, 0) || 1;
  for (const r of rows) r.share = Math.round((r.visibility / total) * 1e4) / 1e4;
  q.rowsOut = rows.length;
  return { rows: rows as ShareOfVoice[], quality: q.toJSON() };
}
