export type PlanId = "free" | "pro" | "agency";

export const PLANS: Record<PlanId, { name: string; price: number; credits: number; projects: number; trackedKeywords: number; features: string[] }> = {
  free: {
    name: "Starter",
    price: 0,
    credits: 150,
    projects: 1,
    trackedKeywords: 25,
    features: ["Recherche de mots-clés", "Analyse de domaine", "Analyse SERP", "1 projet de suivi"],
  },
  pro: {
    name: "Pro",
    price: 79,
    credits: 3000,
    projects: 10,
    trackedKeywords: 500,
    features: ["Tout Starter", "Rapports de marché", "Keyword gap & concurrents", "Backlinks & tendances", "10 projets"],
  },
  agency: {
    name: "Agency",
    price: 249,
    credits: 15000,
    projects: 100,
    trackedKeywords: 5000,
    features: ["Tout Pro", "100 projets", "5 000 mots-clés suivis", "Export CSV illimité", "Support prioritaire"],
  },
};

// Coût en crédits internes de chaque fonctionnalité (un hit de cache est gratuit).
export const FEATURE_COST = {
  keywords: 5,
  domain: 5,
  competitors: 5,
  gap: 5,
  serp: 2,
  backlinks: 5,
  trends: 3,
  market: 15,
  rank_check: 1, // par mot-clé
} as const;

export type Feature = keyof typeof FEATURE_COST;

export function getPlan(id: string) {
  return PLANS[(id as PlanId) in PLANS ? (id as PlanId) : "free"];
}
