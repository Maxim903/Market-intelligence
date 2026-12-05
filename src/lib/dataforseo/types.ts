export type Ctx = { location: number; language: string };

export type Intent = "informational" | "navigational" | "commercial" | "transactional" | null;

export type KeywordRow = {
  keyword: string;
  volume: number;
  cpc: number | null;
  competition: number | null;
  difficulty: number | null;
  intent: Intent;
  trend: number[]; // 12 derniers mois, ordre chronologique
};

export type DomainOverview = {
  target: string;
  organicKeywords: number;
  organicTraffic: number;
  trafficValue: number;
  paidKeywords: number;
  paidTraffic: number;
  positions: { label: string; count: number }[];
  movement: { new: number; up: number; down: number; lost: number };
};

export type RankedKeyword = {
  keyword: string;
  position: number;
  url: string;
  volume: number;
  difficulty: number | null;
  cpc: number | null;
  traffic: number;
  intent: Intent;
};

export type Competitor = {
  domain: string;
  intersections: number;
  avgPosition: number;
  organicTraffic: number;
  organicKeywords: number;
};

export type GapKeyword = KeywordRow & {
  competitorPosition: number | null;
  competitorUrl: string | null;
  yourPosition: number | null;
};

export type SerpEntry = {
  position: number;
  rankGroup: number | null;
  type: string;
  domain: string | null;
  title: string | null;
  url: string | null;
  description: string | null;
};

export type SerpAnalysis = {
  keyword: string;
  resultsCount: number;
  features: string[];
  items: SerpEntry[];
};

export type BacklinkProfile = {
  target: string;
  rank: number;
  backlinks: number;
  referringDomains: number;
  referringIps: number;
  brokenBacklinks: number;
  spamScore: number;
  nofollowDomains: number;
  linkTypes: { type: string; count: number }[];
  tlds: { tld: string; count: number }[];
  topReferrers: { domain: string; rank: number; backlinks: number; firstSeen: string | null }[];
};

export type TrendData = {
  keywords: string[];
  points: { date: string; values: (number | null)[] }[];
  averages: (number | null)[];
};

export type ShareOfVoice = {
  domain: string;
  visibility: number;
  share: number; // part de visibilité 0..1
  traffic: number;
  keywords: number;
  avgPosition: number;
};

export type MarketReport = {
  seed: string;
  totals: { keywords: number; volume: number; avgCpc: number | null; avgDifficulty: number | null; marketValue: number };
  intents: { intent: string; volume: number; keywords: number }[];
  difficulty: { band: string; keywords: number }[];
  topKeywords: KeywordRow[];
  opportunities: KeywordRow[];
  shareOfVoice: ShareOfVoice[];
  seasonality: { month: string; volume: number }[];
};

export type Meta = { cost: number; cached: boolean; mock: boolean };

/** Lot de lignes propres destiné à une table de l'entrepôt. */
export type WarehouseBatch = { table: string; rows: Record<string, unknown>[] };
