/**
 * Rapport de qualité d'un lot nettoyé : combien de lignes sont entrées, sorties,
 * rejetées (par motif) et corrigées (par champ). Persisté avec chaque ingestion.
 */
export type QualitySnapshot = {
  dataset: string;
  rowsIn: number;
  rowsOut: number;
  dropped: Record<string, number>;
  fixed: Record<string, number>;
};

export class QualityReport {
  rowsIn = 0;
  rowsOut = 0;
  dropped: Record<string, number> = {};
  fixed: Record<string, number> = {};

  constructor(public dataset: string) {}

  drop(reason: string) {
    this.dropped[reason] = (this.dropped[reason] ?? 0) + 1;
  }

  fix(field: string) {
    this.fixed[field] = (this.fixed[field] ?? 0) + 1;
  }

  get droppedCount() {
    return Object.values(this.dropped).reduce((s, n) => s + n, 0);
  }

  toJSON(): QualitySnapshot {
    return { dataset: this.dataset, rowsIn: this.rowsIn, rowsOut: this.rowsOut, dropped: this.dropped, fixed: this.fixed };
  }
}

export function mergeQuality(reports: QualitySnapshot[]): QualitySnapshot {
  const out: QualitySnapshot = { dataset: reports.map((r) => r.dataset).join("+"), rowsIn: 0, rowsOut: 0, dropped: {}, fixed: {} };
  for (const r of reports) {
    out.rowsIn += r.rowsIn;
    out.rowsOut += r.rowsOut;
    for (const [k, v] of Object.entries(r.dropped)) out.dropped[`${r.dataset}.${k}`] = (out.dropped[`${r.dataset}.${k}`] ?? 0) + v;
    for (const [k, v] of Object.entries(r.fixed)) out.fixed[`${r.dataset}.${k}`] = (out.fixed[`${r.dataset}.${k}`] ?? 0) + v;
  }
  return out;
}
