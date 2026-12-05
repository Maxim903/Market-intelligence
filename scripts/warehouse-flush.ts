/** Vide la file d'attente vers BigQuery depuis la ligne de commande (`--retry-failed` pour relancer les échecs). */
import "dotenv/config";
import { flushOutbox, outboxStats, retryFailed } from "../src/lib/warehouse/flush";

async function main() {
  if (process.argv.includes("--retry-failed")) console.log(`${await retryFailed()} lot(s) remis en file`);
  for (;;) {
    const r = await flushOutbox(100);
    console.log(r);
    if (!r.enabled || r.sent + r.failed === 0) break;
  }
  console.log(await outboxStats());
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
