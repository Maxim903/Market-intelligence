import { createHash } from "node:crypto";
import { prisma } from "../db";
import { mockResponse } from "./mock";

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

export type DfsResult<T> = { result: T; cost: number; cached: boolean; mock: boolean };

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
 * Appelle un endpoint "live" DataForSEO avec une seule tâche et renvoie le premier résultat.
 * Les réponses sont mises en cache en base (clé = endpoint + corps) pour éviter de repayer
 * les mêmes requêtes. Sans identifiants, renvoie des données de démonstration.
 */
export async function dfsPost<T>(endpoint: string, task: Record<string, unknown>, opts: { cache?: boolean } = {}): Promise<DfsResult<T>> {
  const useCache = opts.cache !== false;
  const mock = isMockMode();
  const key = createHash("sha256").update(`${mock ? "mock:" : ""}${endpoint}:${JSON.stringify(task)}`).digest("hex");

  if (useCache) {
    const hit = await prisma.apiCache.findUnique({ where: { key } });
    if (hit && hit.expiresAt > new Date()) {
      return { result: JSON.parse(hit.payload) as T, cost: 0, cached: true, mock };
    }
  }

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
    if (t.status_code === 40102) return { result: {} as T, cost: t.cost ?? 0, cached: false, mock };
    throw new DataForSeoError(t.status_message, t.status_code);
  }
  const result = (t.result?.[0] ?? {}) as T;

  if (useCache) {
    const payload = JSON.stringify(result);
    const expiresAt = new Date(Date.now() + cacheTtlMs());
    await prisma.apiCache.upsert({
      where: { key },
      create: { key, endpoint, payload, cost: t.cost ?? 0, expiresAt },
      update: { payload, cost: t.cost ?? 0, expiresAt, createdAt: new Date() },
    });
  }

  return { result, cost: t.cost ?? 0, cached: false, mock };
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
