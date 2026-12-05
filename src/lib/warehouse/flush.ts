import { prisma } from "../db";
import { bigquery, warehouseConfig } from "./config";

const MAX_ATTEMPTS = 6;
const STALE_MS = 10 * 60_000;

type InsertError = { row?: { insertId?: string }; errors?: { message?: string; reason?: string }[] };

/**
 * Envoie les lots en attente vers BigQuery (streaming insert, insertId = dédoublonnage
 * côté BigQuery en cas de renvoi). Chaque lot est réservé avant envoi pour que deux
 * exécutions concurrentes ne l'envoient pas deux fois. En cas d'échec partiel, seules
 * les lignes refusées restent en file. Appelé après chaque recherche et par le cron.
 */
export async function flushOutbox(limit = 50) {
  const cfg = warehouseConfig();
  if (!cfg.enabled) return { enabled: false, sent: 0, failed: 0, rows: 0 };

  // Lots restés "sending" (processus interrompu) : remis en file.
  await prisma.warehouseOutbox.updateMany({
    where: { status: "sending", createdAt: { lt: new Date(Date.now() - STALE_MS) } },
    data: { status: "pending" },
  });

  const batch = await prisma.warehouseOutbox.findMany({ where: { status: "pending" }, orderBy: { createdAt: "asc" }, take: limit });
  const dataset = bigquery().dataset(cfg.dataset);
  let sent = 0;
  let failed = 0;
  let rowsSent = 0;
  const touched = new Set<string>();

  for (const entry of batch) {
    const claim = await prisma.warehouseOutbox.updateMany({ where: { id: entry.id, status: "pending" }, data: { status: "sending" } });
    if (claim.count !== 1) continue;
    touched.add(entry.ingestionId);
    const rows = JSON.parse(entry.payload) as Record<string, unknown>[];
    const items = rows.map((json, i) => ({ insertId: `${entry.id}:${i}`, json }));
    try {
      await dataset.table(entry.table).insert(items, { raw: true, skipInvalidRows: false, ignoreUnknownValues: false });
      await prisma.warehouseOutbox.update({ where: { id: entry.id }, data: { status: "done", sentAt: new Date(), attempts: { increment: 1 }, lastError: null } });
      sent++;
      rowsSent += rows.length;
    } catch (err) {
      const e = err as Error & { name?: string; errors?: InsertError[] };
      let remaining = rows;
      let message = e.message;
      if (e.name === "PartialFailureError" && Array.isArray(e.errors)) {
        const bad = new Set(e.errors.map((x) => x.row?.insertId).filter(Boolean) as string[]);
        remaining = rows.filter((_, i) => bad.has(`${entry.id}:${i}`));
        rowsSent += rows.length - remaining.length;
        message = e.errors.flatMap((x) => x.errors?.map((y) => `${y.reason}: ${y.message}`) ?? []).slice(0, 5).join(" | ");
      }
      const attempts = entry.attempts + 1;
      await prisma.warehouseOutbox.update({
        where: { id: entry.id },
        data: {
          status: attempts >= MAX_ATTEMPTS ? "failed" : "pending",
          attempts,
          lastError: message.slice(0, 2000),
          payload: JSON.stringify(remaining),
          rowCount: remaining.length,
        },
      });
      failed++;
      console.error(`[warehouse] échec ${entry.table} (${entry.id}, tentative ${attempts})`, message);
    }
  }

  // Statut agrégé par ingestion.
  for (const id of touched) {
    const entries = await prisma.warehouseOutbox.groupBy({ by: ["status"], where: { ingestionId: id }, _count: true });
    const s = new Set(entries.map((x) => x.status));
    const status = s.has("failed") ? "failed" : s.size === 1 && s.has("done") ? "done" : "pending";
    await prisma.ingestionLog.update({ where: { id }, data: { warehouseStatus: status } }).catch(() => {});
  }

  return { enabled: true, sent, failed, rows: rowsSent };
}

/** Relance les lots en échec définitif (après correction d'un problème de schéma, par ex.). */
export async function retryFailed() {
  const r = await prisma.warehouseOutbox.updateMany({ where: { status: "failed" }, data: { status: "pending", attempts: 0 } });
  return r.count;
}

export async function outboxStats() {
  const rows = await prisma.warehouseOutbox.groupBy({ by: ["status"], _count: true, _sum: { rowCount: true } });
  return Object.fromEntries(rows.map((r) => [r.status, { batches: r._count, rows: r._sum.rowCount ?? 0 }])) as Record<string, { batches: number; rows: number }>;
}
