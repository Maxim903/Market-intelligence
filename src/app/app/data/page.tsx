import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { warehouseConfig } from "@/lib/warehouse/config";
import { outboxStats } from "@/lib/warehouse/flush";
import { CLEAN_VERSION } from "@/lib/pipeline/version";
import type { QualitySnapshot } from "@/lib/pipeline/quality";
import { fmt, money } from "@/lib/format";
import { Badge, Card, PageHeader, Stat } from "@/components/ui";

const WH: Record<string, { label: string; cls: string }> = {
  done: { label: "Synchronisé", cls: "bg-emerald-50 text-emerald-800" },
  pending: { label: "En file", cls: "bg-sky-50 text-sky-800" },
  failed: { label: "Échec", cls: "bg-red-50 text-red-800" },
  skipped: { label: "Démo (non envoyé)", cls: "bg-amber-50 text-amber-800" },
  disabled: { label: "Entrepôt désactivé", cls: "bg-zinc-100 text-zinc-700" },
};

/** Agrège les problèmes de tous les sous-lots (ex. un rapport SERP par mot-clé suivi). */
function topIssues(q: QualitySnapshot[]) {
  const all = new Map<string, number>();
  const add = (k: string, v: number) => all.set(k, (all.get(k) ?? 0) + v);
  for (const r of q) {
    // Les rejets pèsent plus lourd que les corrections : on les liste en premier.
    for (const [k, v] of Object.entries(r.dropped)) add(`${r.dataset} · rejet : ${k}`, v);
    for (const [k, v] of Object.entries(r.fixed)) add(`${r.dataset} · corrigé : ${k}`, v);
  }
  return [...all.entries()].sort((a, b) => Number(b[0].includes("rejet")) - Number(a[0].includes("rejet")) || b[1] - a[1]);
}

export default async function DataPage() {
  const user = await requireUser();
  const cfg = warehouseConfig();
  const since = new Date(Date.now() - 30 * 86400_000);
  const [logs, agg, stats] = await Promise.all([
    prisma.ingestionLog.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 40 }),
    prisma.ingestionLog.aggregate({ where: { userId: user.id, createdAt: { gte: since } }, _sum: { rowsIn: true, rowsOut: true, apiCost: true }, _count: true }),
    outboxStats(),
  ]);
  const rowsIn = agg._sum.rowsIn ?? 0;
  const rowsOut = agg._sum.rowsOut ?? 0;

  return (
    <>
      <PageHeader
        title="Qualité des données & entrepôt"
        description="Chaque réponse DataForSEO est nettoyée (normalisation, bornes, valeurs aberrantes, doublons) avant d'être enregistrée, mise en cache ou envoyée vers BigQuery."
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Lots ingérés (30 j)" value={fmt(agg._count)} hint={`Règles de nettoyage v${CLEAN_VERSION}`} />
        <Stat label="Lignes reçues → conservées" value={`${fmt(rowsIn)} → ${fmt(rowsOut)}`} hint={rowsIn ? `${((1 - rowsOut / rowsIn) * 100).toFixed(1)} % rejetées` : undefined} />
        <Stat label="Coût API (30 j)" value={money(agg._sum.apiCost ?? 0)} />
        <Stat
          label="Entrepôt BigQuery"
          value={cfg.enabled ? "Connecté" : "Désactivé"}
          tone={cfg.enabled ? "good" : "bad"}
          hint={cfg.enabled ? `${cfg.projectId}.${cfg.dataset} (${cfg.location})` : "Renseignez GCP_PROJECT_ID"}
        />
      </div>

      {cfg.enabled && (
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          {(["pending", "sending", "done", "failed"] as const).map((s) => (
            <div key={s} className="rounded-lg border border-line bg-white px-4 py-2">
              <span className="text-ink-2">{{ pending: "En file", sending: "En cours d'envoi", done: "Envoyés", failed: "En échec" }[s]} : </span>
              <span className="font-medium tnum">{fmt(stats[s]?.batches ?? 0)} lots · {fmt(stats[s]?.rows ?? 0)} lignes</span>
            </div>
          ))}
        </div>
      )}

      <Card className="mt-6" pad={false} title="Dernières ingestions" subtitle="Les résultats servis depuis le cache ne sont pas ré-ingérés.">
        {logs.length ? (
          <div className="overflow-auto">
            <table className="data">
              <thead><tr><th>Date</th><th>Module</th><th>Requête</th><th className="num">Reçues</th><th className="num">Conservées</th><th>Principaux problèmes corrigés / rejetés</th><th>Entrepôt</th></tr></thead>
              <tbody>
                {logs.map((l) => {
                  const issues = topIssues(JSON.parse(l.quality) as QualitySnapshot[]);
                  const wh = WH[l.warehouseStatus] ?? WH.disabled;
                  return (
                    <tr key={l.id}>
                      <td className="whitespace-nowrap text-xs text-ink-2">{l.createdAt.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</td>
                      <td>{l.feature}{l.mock && <Badge className="ml-1 bg-amber-50 text-amber-800">démo</Badge>}</td>
                      <td className="max-w-48 truncate">{l.query}</td>
                      <td className="num">{fmt(l.rowsIn)}</td>
                      <td className="num">{fmt(l.rowsOut)}</td>
                      <td className="max-w-md text-xs text-ink-2">
                        {issues.length ? issues.slice(0, 3).map(([k, v]) => <div key={k} className="truncate">{k} <span className="tnum">×{v}</span></div>) : "Aucun"}
                      </td>
                      <td><Badge className={wh.cls}>{wh.label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-5 text-sm text-ink-2">Aucune ingestion pour l'instant : lancez une analyse.</p>
        )}
      </Card>

      <Card className="mt-6" title="Règles de nettoyage appliquées">
        <ul className="grid gap-x-8 gap-y-2 text-sm text-ink-2 sm:grid-cols-2">
          <li><b className="text-ink">Mots-clés</b> : Unicode NFC, minuscules, espaces et caractères invisibles retirés ; rejet si vide ou &gt; 200 caractères.</li>
          <li><b className="text-ink">Domaines</b> : protocole, www, chemin et port retirés ; IDN en punycode ; format validé.</li>
          <li><b className="text-ink">URL</b> : http(s) uniquement, fragment et paramètres de tracking (utm_*, gclid…) retirés.</li>
          <li><b className="text-ink">Nombres</b> : conversion des chaînes, bornes métier (difficulté 0–100, concurrence 0–1, positions 1–200), valeurs aberrantes → NULL.</li>
          <li><b className="text-ink">Valeurs manquantes</b> : un volume inconnu reste NULL dans l'entrepôt (jamais confondu avec 0).</li>
          <li><b className="text-ink">Historique mensuel</b> : mois invalides ou futurs retirés, doublons fusionnés, tri chronologique.</li>
          <li><b className="text-ink">Textes SERP</b> : HTML retiré, entités décodées, longueur bornée.</li>
          <li><b className="text-ink">Cohérence</b> : doublons fusionnés, URL hors domaine rejetées, domaine analysé exclu de ses concurrents.</li>
          <li><b className="text-ink">Schéma</b> : chaque ligne est validée contre le schéma BigQuery avant envoi.</li>
          <li><b className="text-ink">Traçabilité</b> : chaque lot porte un ingestion_id et la version des règles.</li>
        </ul>
      </Card>
    </>
  );
}
