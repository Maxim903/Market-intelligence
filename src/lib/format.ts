const nf = new Intl.NumberFormat("fr-FR");
const cf = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 });

export function fmt(n: number | null | undefined) {
  return n == null ? "—" : nf.format(Math.round(n));
}

export function compact(n: number | null | undefined) {
  return n == null ? "—" : cf.format(n);
}

export function money(n: number | null | undefined, currency = "USD") {
  if (n == null) return "—";
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
}

export function pct(n: number | null | undefined, digits = 0) {
  return n == null ? "—" : `${(n * 100).toFixed(digits)} %`;
}

export function normalizeDomain(input: string) {
  return input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
}
