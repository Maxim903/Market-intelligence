import { randomUUID } from "node:crypto";
import { prisma } from "../db";
import type { Ctx } from "../dataforseo/types";
import type { Result } from "../dataforseo/services";
import { CLEAN_VERSION } from "../pipeline/version";
import { mergeQuality, type QualitySnapshot } from "../pipeline/quality";
import { warehouseConfig } from "./config";
import { tableDef, TABLE_NAMES, validateRow } from "./schema";

const CHUNK = 500; // lignes par requête d'insertion BigQuery

type Ingest = {
  userId: string;
  feature: string;
  query?: string;
  ctx?: Ctx;
  result: Pick<Result<unknown>, "meta" | "quality" | "sinks">;
};

/**
 * Enregistre une ingestion : journal + rapport qualité en base, puis met en file
 * les lignes propres (validées contre le schéma) pour BigQuery. Un résultat servi
 * depuis le cache n'est pas ré-ingéré : il l'a déjà été lors de sa collecte.
 */
export async function recordIngestion({ userId, feature, query, ctx, result }: Ingest): Promise<string | null> {
  if (result.meta.cached) return null;
  const cfg = warehouseConfig();
  const id = randomUUID();
  const fetchedAt = new Date().toISOString();

  // Validation finale contre le schéma de l'entrepôt.
  const warehouseQ: QualitySnapshot = { dataset: "warehouse", rowsIn: 0, rowsOut: 0, dropped: {}, fixed: {} };
  const batches: { table: string; rows: Record<string, unknown>[] }[] = [];
  for (const sink of result.sinks) {
    if (!TABLE_NAMES.has(sink.table)) throw new Error(`Table inconnue : ${sink.table}`);
    const def = tableDef(sink.table);
    const rows: Record<string, unknown>[] = [];
    for (const r of sink.rows) {
      warehouseQ.rowsIn++;
      const v = validateRow(def, { ...r, ingestion_id: id, fetched_at: fetchedAt });
      if (v.row) rows.push(v.row);
      else {
        const k = v.error ?? `${sink.table}.invalid`;
        warehouseQ.dropped[k] = (warehouseQ.dropped[k] ?? 0) + 1;
      }
    }
    warehouseQ.rowsOut += rows.length;
    if (rows.length) batches.push({ table: sink.table, rows });
  }
  if (Object.keys(warehouseQ.dropped).length) console.warn("[warehouse] lignes rejetées par le schéma", warehouseQ.dropped);

  const quality = [...result.quality, warehouseQ];
  const merged = mergeQuality(result.quality);
  const send = cfg.enabled && (!result.meta.mock || cfg.includeMock);
  const status = !cfg.enabled ? "disabled" : send ? "pending" : "skipped";

  if (send) {
    const log = validateRow(tableDef("ingestions"), {
      ingestion_id: id,
      fetched_at: fetchedAt,
      workspace_id: userId,
      feature,
      query: query ?? null,
      location_code: ctx?.location ?? null,
      language_code: ctx?.language ?? null,
      api_cost_usd: result.meta.cost,
      is_mock: result.meta.mock,
      clean_version: CLEAN_VERSION,
      rows_in: merged.rowsIn,
      rows_out: merged.rowsOut,
      dropped: { ...merged.dropped, ...Object.fromEntries(Object.entries(warehouseQ.dropped).map(([k, v]) => [`warehouse.${k}`, v])) },
      fixed: merged.fixed,
      tables: [...new Set(batches.map((b) => b.table))],
    });
    if (log.row) batches.push({ table: "ingestions", rows: [log.row] });
  }

  await prisma.$transaction([
    prisma.ingestionLog.create({
      data: {
        id, userId, feature, query, apiCost: result.meta.cost, mock: result.meta.mock, cleanVersion: CLEAN_VERSION,
        rowsIn: merged.rowsIn, rowsOut: merged.rowsOut, quality: JSON.stringify(quality), warehouseStatus: status,
      },
    }),
    ...(send
      ? batches.flatMap((b) =>
          Array.from({ length: Math.ceil(b.rows.length / CHUNK) }, (_, i) => {
            const rows = b.rows.slice(i * CHUNK, (i + 1) * CHUNK);
            return prisma.warehouseOutbox.create({ data: { ingestionId: id, table: b.table, payload: JSON.stringify(rows), rowCount: rows.length } });
          }),
        )
      : []),
  ]);
  return id;
}
