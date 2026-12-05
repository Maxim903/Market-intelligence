import { beforeEach, describe, expect, it, vi } from "vitest";

const inserted: { table: string; rows: { insertId: string; json: Record<string, unknown> }[] }[] = [];
let failNext: "partial" | "total" | null = null;

vi.mock("../src/lib/warehouse/config", async (orig) => {
  const real = await orig<typeof import("../src/lib/warehouse/config")>();
  return {
    ...real,
    bigquery: () => ({
      dataset: () => ({
        table: (table: string) => ({
          insert: async (rows: { insertId: string; json: Record<string, unknown> }[]) => {
            if (failNext === "total") {
              failNext = null;
              throw new Error("503 backend error");
            }
            if (failNext === "partial") {
              failNext = null;
              const err = Object.assign(new Error("partial"), {
                name: "PartialFailureError",
                errors: [{ row: rows[0], errors: [{ reason: "invalid", message: "bad row" }] }],
              });
              inserted.push({ table, rows: rows.slice(1) });
              throw err;
            }
            inserted.push({ table, rows });
          },
        }),
      }),
    }),
  };
});

import { prisma } from "../src/lib/db";
import { recordIngestion } from "../src/lib/warehouse/ingest";
import { flushOutbox } from "../src/lib/warehouse/flush";
import { tableDef, validateRow } from "../src/lib/warehouse/schema";

const ctx = { location: 2250, language: "fr" };
let userId: string;

function result(rows: Record<string, unknown>[], opts: { mock?: boolean; cached?: boolean } = {}) {
  return {
    meta: { cost: 0.01, cached: !!opts.cached, mock: !!opts.mock },
    quality: [{ dataset: "keywords", rowsIn: rows.length + 1, rowsOut: rows.length, dropped: { invalid_keyword: 1 }, fixed: {} }],
    sinks: [{ table: "keyword_metrics", rows }],
  };
}

const goodRow = (keyword: string) => ({
  location_code: 2250, language_code: "fr", keyword, volume: 100, cpc: 1.2, competition: 0.4, competition_level: "MEDIUM",
  difficulty: 30, intent: "commercial", monthly_searches: [{ month: "2026-01-01", volume: 90 }], source: "keyword_ideas", seed: "x",
});

beforeEach(async () => {
  inserted.length = 0;
  failNext = null;
  vi.stubEnv("GCP_PROJECT_ID", "test-project");
  await prisma.warehouseOutbox.deleteMany();
  await prisma.ingestionLog.deleteMany();
  const u = await prisma.user.upsert({ where: { email: "wh@test.fr" }, create: { email: "wh@test.fr", passwordHash: "x" }, update: {} });
  userId = u.id;
});

describe("validateRow", () => {
  it("refuse types invalides et champs obligatoires manquants, sérialise le JSON", () => {
    const t = tableDef("keyword_metrics");
    const meta = { ingestion_id: "i", fetched_at: new Date().toISOString() };
    expect(validateRow(t, { ...meta, ...goodRow("a"), volume: 1.5 }).error).toMatch(/volume : entier attendu/);
    expect(validateRow(t, { ...meta, ...goodRow("a"), keyword: null }).error).toMatch(/keyword : manquant/);
    const ok = validateRow(t, { ...meta, ...goodRow("a"), extra: "ignorée" });
    expect(ok.row).not.toHaveProperty("extra");
    expect(typeof ok.row!.monthly_searches).toBe("string");
  });
});

describe("ingestion → outbox → BigQuery", () => {
  it("met en file les lignes valides, écarte les invalides et journalise", async () => {
    const id = await recordIngestion({ userId, feature: "keywords", query: "x", ctx, result: result([goodRow("a"), goodRow("b"), { ...goodRow("c"), difficulty: "élevé" }]) });
    const log = await prisma.ingestionLog.findUniqueOrThrow({ where: { id: id! } });
    expect(log).toMatchObject({ warehouseStatus: "pending", rowsIn: 4, rowsOut: 3 });
    const quality = JSON.parse(log.quality);
    expect(quality.find((q: { dataset: string }) => q.dataset === "warehouse")).toMatchObject({ rowsIn: 3, rowsOut: 2 });

    const r = await flushOutbox();
    expect(r).toMatchObject({ sent: 2, failed: 0 });
    const kw = inserted.find((i) => i.table === "keyword_metrics")!;
    expect(kw.rows.map((x) => x.json.keyword)).toEqual(["a", "b"]);
    expect(kw.rows[0].json).toMatchObject({ ingestion_id: id, location_code: 2250 });
    expect(kw.rows[0].insertId).toMatch(/:0$/);
    const ing = inserted.find((i) => i.table === "ingestions")!.rows[0].json;
    expect(ing).toMatchObject({ workspace_id: userId, feature: "keywords", is_mock: false, rows_in: 4, rows_out: 3 });
    expect((await prisma.ingestionLog.findUniqueOrThrow({ where: { id: id! } })).warehouseStatus).toBe("done");
  });

  it("n'ingère ni les résultats en cache ni (par défaut) les données de démo", async () => {
    expect(await recordIngestion({ userId, feature: "keywords", ctx, result: result([goodRow("a")], { cached: true }) })).toBeNull();
    const id = await recordIngestion({ userId, feature: "keywords", ctx, result: result([goodRow("a")], { mock: true }) });
    expect((await prisma.ingestionLog.findUniqueOrThrow({ where: { id: id! } })).warehouseStatus).toBe("skipped");
    expect(await prisma.warehouseOutbox.count()).toBe(0);
  });

  it("garde en file uniquement les lignes refusées en cas d'échec partiel, et réessaie", async () => {
    await recordIngestion({ userId, feature: "keywords", ctx, result: result([goodRow("a"), goodRow("b"), goodRow("c")]) });
    failNext = "partial";
    const first = await flushOutbox();
    expect(first.failed).toBe(1);
    const pending = await prisma.warehouseOutbox.findFirstOrThrow({ where: { table: "keyword_metrics" } });
    expect(pending).toMatchObject({ status: "pending", rowCount: 1, attempts: 1 });
    expect(JSON.parse(pending.payload)[0].keyword).toBe("a");

    const second = await flushOutbox();
    expect(second.failed).toBe(0);
    expect(await prisma.warehouseOutbox.count({ where: { status: { not: "done" } } })).toBe(0);
  });

  it("ne fait rien si l'entrepôt n'est pas configuré", async () => {
    vi.stubEnv("GCP_PROJECT_ID", "");
    const id = await recordIngestion({ userId, feature: "keywords", ctx, result: result([goodRow("a")]) });
    expect((await prisma.ingestionLog.findUniqueOrThrow({ where: { id: id! } })).warehouseStatus).toBe("disabled");
    expect(await flushOutbox()).toMatchObject({ enabled: false });
  });
});
