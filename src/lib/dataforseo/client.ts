import { createHash } from "node:crypto";
import { prisma } from "../db";
import { mockResponse } from "./mock";
import { CLEAN_VERSION } from "../pipeline/version";
import type { QualitySnapshot } from "../pipeline/quality";
import type { WarehouseBatch } from "./types";

const BASE_URL = "https://api.dataforseo.com/v3";

export class DataForSeoError extends Error {
  constructor(message: string, public code?: number) {
    super(message);
  }
}

type DfsTask<T> = {
  id: string;
  status_code: number;
  status_message: string;
  cost: number;
  result: T[] | null;
};

type DfsResponse<T> = {
  status_code: number;
  status_message: string;
  cost: number;
  tasks: DfsTask<T>[];
};

export function isMockMode() {
  return !process.env.DATAFORSEO_LOGIN || !process.env.DATAFORSEO_PASSWORD;
}

function cacheTtlMs() {
  const h = Number(process.env.DATAFORSEO_CACHE_TTL_HOURS ?? 24);
  return (Number.isFinite(h) && h > 0 ? h : 24) * 3600_000;
}

function authHeader() {
  const raw = `${process.env.DATAFORSEO_LOGIN}:${process.env.DATAFORSEO_PASSWORD}`;
  return `Basic ${Buffer.from(raw).toString("base64")}`;
}

/**
 * Appelle un endpoint "live" DataForSEO avec une seule tâche et renvoie le premier résultat BRUT.
 * Le résultat brut n'est jamais stocké tel quel : il passe d'abord par le nettoyage
 * (lib/pipeline/clean.ts), puis seul le résultat propre est mis en cache (services.ts).
 * Sans identifiants, renvoie des données de démonstration.
 */
export async function dfsPost<T>(endpoint: string, task: Record<string, unknown>): Promise<{ result: T; cost: number; mock: boolean }> {
  const mock = isMockMode();
  let body: DfsResponse<T>;
  if (mock) {
    body = mockResponse(endpoint, task) as DfsResponse<T>;
  } else {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method: "POST",
      headers: { Authorization: authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify([task]),
      cache: "no-store",
    });
    if (res.status === 401) throw new DataForSeoError("Identifiants DataForSEO invalides", 401);
    if (!res.ok) throw new DataForSeoError(`DataForSEO HTTP ${res.status}`, res.status);
    body = (await res.json()) as DfsResponse<T>;
  }

  if (body.status_code !== 20000) throw new DataForSeoError(body.status_message, body.status_code);
  const t = body.tasks?.[0];
  if (!t) throw new DataForSeoError("Réponse DataForSEO vide");
  if (t.status_code !== 20000) {
    // 40102 = "No Search Results" : on renvoie un résultat vide plutôt qu'une erreur.
    if (t.status_code === 40102) return { result: {} as T, cost: t.cost ?? 0, mock };
    throw new DataForSeoError(t.status_message, t.status_code);
  }
  return { result: (t.result?.[0] ?? {}) as T, cost: t.cost ?? 0, mock };
}

export type CacheEntry<D> = { data: D; quality: QualitySnapshot[]; sinks: WarehouseBatch[]; cost: number };

/**
 * Cache des résultats NETTOYÉS. La clé inclut la version des règles de nettoyage :
 * modifier les règles invalide automatiquement les anciennes entrées.
 */
export async function cachedClean<D>(
  scope: string,
  params: unknown,
  produce: () => Promise<CacheEntry<D>>,
  opts: { cache?: boolean } = {},
): Promise<CacheEntry<D> & { cached: boolean; mock: boolean }> {
  const mock = isMockMode();
  const useCache = opts.cache !== false;
  const key = createHash("sha256").update(`${CLEAN_VERSION}:${mock ? "mock:" : ""}${scope}:${JSON.stringify(params)}`).digest("hex");
  if (useCache) {
    const hit = await prisma.apiCache.findUnique({ where: { key } });
    if (hit && hit.expiresAt > new Date()) {
      const entry = JSON.parse(hit.payload) as CacheEntry<D>;
      return { ...entry, cost: 0, cached: true, mock };
    }
  }
  const entry = await produce();
  if (useCache) {
    const payload = JSON.stringify(entry);
    const expiresAt = new Date(Date.now() + cacheTtlMs());
    await prisma.apiCache.upsert({
      where: { key },
      create: { key, endpoint: scope, payload, cost: entry.cost, expiresAt },
      update: { payload, cost: entry.cost, expiresAt, createdAt: new Date() },
    });
  }
  return { ...entry, cached: false, mock };
}

/** Solde du compte DataForSEO (null en mode démo). */
export async function getAccountBalance(): Promise<{ balance: number; login: string } | null> {
  if (isMockMode()) return null;
  try {
    const res = await fetch(`${BASE_URL}/appendix/user_data`, { headers: { Authorization: authHeader() }, cache: "no-store" });
    if (!res.ok) return null;
    const json = await res.json();
    const r = json?.tasks?.[0]?.result?.[0];
    return r ? { balance: r.money?.balance ?? 0, login: r.login } : null;
  } catch {
    return null;
  }
}
