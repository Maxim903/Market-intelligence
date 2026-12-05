import { NextResponse } from "next/server";
import { flushOutbox } from "@/lib/warehouse/flush";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Vide la file d'attente vers BigQuery. À appeler par un cron (Vercel Cron, Cloud Scheduler…)
 * avec l'en-tête `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  let total = { sent: 0, failed: 0, rows: 0, enabled: true };
  // Plusieurs passes tant qu'il reste des lots, dans la limite du temps alloué.
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    const r = await flushOutbox(100);
    total = { enabled: r.enabled, sent: total.sent + r.sent, failed: total.failed + r.failed, rows: total.rows + r.rows };
    if (!r.enabled || r.sent + r.failed === 0) break;
  }
  return NextResponse.json(total);
}
