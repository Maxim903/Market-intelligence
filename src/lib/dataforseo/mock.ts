/**
 * Générateur de réponses DataForSEO simulées, au format brut de l'API.
 * Utilisé quand DATAFORSEO_LOGIN / DATAFORSEO_PASSWORD ne sont pas définis, pour faire
 * tourner l'application (et ses normaliseurs) sans compte ni coût. Les données sont
 * déterministes : la même requête renvoie toujours le même résultat.
 */

type Task = Record<string, unknown>;

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: string) {
  let a = hash(seed) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rand = ReturnType<typeof rng>;
const int = (r: Rand, min: number, max: number) => Math.floor(min + r() * (max - min + 1));
const pick = <T,>(r: Rand, arr: T[]) => arr[Math.floor(r() * arr.length)];
const round2 = (n: number) => Math.round(n * 100) / 100;

const MODIFIERS: Record<string, { pre: string[]; post: string[] }> = {
  fr: {
    pre: ["meilleur", "acheter", "comment choisir", "avis", "comparatif", "prix", "location", "guide", "top", "promo"],
    post: ["pas cher", "avis", "prix", "en ligne", "2026", "occasion", "comparatif", "gratuit", "professionnel", "near me", "paris", "lyon", "définition", "devis"],
  },
  en: {
    pre: ["best", "buy", "how to choose", "cheap", "top", "review", "compare", "what is"],
    post: ["review", "price", "online", "2026", "near me", "for beginners", "vs", "free", "deals", "alternatives", "cost"],
  },
};

const DOMAIN_POOL = [
  "leboncoin.fr", "amazon.fr", "fnac.com", "cdiscount.com", "wikipedia.org", "youtube.com", "lesnumeriques.com",
  "quechoisir.org", "darty.com", "boulanger.com", "manomano.fr", "decathlon.fr", "ouest-france.fr", "lefigaro.fr",
  "journaldunet.com", "reddit.com", "pagesjaunes.fr", "trustpilot.com", "capital.fr", "01net.com", "frandroid.com",
  "leroymerlin.fr", "castorama.fr", "rakuten.fr", "ebay.fr", "doctissimo.fr", "marmiton.org", "hellowork.com",
];

const INTENTS = ["informational", "commercial", "transactional", "navigational"];

function monthly(r: Rand, volume: number) {
  const now = new Date();
  const amp = 0.1 + r() * 0.35;
  const phase = r() * Math.PI * 2;
  const growth = (r() - 0.4) * 0.03;
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    const v = volume * (1 + amp * Math.sin((i / 12) * Math.PI * 2 + phase)) * (1 + growth * (i - 11));
    return { year: d.getFullYear(), month: d.getMonth() + 1, search_volume: Math.max(0, Math.round(v / 10) * 10) };
  }).reverse(); // l'API renvoie du plus récent au plus ancien
}

function labsKeyword(keyword: string, scale = 1) {
  const r = rng(`kw:${keyword}`);
  const words = keyword.split(/\s+/).length;
  const base = Math.pow(10, 4.6 - words * 0.55 + r() * 1.2) * scale;
  const volume = Math.max(10, Math.round(base / 10) * 10);
  const nav = /\.(fr|com)|amazon|leboncoin/.test(keyword);
  const intent = nav
    ? "navigational"
    : /prix|acheter|buy|price|pas cher|promo|devis|deals|cheap|location/.test(keyword)
      ? "transactional"
      : /meilleur|best|avis|comparatif|review|compare|top|vs|alternatives/.test(keyword)
        ? "commercial"
        : /comment|how|what|définition|guide/.test(keyword)
          ? "informational"
          : pick(r, INTENTS);
  const competition = round2(r());
  return {
    se_type: "google",
    keyword,
    keyword_info: {
      search_volume: volume,
      cpc: round2(0.15 + r() * (intent === "transactional" ? 3.5 : 1.6)),
      competition,
      competition_level: competition > 0.66 ? "HIGH" : competition > 0.33 ? "MEDIUM" : "LOW",
      monthly_searches: monthly(r, volume),
    },
    keyword_properties: { keyword_difficulty: Math.min(100, Math.round(10 + Math.log10(volume) * 9 + r() * 35)) },
    search_intent_info: { main_intent: intent },
  };
}

function expandKeywords(seed: string, lang: string, count: number) {
  const m = MODIFIERS[lang] ?? MODIFIERS.en;
  const out = new Set<string>([seed]);
  const r = rng(`expand:${seed}:${lang}`);
  const all = [...m.pre.map((p) => `${p} ${seed}`), ...m.post.map((p) => `${seed} ${p}`)];
  for (const k of all) out.add(k);
  let guard = 0;
  while (out.size < count && guard++ < count * 10) {
    out.add(`${pick(r, m.pre)} ${seed} ${pick(r, m.post)}`);
  }
  return [...out].slice(0, count);
}

function organicMetrics(r: Rand, size: number) {
  const count = Math.round(size);
  const share = [0.03, 0.06, 0.14, 0.15, 0.08, 0.08, 0.07, 0.08, 0.07, 0.07, 0.08, 0.09];
  const keys = ["pos_1", "pos_2_3", "pos_4_10", "pos_11_20", "pos_21_30", "pos_31_40", "pos_41_50", "pos_51_60", "pos_61_70", "pos_71_80", "pos_81_90", "pos_91_100"];
  const m: Record<string, number> = {};
  keys.forEach((k, i) => (m[k] = Math.round(count * share[i] * (0.7 + r() * 0.6))));
  const etv = count * (0.8 + r() * 3);
  return {
    ...m,
    count,
    etv: round2(etv),
    estimated_paid_traffic_cost: round2(etv * (0.3 + r() * 1.2)),
    is_new: Math.round(count * 0.05 * r()),
    is_up: Math.round(count * 0.12 * r()),
    is_down: Math.round(count * 0.1 * r()),
    is_lost: Math.round(count * 0.04 * r()),
  };
}

function domainSize(domain: string) {
  const r = rng(`size:${domain}`);
  return Math.round(Math.pow(10, 2.5 + r() * 3.2));
}

function topicFor(domain: string) {
  const name = domain.split(".")[0].replace(/[-_]/g, " ");
  return name.length > 2 ? name : "produit";
}

function serpItems(keyword: string, depth: number) {
  const r = rng(`serp:${keyword}`);
  const domains = [...DOMAIN_POOL].sort(() => r() - 0.5);
  const slug = keyword.toLowerCase().replace(/[^a-z0-9àâçéèêëîïôûùüÿñæœ]+/g, "-");
  const items: Record<string, unknown>[] = [];
  let abs = 1;
  const types: string[] = [];
  if (r() > 0.5) {
    types.push("featured_snippet");
    items.push({ type: "featured_snippet", rank_group: 1, rank_absolute: abs++, domain: domains[0], title: `${keyword} : tout ce qu'il faut savoir`, url: `https://www.${domains[0]}/${slug}`, description: `Réponse courte et synthétique à « ${keyword} ».` });
  }
  if (r() > 0.3) {
    types.push("people_also_ask");
    items.push({ type: "people_also_ask", rank_group: 1, rank_absolute: abs++, title: "Autres questions posées" });
  }
  let organic = 1;
  for (let i = 0; i < depth; i++) {
    if (i === 4 && r() > 0.6) {
      types.push("video");
      items.push({ type: "video", rank_group: 1, rank_absolute: abs++, domain: "youtube.com", title: `${keyword} – vidéo`, url: `https://www.youtube.com/watch?v=${hash(keyword).toString(36)}` });
    }
    const d = domains[i % domains.length] + (i >= domains.length ? "" : "");
    items.push({
      type: "organic",
      rank_group: organic++,
      rank_absolute: abs++,
      domain: i >= domains.length ? `site${i}.fr` : `www.${d}`.replace("www.www.", "www."),
      title: `${keyword.charAt(0).toUpperCase() + keyword.slice(1)} – ${pick(r, ["Guide complet", "Comparatif", "Prix et avis", "Notre sélection", "Tout savoir"])} | ${d}`,
      url: `https://${i >= domains.length ? `site${i}.fr` : `www.${d}`}/${slug}`,
      description: `Découvrez notre ${pick(r, ["guide", "dossier", "comparatif", "sélection"])} sur ${keyword}. Conseils, prix et avis vérifiés.`,
    });
  }
  types.unshift("organic");
  if (r() > 0.6) types.push("related_searches");
  return { items, types };
}

function ok(endpoint: string, result: unknown) {
  return {
    status_code: 20000,
    status_message: "Ok.",
    cost: 0,
    tasks: [{ id: `mock-${hash(endpoint)}`, status_code: 20000, status_message: "Ok.", cost: 0, path: endpoint.split("/"), result: [result] }],
  };
}

export function mockResponse(endpoint: string, task: Task) {
  const lang = String(task.language_code ?? "fr");
  const limit = Number(task.limit ?? 100);

  switch (endpoint) {
    case "/dataforseo_labs/google/keyword_ideas/live": {
      const seeds = (task.keywords as string[]) ?? [];
      const set = new Set<string>();
      for (const s of seeds) for (const k of expandKeywords(s.toLowerCase(), lang, Math.ceil(limit / seeds.length) + 5)) set.add(k);
      const items = [...set].map((k) => labsKeyword(k)).sort((a, b) => b.keyword_info.search_volume - a.keyword_info.search_volume).slice(0, limit);
      return ok(endpoint, { total_count: set.size * 7, items_count: items.length, items });
    }
    case "/dataforseo_labs/google/keyword_overview/live": {
      const items = ((task.keywords as string[]) ?? []).map((k) => labsKeyword(k.toLowerCase()));
      return ok(endpoint, { items_count: items.length, items });
    }
    case "/dataforseo_labs/google/domain_rank_overview/live": {
      const target = String(task.target);
      const r = rng(`overview:${target}`);
      const size = domainSize(target);
      return ok(endpoint, { target, items: [{ se_type: "google", metrics: { organic: organicMetrics(r, size), paid: organicMetrics(r, size * 0.04 * r()) } }] });
    }
    case "/dataforseo_labs/google/ranked_keywords/live": {
      const target = String(task.target);
      const r = rng(`ranked:${target}`);
      const kws = expandKeywords(topicFor(target), lang, Math.min(limit, 100));
      const items = kws.map((k) => {
        const kd = labsKeyword(k);
        const pos = Math.max(1, Math.round(Math.pow(r(), 1.6) * 60));
        const ctr = pos === 1 ? 0.3 : pos <= 3 ? 0.15 : pos <= 10 ? 0.04 : 0.005;
        return {
          keyword_data: kd,
          ranked_serp_element: {
            serp_item: { type: "organic", rank_group: pos, rank_absolute: pos + (r() > 0.6 ? 1 : 0), url: `https://www.${target}/${k.replace(/\s+/g, "-")}`, etv: round2(kd.keyword_info.search_volume * ctr) },
          },
        };
      }).sort((a, b) => b.ranked_serp_element.serp_item.etv - a.ranked_serp_element.serp_item.etv);
      return ok(endpoint, { target, total_count: domainSize(target), items });
    }
    case "/dataforseo_labs/google/competitors_domain/live": {
      const target = String(task.target);
      const r = rng(`comp:${target}`);
      const pool = DOMAIN_POOL.filter((d) => d !== target).sort(() => r() - 0.5).slice(0, Math.max(1, limit - 1));
      const items = [target, ...pool].map((domain, i) => {
        const metrics = organicMetrics(rng(`overview:${domain}`), domainSize(domain));
        return {
          se_type: "google",
          domain,
          avg_position: round2(i === 0 ? 8 : 5 + r() * 30),
          sum_position: int(r, 1000, 90000),
          intersections: i === 0 ? metrics.count : Math.round(int(r, 40, 2000) / (i * 0.3 + 1)),
          full_domain_metrics: { organic: metrics },
          metrics: { organic: metrics },
        };
      }).sort((a, b) => b.intersections - a.intersections);
      return ok(endpoint, { total_count: items.length, items });
    }
    case "/dataforseo_labs/google/domain_intersection/live": {
      const t1 = String(task.target1);
      const r = rng(`gap:${t1}:${task.target2}`);
      const kws = expandKeywords(topicFor(t1), lang, Math.min(limit, 60));
      const items = kws.map((k) => ({
        keyword_data: labsKeyword(k),
        first_domain_serp_element: { type: "organic", rank_group: int(r, 1, 30), url: `https://www.${t1}/${k.replace(/\s+/g, "-")}`, etv: round2(r() * 400) },
        second_domain_serp_element: task.intersections === false ? null : { type: "organic", rank_group: int(r, 1, 80), url: `https://www.${task.target2}/` },
      })).sort((a, b) => b.keyword_data.keyword_info.search_volume - a.keyword_data.keyword_info.search_volume);
      return ok(endpoint, { total_count: items.length * 4, items });
    }
    case "/dataforseo_labs/google/serp_competitors/live": {
      const kws = (task.keywords as string[]) ?? [];
      const r = rng(`sov:${kws.slice(0, 5).join("|")}`);
      const items = [...DOMAIN_POOL].sort(() => r() - 0.5).slice(0, limit).map((domain, i) => {
        const keywords_count = Math.max(1, Math.round(kws.length * (0.9 - i * 0.05) * (0.6 + r() * 0.4)));
        const visibility = round2(keywords_count * (1 - i * 0.04) * (0.5 + r()));
        return { domain, avg_position: round2(2 + r() * 12), median_position: int(r, 2, 15), rating: int(r, 50, 5000), etv: round2(visibility * int(r, 40, 400)), keywords_count, visibility, relevant_serp_items: keywords_count };
      }).sort((a, b) => b.visibility - a.visibility);
      return ok(endpoint, { total_count: items.length, items });
    }
    case "/serp/google/organic/live/advanced": {
      const keyword = String(task.keyword);
      const { items, types } = serpItems(keyword, Number(task.depth ?? 20));
      // Pour le suivi de positions : le domaine du projet apparaît parfois dans le top 100.
      return ok(endpoint, { keyword, type: "organic", se_domain: "google.fr", se_results_count: int(rng(keyword), 1e5, 9e7), item_types: types, items_count: items.length, items });
    }
    case "/backlinks/summary/live": {
      const target = String(task.target);
      const r = rng(`bl:${target}`);
      const size = domainSize(target);
      const backlinks = Math.round(size * (20 + r() * 200));
      const rd = Math.round(backlinks / (15 + r() * 60));
      return ok(endpoint, {
        target,
        rank: int(r, 80, 700),
        backlinks,
        referring_domains: rd,
        referring_main_domains: Math.round(rd * 0.85),
        referring_ips: Math.round(rd * 0.7),
        broken_backlinks: Math.round(backlinks * 0.02 * r()),
        backlinks_spam_score: int(r, 0, 40),
        referring_domains_nofollow: Math.round(rd * (0.15 + r() * 0.25)),
        referring_links_types: { anchor: Math.round(backlinks * 0.82), image: Math.round(backlinks * 0.11), redirect: Math.round(backlinks * 0.04), canonical: Math.round(backlinks * 0.03) },
        referring_links_tld: { fr: Math.round(rd * 0.46), com: Math.round(rd * 0.31), org: Math.round(rd * 0.07), net: Math.round(rd * 0.05), be: Math.round(rd * 0.03), ch: Math.round(rd * 0.02), io: Math.round(rd * 0.02) },
        first_seen: `20${int(r, 10, 21)}-0${int(r, 1, 9)}-1${int(r, 0, 9)} 00:00:00 +00:00`,
      });
    }
    case "/backlinks/referring_domains/live": {
      const target = String(task.target);
      const r = rng(`rd:${target}`);
      const items = [...DOMAIN_POOL].filter((d) => d !== target).sort(() => r() - 0.5).slice(0, limit).map((domain) => ({
        type: "backlinks_referring_domain",
        domain,
        rank: int(r, 150, 900),
        backlinks: int(r, 1, 900),
        first_seen: `202${int(r, 0, 6)}-${String(int(r, 1, 12)).padStart(2, "0")}-15 00:00:00 +00:00`,
        backlinks_spam_score: int(r, 0, 30),
      })).sort((a, b) => b.rank - a.rank);
      return ok(endpoint, { target, total_count: items.length, items });
    }
    case "/keywords_data/google_trends/explore/live": {
      const kws = (task.keywords as string[]) ?? [];
      const rs = kws.map((k) => rng(`trend:${k}`));
      const bases = rs.map((r) => 20 + r() * 60);
      const now = new Date();
      const data = Array.from({ length: 52 }, (_, w) => {
        const d = new Date(now.getTime() - (51 - w) * 7 * 86400_000);
        const iso = d.toISOString().slice(0, 10);
        return {
          date_from: iso,
          date_to: new Date(d.getTime() + 6 * 86400_000).toISOString().slice(0, 10),
          timestamp: Math.floor(d.getTime() / 1000),
          missing_data: false,
          values: rs.map((r, i) => Math.max(0, Math.round(bases[i] * (1 + 0.3 * Math.sin(w / 8 + i)) + (r() - 0.5) * 12))),
        };
      });
      const max = Math.max(1, ...data.flatMap((d) => d.values));
      for (const d of data) d.values = d.values.map((v) => Math.round((v / max) * 100));
      const averages = kws.map((_, i) => Math.round(data.reduce((s, d) => s + d.values[i], 0) / data.length));
      return ok(endpoint, { keywords: kws, type: "explore", items: [{ position: 1, type: "google_trends_graph", title: "Interest over time", keywords: kws, data, averages }] });
    }
    default:
      return { status_code: 40400, status_message: `Mock non disponible pour ${endpoint}`, cost: 0, tasks: [] };
  }
}
