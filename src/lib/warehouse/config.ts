import { BigQuery } from "@google-cloud/bigquery";

export function warehouseConfig() {
  const projectId = process.env.GCP_PROJECT_ID;
  return {
    enabled: !!projectId,
    projectId: projectId ?? "",
    dataset: process.env.BIGQUERY_DATASET || "market_intelligence",
    location: process.env.BIGQUERY_LOCATION || "EU",
    includeMock: process.env.WAREHOUSE_INCLUDE_MOCK === "true",
    partitionExpirationDays: Number(process.env.BIGQUERY_PARTITION_EXPIRATION_DAYS) || undefined,
  };
}

function credentials() {
  const raw = process.env.GCP_SERVICE_ACCOUNT_JSON;
  if (!raw) return undefined; // Application Default Credentials (GOOGLE_APPLICATION_CREDENTIALS, Workload Identity…)
  const json = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  const c = JSON.parse(json);
  return { client_email: c.client_email as string, private_key: c.private_key as string };
}

let client: BigQuery | null = null;

export function bigquery() {
  const cfg = warehouseConfig();
  if (!cfg.enabled) throw new Error("Entrepôt désactivé : GCP_PROJECT_ID manquant");
  client ??= new BigQuery({ projectId: cfg.projectId, location: cfg.location, credentials: credentials() });
  return client;
}
