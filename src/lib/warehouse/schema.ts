/**
 * Schéma de l'entrepôt BigQuery. Source unique de vérité : sert à créer les tables
 * (scripts/warehouse-setup.ts) ET à valider chaque ligne avant envoi (validateRow).
 *
 * Toutes les tables de faits sont partitionnées par jour d'ingestion (fetched_at)
 * et portent ingestion_id, qui les relie à la table `ingestions` (qui, quoi, coût,
 * rapport qualité). Les données de marché ne contiennent aucune donnée personnelle.
 */

export type BqType = "STRING" | "INT64" | "FLOAT64" | "BOOL" | "DATE" | "TIMESTAMP" | "JSON";
export type Field = { name: string; type: BqType; mode?: "REQUIRED" | "NULLABLE" | "REPEATED"; fields?: Field[]; description?: string };
export type TableDef = { name: string; description: string; clustering: string[]; fields: Field[] };

const f = (name: string, type: BqType, mode: Field["mode"] = "NULLABLE", description?: string): Field => ({ name, type, mode, description });
const req = (name: string, type: BqType, description?: string) => f(name, type, "REQUIRED", description);

/** Colonnes communes ajoutées à chaque ligne au moment de l'ingestion. */
export const META_FIELDS: Field[] = [
  req("ingestion_id", "STRING", "Identifiant du lot d'ingestion (→ ingestions)"),
  req("fetched_at", "TIMESTAMP", "Date de collecte auprès de DataForSEO"),
];

const MARKET: Field[] = [req("location_code", "INT64", "Code de localisation DataForSEO"), req("language_code", "STRING")];

export const TABLES: TableDef[] = [
  {
    name: "keyword_metrics",
    description: "Métriques de mots-clés (volume, CPC, difficulté, intention, historique mensuel)",
    clustering: ["location_code", "language_code", "keyword"],
    fields: [
      ...MARKET,
      req("keyword", "STRING"),
      f("volume", "INT64", "NULLABLE", "Volume mensuel moyen ; NULL = inconnu (≠ 0)"),
      f("cpc", "FLOAT64"),
      f("competition", "FLOAT64", "NULLABLE", "Concurrence Google Ads 0–1"),
      f("competition_level", "STRING"),
      f("difficulty", "INT64", "NULLABLE", "Keyword difficulty 0–100"),
      f("intent", "STRING"),
      { name: "monthly_searches", type: "JSON", mode: "NULLABLE", description: "[{month: YYYY-MM-01, volume}]" },
      req("source", "STRING", "Endpoint d'origine"),
      f("seed", "STRING", "NULLABLE", "Mot-clé ou domaine à l'origine de la requête"),
    ],
  },
  {
    name: "domain_metrics",
    description: "Vue d'ensemble organique/payante d'un domaine",
    clustering: ["domain", "location_code"],
    fields: [
      ...MARKET,
      req("domain", "STRING"),
      ...["organic_keywords", "paid_keywords", "pos_1", "pos_2_3", "pos_4_10", "pos_11_20", "pos_21_50", "pos_51_100", "keywords_new", "keywords_up", "keywords_down", "keywords_lost"].map((n) => f(n, "INT64")),
      ...["organic_traffic", "traffic_value", "paid_traffic"].map((n) => f(n, "FLOAT64")),
    ],
  },
  {
    name: "domain_rankings",
    description: "Mots-clés sur lesquels un domaine est positionné",
    clustering: ["domain", "location_code", "keyword"],
    fields: [...MARKET, req("domain", "STRING"), req("keyword", "STRING"), req("position", "INT64"), f("rank_absolute", "INT64"), req("url", "STRING"), f("traffic", "FLOAT64"), f("volume", "INT64")],
  },
  {
    name: "competitor_overlaps",
    description: "Concurrents organiques et recouvrement de mots-clés",
    clustering: ["domain", "location_code"],
    fields: [...MARKET, req("domain", "STRING"), req("competitor", "STRING"), req("intersections", "INT64"), f("avg_position", "FLOAT64"), f("organic_traffic", "FLOAT64"), f("organic_keywords", "INT64")],
  },
  {
    name: "keyword_gaps",
    description: "Mots-clés du concurrent absents du domaine",
    clustering: ["domain", "competitor", "location_code"],
    fields: [
      ...MARKET, req("domain", "STRING"), req("competitor", "STRING"), req("keyword", "STRING"), req("competitor_position", "INT64"),
      f("competitor_url", "STRING"), f("your_position", "INT64"), f("volume", "INT64"), f("difficulty", "INT64"), f("cpc", "FLOAT64"), f("intent", "STRING"),
    ],
  },
  {
    name: "serp_results",
    description: "Résultats SERP Google (organiques et fonctionnalités)",
    clustering: ["keyword", "location_code", "domain"],
    fields: [
      ...MARKET, req("keyword", "STRING"), req("device", "STRING"), req("position", "INT64", "rank_absolute"), f("rank_group", "INT64"), req("type", "STRING"),
      f("domain", "STRING"), f("url", "STRING"), f("title", "STRING"), f("description", "STRING"), f("results_count", "INT64"),
    ],
  },
  {
    name: "backlink_profiles",
    description: "Synthèse du profil de liens d'un domaine",
    clustering: ["domain"],
    fields: [req("domain", "STRING"), ...["rank", "backlinks", "referring_domains", "referring_ips", "broken_backlinks", "spam_score", "nofollow_domains"].map((n) => f(n, "INT64"))],
  },
  {
    name: "referring_domains",
    description: "Principaux domaines référents",
    clustering: ["domain", "referring_domain"],
    fields: [req("domain", "STRING"), req("referring_domain", "STRING"), f("rank", "INT64"), f("backlinks", "INT64"), f("first_seen", "TIMESTAMP")],
  },
  {
    name: "search_trends",
    description: "Indice Google Trends (0–100, relatif aux termes comparés)",
    clustering: ["keyword", "location_code"],
    fields: [...MARKET, req("keyword", "STRING"), req("date", "DATE"), f("value", "INT64"), req("time_range", "STRING"), f("compared_with", "STRING", "REPEATED")],
  },
  {
    name: "serp_share_of_voice",
    description: "Part de voix des domaines sur l'univers de mots-clés d'un marché",
    clustering: ["seed", "location_code", "domain"],
    fields: [
      ...MARKET, req("seed", "STRING"), req("domain", "STRING"), f("visibility", "FLOAT64"), f("share", "FLOAT64"), f("traffic", "FLOAT64"),
      f("keywords", "INT64"), f("avg_position", "FLOAT64"), f("keywords_analyzed", "INT64"),
    ],
  },
  {
    name: "rank_tracking",
    description: "Relevés de positions des projets suivis (domaine du projet et concurrents)",
    clustering: ["project_id", "keyword"],
    fields: [...MARKET, req("project_id", "STRING"), req("domain", "STRING"), req("is_competitor", "BOOL"), req("keyword", "STRING"), f("position", "INT64", "NULLABLE", "NULL = hors top 100"), f("url", "STRING")],
  },
  {
    name: "ingestions",
    description: "Journal des lots ingérés : origine, coût et rapport de qualité du nettoyage",
    clustering: ["feature", "workspace_id"],
    fields: [
      req("workspace_id", "STRING", "Identifiant interne du compte (pas d'email)"),
      req("feature", "STRING"),
      f("query", "STRING"),
      f("location_code", "INT64"),
      f("language_code", "STRING"),
      f("api_cost_usd", "FLOAT64"),
      req("is_mock", "BOOL"),
      req("clean_version", "STRING"),
      f("rows_in", "INT64"),
      f("rows_out", "INT64"),
      f("dropped", "JSON", "NULLABLE", "Lignes rejetées par motif"),
      f("fixed", "JSON", "NULLABLE", "Corrections par champ"),
      f("tables", "STRING", "REPEATED"),
    ],
  },
];

export const TABLE_NAMES = new Set(TABLES.map((t) => t.name));

export function tableDef(name: string) {
  const t = TABLES.find((x) => x.name === name);
  if (!t) throw new Error(`Table d'entrepôt inconnue : ${name}`);
  return t;
}

export function allFields(t: TableDef) {
  return [...META_FIELDS, ...t.fields];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function checkValue(field: Field, v: unknown): string | null {
  if (v == null) return field.mode === "REQUIRED" ? "manquant" : null;
  if (field.mode === "REPEATED") {
    if (!Array.isArray(v)) return "tableau attendu";
    for (const x of v) {
      const e = checkValue({ ...field, mode: "REQUIRED" }, x);
      if (e) return e;
    }
    return null;
  }
  switch (field.type) {
    case "STRING": return typeof v === "string" ? null : "chaîne attendue";
    case "INT64": return Number.isSafeInteger(v) ? null : "entier attendu";
    case "FLOAT64": return typeof v === "number" && Number.isFinite(v) ? null : "nombre attendu";
    case "BOOL": return typeof v === "boolean" ? null : "booléen attendu";
    case "DATE": return typeof v === "string" && DATE_RE.test(v) ? null : "date YYYY-MM-DD attendue";
    case "TIMESTAMP": return typeof v === "string" && !Number.isNaN(Date.parse(v)) ? null : "timestamp ISO attendu";
    case "JSON": return null;
  }
}

/**
 * Dernier garde-fou avant BigQuery : vérifie types et champs obligatoires, retire
 * les colonnes inconnues et sérialise les JSON. Renvoie null + motif si la ligne est invalide.
 */
export function validateRow(t: TableDef, row: Record<string, unknown>): { row: Record<string, unknown> | null; error?: string } {
  const out: Record<string, unknown> = {};
  for (const field of allFields(t)) {
    const v = row[field.name];
    const err = checkValue(field, v);
    if (err) return { row: null, error: `${t.name}.${field.name} : ${err}` };
    if (v == null) continue;
    out[field.name] = field.type === "JSON" ? JSON.stringify(v) : v;
  }
  return { row: out };
}

function fieldDdl(x: Field): string {
  const type = x.mode === "REPEATED" ? `ARRAY<${x.type}>` : x.type;
  const notNull = x.mode === "REQUIRED" ? " NOT NULL" : "";
  const desc = x.description ? ` OPTIONS(description=${JSON.stringify(x.description)})` : "";
  return `  \`${x.name}\` ${type}${notNull}${desc}`;
}

export function tableDdl(project: string, dataset: string, t: TableDef, partitionExpirationDays?: number) {
  const opts = [`description=${JSON.stringify(t.description)}`];
  if (partitionExpirationDays) opts.push(`partition_expiration_days=${partitionExpirationDays}`);
  return `CREATE TABLE IF NOT EXISTS \`${project}.${dataset}.${t.name}\` (
${allFields(t).map(fieldDdl).join(",\n")}
)
PARTITION BY DATE(fetched_at)
CLUSTER BY ${t.clustering.slice(0, 4).join(", ")}
OPTIONS(${opts.join(", ")});`;
}

/** Vues analytiques prêtes à l'emploi (Looker Studio, notebooks…). */
export function viewsDdl(project: string, dataset: string): string[] {
  const d = `\`${project}.${dataset}`;
  return [
    `CREATE OR REPLACE VIEW ${d}.v_keyword_latest\` AS
SELECT * EXCEPT(rn) FROM (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY location_code, language_code, keyword ORDER BY fetched_at DESC) AS rn
  FROM ${d}.keyword_metrics\`
) WHERE rn = 1`,
    `CREATE OR REPLACE VIEW ${d}.v_domain_visibility_daily\` AS
SELECT DATE(fetched_at) AS day, domain, location_code, language_code,
  ANY_VALUE(organic_keywords HAVING MAX fetched_at) AS organic_keywords,
  ANY_VALUE(organic_traffic HAVING MAX fetched_at) AS organic_traffic,
  ANY_VALUE(traffic_value HAVING MAX fetched_at) AS traffic_value
FROM ${d}.domain_metrics\`
GROUP BY day, domain, location_code, language_code`,
    `CREATE OR REPLACE VIEW ${d}.v_rank_history_daily\` AS
SELECT DATE(fetched_at) AS day, project_id, domain, is_competitor, keyword, location_code,
  ANY_VALUE(position HAVING MAX fetched_at) AS position,
  ANY_VALUE(url HAVING MAX fetched_at) AS url
FROM ${d}.rank_tracking\`
GROUP BY day, project_id, domain, is_competitor, keyword, location_code`,
    `CREATE OR REPLACE VIEW ${d}.v_share_of_voice_latest\` AS
SELECT * EXCEPT(rn) FROM (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY seed, location_code, language_code, domain ORDER BY fetched_at DESC) AS rn
  FROM ${d}.serp_share_of_voice\`
) WHERE rn = 1`,
    `CREATE OR REPLACE VIEW ${d}.v_data_quality_daily\` AS
SELECT DATE(fetched_at) AS day, feature, clean_version,
  COUNT(*) AS batches, SUM(rows_in) AS rows_in, SUM(rows_out) AS rows_out,
  SAFE_DIVIDE(SUM(rows_in) - SUM(rows_out), SUM(rows_in)) AS drop_rate,
  SUM(api_cost_usd) AS api_cost_usd
FROM ${d}.ingestions\`
WHERE NOT is_mock
GROUP BY day, feature, clean_version`,
  ];
}
