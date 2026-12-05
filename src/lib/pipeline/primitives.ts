/**
 * Fonctions de nettoyage élémentaires. Toutes acceptent `unknown` : les réponses
 * DataForSEO ne sont pas garanties (null, chaînes à la place de nombres, valeurs
 * aberrantes, HTML dans les titres…). Chaque correction est tracée dans le rapport.
 */
import type { QualityReport } from "./quality";

const ZERO_WIDTH = /[​-‍⁠﻿­]/g;
const CONTROL = /[\u0000-\u001F\u007F-\u009F]/g;

/** Mot-clé : NFC, minuscules, sans caractères invisibles ni espaces multiples. */
export function cleanKeyword(v: unknown, q?: QualityReport, field = "keyword"): string | null {
  if (typeof v !== "string") return null;
  const s = v.normalize("NFC").replace(ZERO_WIDTH, "").replace(CONTROL, " ").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr");
  if (s !== v) q?.fix(field);
  if (!s || s.length > 200 || !/[\p{L}\p{N}]/u.test(s)) return null;
  return s;
}

/** Domaine : sans protocole, www., chemin, port ni point final ; IDN converti en punycode. */
export function cleanDomain(v: unknown, q?: QualityReport, field = "domain"): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  let host: string;
  try {
    const raw = v.trim().toLowerCase();
    host = new URL(/^[a-z]+:\/\//.test(raw) ? raw : `http://${raw}`).hostname;
  } catch {
    return null;
  }
  host = host.replace(/^www\d*\./, "").replace(/\.$/, "");
  if (host !== v) q?.fix(field);
  if (!/^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/.test(host)) return null;
  return host;
}

const TRACKING = /^(utm_[a-z]+|gclid|fbclid|msclkid|mc_[a-z]+|_ga|srsltid)$/i;

/** URL : http(s) uniquement, sans fragment ni paramètres de tracking. */
export function cleanUrl(v: unknown, q?: QualityReport, field = "url"): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  let u: URL;
  try {
    u = new URL(v.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  let changed = false;
  if (u.hash) {
    u.hash = "";
    changed = true;
  }
  for (const k of [...u.searchParams.keys()]) {
    if (TRACKING.test(k)) {
      u.searchParams.delete(k);
      changed = true;
    }
  }
  u.hostname = u.hostname.toLowerCase();
  if (changed) q?.fix(field);
  return u.toString();
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

/** Texte libre (titres, descriptions) : sans HTML, entités décodées, longueur bornée. */
export function cleanText(v: unknown, max = 500, q?: QualityReport, field = "text"): string | null {
  if (typeof v !== "string") return null;
  const s = v
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      const k = e.toLowerCase();
      if (ENTITIES[k]) return ENTITIES[k];
      if (k.startsWith("#x")) return String.fromCodePoint(parseInt(k.slice(2), 16));
      if (k.startsWith("#")) return String.fromCodePoint(Number(k.slice(1)));
      return m;
    })
    .normalize("NFC")
    .replace(ZERO_WIDTH, "")
    .replace(CONTROL, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (s !== v) q?.fix(field);
  if (!s) return null;
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

function toNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

type NumOpts = { min?: number; max?: number; outlier?: number; decimals?: number };

/**
 * Nombre borné. `min`/`max` = bornes connues du champ (valeur ramenée dans l'intervalle),
 * `outlier` = au-delà, la valeur est jugée aberrante et remplacée par null.
 */
export function cleanNumber(v: unknown, opts: NumOpts = {}, q?: QualityReport, field = "number"): number | null {
  if (v == null) return null;
  let n = toNumber(v);
  if (n == null) {
    q?.fix(`${field}.invalid`);
    return null;
  }
  if (typeof v === "string") q?.fix(`${field}.string`);
  if (opts.outlier != null && Math.abs(n) > opts.outlier) {
    q?.fix(`${field}.outlier`);
    return null;
  }
  if (opts.min != null && n < opts.min) {
    q?.fix(`${field}.clamped`);
    n = opts.min;
  }
  if (opts.max != null && n > opts.max) {
    q?.fix(`${field}.clamped`);
    n = opts.max;
  }
  const d = opts.decimals ?? 6;
  return Math.round(n * 10 ** d) / 10 ** d;
}

export function cleanInt(v: unknown, opts: Omit<NumOpts, "decimals"> = {}, q?: QualityReport, field = "int") {
  return cleanNumber(v, { ...opts, decimals: 0 }, q, field);
}

/** Date DataForSEO ("2021-03-15 00:00:00 +00:00", ISO, timestamp) → ISO 8601 UTC. */
export function cleanDate(v: unknown, q?: QualityReport, field = "date"): string | null {
  if (v == null || v === "") return null;
  let d: Date;
  if (typeof v === "number") d = new Date(v < 1e12 ? v * 1000 : v);
  else if (typeof v === "string") {
    const m = v.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?\s*([+-]\d{2}:?\d{2}|Z)?$/);
    d = m ? new Date(`${m[1]}T${m[2]}${m[3] ? (m[3] === "Z" ? "Z" : m[3].replace(/^([+-]\d{2})(\d{2})$/, "$1:$2")) : "Z"}`) : new Date(v);
  } else return null;
  const t = d.getTime();
  // Bornes de plausibilité : Google n'existait pas avant 1998, pas de date dans le futur lointain.
  if (!Number.isFinite(t) || t < Date.UTC(1998, 0, 1) || t > Date.now() + 366 * 86400_000) {
    q?.fix(`${field}.invalid`);
    return null;
  }
  return d.toISOString();
}

export const INTENTS = ["informational", "navigational", "commercial", "transactional"] as const;
export type CleanIntent = (typeof INTENTS)[number];

export function cleanIntent(v: unknown, q?: QualityReport): CleanIntent | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if ((INTENTS as readonly string[]).includes(s)) return s as CleanIntent;
  q?.fix("intent.unknown");
  return null;
}

/** Déduplique par clé en gardant la ligne préférée (par défaut : la première rencontrée). */
export function dedupeBy<T>(rows: T[], key: (r: T) => string, q?: QualityReport, prefer?: (a: T, b: T) => T): T[] {
  const map = new Map<string, T>();
  for (const r of rows) {
    const k = key(r);
    const prev = map.get(k);
    if (prev === undefined) map.set(k, r);
    else {
      q?.drop("duplicate");
      if (prefer) map.set(k, prefer(prev, r));
    }
  }
  return [...map.values()];
}
