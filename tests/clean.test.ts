import { describe, expect, it } from "vitest";
import { cleanBacklinks, cleanCompetitors, cleanKeywordList, cleanRankedKeywords, cleanSerp, cleanShareOfVoice, cleanTrends } from "../src/lib/pipeline/clean";
import type * as R from "../src/lib/dataforseo/raw";

const kw = (keyword: unknown, info: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  ({ keyword, keyword_info: { search_volume: 100, cpc: 1, competition: 0.5, competition_level: "MEDIUM", monthly_searches: [], ...info }, ...extra }) as R.RawLabsKeyword;

describe("cleanKeywordList", () => {
  it("nettoie, déduplique et trace les problèmes", () => {
    const { rows, quality } = cleanKeywordList({
      items: [
        kw("Vélo Électrique", { search_volume: 1000 }, { keyword_properties: { keyword_difficulty: 140 }, search_intent_info: { main_intent: "transactional" } }),
        kw("vélo  électrique", { search_volume: 2000 }), // doublon après normalisation → garde le plus gros volume
        kw("", {}),
        kw("trottinette", { search_volume: "350", cpc: 99999, competition: 3 }),
        kw("vélo cargo", { search_volume: null }),
      ],
    });
    expect(rows.map((r) => r.keyword)).toEqual(["vélo électrique", "trottinette", "vélo cargo"]);
    expect(rows[0].volume).toBe(2000);
    const t = rows.find((r) => r.keyword === "trottinette")!;
    expect(t.volume).toBe(350); // chaîne convertie
    expect(t.cpc).toBeNull(); // aberrant
    expect(t.competition).toBe(1); // borné
    expect(rows.find((r) => r.keyword === "vélo cargo")!.volume).toBeNull(); // inconnu ≠ 0
    expect(quality).toMatchObject({ rowsIn: 5, rowsOut: 3, dropped: { invalid_keyword: 1, duplicate: 1 } });
    expect(quality.fixed["cpc.outlier"]).toBe(1);
  });

  it("assainit l'historique mensuel", () => {
    const { rows } = cleanKeywordList({
      items: [kw("x y", {
        monthly_searches: [
          { year: 2026, month: 2, search_volume: 20 },
          { year: 2026, month: 1, search_volume: 10 },
          { year: 2026, month: 1, search_volume: 11 }, // doublon
          { year: 2026, month: 13, search_volume: 5 }, // invalide
          { year: 2999, month: 1, search_volume: 5 }, // futur
          { year: 2026, month: 3, search_volume: -4 }, // négatif → 0
        ],
      })],
    });
    expect(rows[0].monthly).toEqual([
      { month: "2026-01-01", volume: 11 },
      { month: "2026-02-01", volume: 20 },
      { month: "2026-03-01", volume: 0 },
    ]);
  });
});

describe("cleanRankedKeywords", () => {
  it("rejette positions manquantes, URL invalides et URL hors domaine", () => {
    const el = (rank_group: unknown, url: unknown) => ({ serp_item: { rank_group, url, etv: 10 } }) as never;
    const { rows, quality } = cleanRankedKeywords({
      items: [
        { keyword_data: kw("a b"), ranked_serp_element: el(3, "https://www.site.fr/a?utm_source=x") },
        { keyword_data: kw("c d"), ranked_serp_element: el(null, "https://site.fr/c") },
        { keyword_data: kw("e f"), ranked_serp_element: el(5, "pas une url") },
        { keyword_data: kw("g h"), ranked_serp_element: el(2, "https://autre.com/g") },
        { keyword_data: kw("i j"), ranked_serp_element: el(7, "https://blog.site.fr/i") },
      ],
    }, "site.fr");
    expect(rows.map((r) => r.keyword)).toEqual(["a b", "i j"]);
    expect(rows[0].url).toBe("https://www.site.fr/a");
    expect(quality.dropped).toEqual({ missing_position: 1, invalid_url: 1, foreign_url: 1 });
  });
});

describe("cleanCompetitors", () => {
  it("exclut le domaine analysé, les doublons et les domaines invalides", () => {
    const c = (domain: string, intersections: number) => ({ domain, intersections, avg_position: 4 }) as never;
    const { rows, quality } = cleanCompetitors({ items: [c("site.fr", 900), c("www.rival.fr", 50), c("rival.fr", 80), c("§§", 10), c("zero.fr", 0)] }, "site.fr", 10);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ domain: "rival.fr", intersections: 80 });
    expect(quality.dropped).toMatchObject({ self: 1, duplicate: 1, invalid_domain: 1, no_intersection: 1 });
  });
});

describe("cleanSerp", () => {
  it("assainit titres et URL, rejette les organiques sans URL", () => {
    const { serp, quality } = cleanSerp({
      se_results_count: "1200" as never,
      item_types: ["organic", "people_also_ask", "people_also_ask", "<script>"],
      items: [
        { type: "organic", rank_group: 1, rank_absolute: 2, domain: "WWW.A.fr", url: "https://www.a.fr/#x", title: "<b>Titre</b> &amp; co" },
        { type: "people_also_ask", rank_group: 1, rank_absolute: 1 },
        { type: "organic", rank_group: 2, rank_absolute: 3 },
      ] as R.RawSerpItem[],
    }, "kw");
    expect(serp.items.map((i) => i.type)).toEqual(["people_also_ask", "organic"]);
    expect(serp.items[1]).toMatchObject({ domain: "a.fr", url: "https://www.a.fr/", title: "Titre & co" });
    expect(serp.features).toEqual(["people_also_ask"]);
    expect(serp.resultsCount).toBe(1200);
    expect(quality.dropped).toEqual({ organic_without_url: 1 });
  });
});

describe("cleanBacklinks / trends / part de voix", () => {
  it("corrige les incohérences du profil de liens", () => {
    const { profile } = cleanBacklinks(
      { backlinks: 10, referring_domains: 5, referring_domains_nofollow: 9, backlinks_spam_score: 250, referring_links_tld: { ".FR": 3, com: 2, "": 4 } },
      { items: [{ domain: "x.fr", rank: 2000, backlinks: 3, first_seen: "2020-05-01 00:00:00 +00:00" }, { domain: "site.fr", rank: 1, backlinks: 1 }] },
      "site.fr",
    );
    expect(profile.nofollowDomains).toBe(5);
    expect(profile.spamScore).toBe(100);
    expect(profile.tlds).toEqual([{ tld: "fr", count: 3 }, { tld: "com", count: 2 }]);
    expect(profile.topReferrers).toEqual([{ domain: "x.fr", rank: 1000, backlinks: 3, firstSeen: "2020-05-01T00:00:00.000Z" }]);
  });

  it("retire les points de tendance manquants et borne les valeurs", () => {
    const { trend, quality } = cleanTrends({
      items: [{
        type: "google_trends_graph",
        keywords: ["A"],
        averages: [50],
        data: [
          { date_from: "2026-01-08", date_to: "", timestamp: 0, values: [150] },
          { date_from: "2026-01-01", date_to: "", timestamp: 0, values: [40] },
          { date_from: "2026-01-15", date_to: "", timestamp: 0, values: [10], missing_data: true },
        ],
      }],
    }, ["a"]);
    expect(trend.keywords).toEqual(["a"]);
    expect(trend.points).toEqual([{ date: "2026-01-01", values: [40] }, { date: "2026-01-08", values: [100] }]);
    expect(quality.dropped).toEqual({ missing_data: 1 });
  });

  it("recalcule les parts de voix après déduplication", () => {
    const { rows } = cleanShareOfVoice({ items: [
      { domain: "a.fr", visibility: 30 }, { domain: "www.a.fr", visibility: 10 }, { domain: "b.fr", visibility: 10 },
    ] as never });
    expect(rows.map((r) => [r.domain, r.share])).toEqual([["a.fr", 0.75], ["b.fr", 0.25]]);
  });
});
