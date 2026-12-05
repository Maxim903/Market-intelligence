export type Market = { code: number; name: string; languages: { code: string; name: string }[] };

// Sous-ensemble des localisations supportées par DataForSEO Labs (location_code Google Ads).
export const MARKETS: Market[] = [
  { code: 2250, name: "France", languages: [{ code: "fr", name: "Français" }] },
  { code: 2056, name: "Belgique", languages: [{ code: "fr", name: "Français" }, { code: "nl", name: "Néerlandais" }] },
  { code: 2756, name: "Suisse", languages: [{ code: "fr", name: "Français" }, { code: "de", name: "Allemand" }] },
  { code: 2124, name: "Canada", languages: [{ code: "fr", name: "Français" }, { code: "en", name: "Anglais" }] },
  { code: 2504, name: "Maroc", languages: [{ code: "fr", name: "Français" }, { code: "ar", name: "Arabe" }] },
  { code: 2840, name: "États-Unis", languages: [{ code: "en", name: "Anglais" }, { code: "es", name: "Espagnol" }] },
  { code: 2826, name: "Royaume-Uni", languages: [{ code: "en", name: "Anglais" }] },
  { code: 2276, name: "Allemagne", languages: [{ code: "de", name: "Allemand" }] },
  { code: 2724, name: "Espagne", languages: [{ code: "es", name: "Espagnol" }] },
  { code: 2380, name: "Italie", languages: [{ code: "it", name: "Italien" }] },
  { code: 2528, name: "Pays-Bas", languages: [{ code: "nl", name: "Néerlandais" }] },
  { code: 2076, name: "Brésil", languages: [{ code: "pt", name: "Portugais" }] },
];

export function marketName(code: number) {
  return MARKETS.find((m) => m.code === code)?.name ?? String(code);
}

export function isValidMarket(location: number, language: string) {
  const m = MARKETS.find((x) => x.code === location);
  return !!m && m.languages.some((l) => l.code === language);
}
