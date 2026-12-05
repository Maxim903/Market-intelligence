/**
 * Crée (idempotent) le dataset BigQuery, les tables partitionnées/clusterisées et les vues.
 *   npm run warehouse:setup             → applique
 *   npm run warehouse:setup -- --print  → affiche seulement le SQL
 */
import "dotenv/config";
import { bigquery, warehouseConfig } from "../src/lib/warehouse/config";
import { TABLES, tableDdl, viewsDdl } from "../src/lib/warehouse/schema";

async function main() {
  const cfg = warehouseConfig();
  const print = process.argv.includes("--print");
  const project = cfg.projectId || "VOTRE_PROJET";
  const statements = [
    `CREATE SCHEMA IF NOT EXISTS \`${project}.${cfg.dataset}\` OPTIONS(location=${JSON.stringify(cfg.location)}, description="Entrepôt Marketscope : données DataForSEO nettoyées");`,
    ...TABLES.map((t) => tableDdl(project, cfg.dataset, t, cfg.partitionExpirationDays)),
    ...viewsDdl(project, cfg.dataset).map((v) => v + ";"),
  ];
  if (print) {
    console.log(statements.join("\n\n"));
    return;
  }
  if (!cfg.enabled) throw new Error("GCP_PROJECT_ID manquant dans .env");
  const bq = bigquery();
  for (const sql of statements) {
    const name = sql.match(/`[^`]+\.([^`]+)`/)?.[1] ?? cfg.dataset;
    await bq.query({ query: sql, location: cfg.location });
    console.log("✓", name);
  }
  console.log(`Entrepôt prêt : ${project}.${cfg.dataset} (${cfg.location})`);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
