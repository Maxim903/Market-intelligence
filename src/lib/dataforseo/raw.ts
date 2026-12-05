// Formes (partielles) des réponses brutes DataForSEO v3 utilisées par l'application.

export type RawKeywordInfo = {
  search_volume: number | null;
  cpc: number | null;
  competition: number | null;
  competition_level: string | null;
  monthly_searches: { year: number; month: number; search_volume: number }[] | null;
};

export type RawLabsKeyword = {
  keyword: string;
  keyword_info: RawKeywordInfo | null;
  keyword_properties?: { keyword_difficulty: number | null } | null;
  search_intent_info?: { main_intent: string | null } | null;
};

export type RawOrganicMetrics = {
  pos_1?: number; pos_2_3?: number; pos_4_10?: number; pos_11_20?: number; pos_21_30?: number;
  pos_31_40?: number; pos_41_50?: number; pos_51_60?: number; pos_61_70?: number; pos_71_80?: number;
  pos_81_90?: number; pos_91_100?: number;
  etv?: number; count?: number; estimated_paid_traffic_cost?: number;
  is_new?: number; is_up?: number; is_down?: number; is_lost?: number;
};

export type RawKeywordList = { total_count?: number; items_count?: number; items?: RawLabsKeyword[] | null };

export type RawDomainRankOverview = {
  target?: string;
  items?: { metrics: { organic?: RawOrganicMetrics; paid?: RawOrganicMetrics } }[] | null;
};

export type RawSerpItemRef = { type?: string; rank_group: number; rank_absolute?: number; url: string; title?: string; etv?: number };

export type RawRankedKeywords = {
  total_count?: number;
  items?: { keyword_data: RawLabsKeyword; ranked_serp_element: { serp_item: RawSerpItemRef } }[] | null;
};

export type RawCompetitorsDomain = {
  items?: {
    domain: string;
    avg_position: number;
    intersections: number;
    full_domain_metrics?: { organic?: RawOrganicMetrics };
    metrics?: { organic?: RawOrganicMetrics };
  }[] | null;
};

export type RawDomainIntersection = {
  total_count?: number;
  items?: {
    keyword_data: RawLabsKeyword;
    first_domain_serp_element: RawSerpItemRef | null;
    second_domain_serp_element: RawSerpItemRef | null;
  }[] | null;
};

export type RawSerpCompetitors = {
  items?: {
    domain: string;
    avg_position: number;
    median_position: number;
    rating: number;
    etv: number;
    keywords_count: number;
    visibility: number;
  }[] | null;
};

export type RawSerpItem = {
  type: string;
  rank_group: number;
  rank_absolute: number;
  domain?: string;
  title?: string;
  url?: string;
  description?: string;
};

export type RawSerp = {
  keyword?: string;
  se_results_count?: number;
  item_types?: string[];
  items?: RawSerpItem[] | null;
};

export type RawBacklinksSummary = {
  target?: string;
  rank?: number;
  backlinks?: number;
  referring_domains?: number;
  referring_main_domains?: number;
  referring_ips?: number;
  broken_backlinks?: number;
  backlinks_spam_score?: number;
  referring_domains_nofollow?: number;
  referring_links_types?: Record<string, number>;
  referring_links_tld?: Record<string, number>;
  first_seen?: string;
};

export type RawReferringDomains = {
  items?: { domain: string; rank: number; backlinks: number; first_seen?: string; backlinks_spam_score?: number }[] | null;
};

export type RawTrends = {
  keywords?: string[];
  items?: {
    type: string;
    keywords: string[];
    data: { date_from: string; date_to: string; timestamp: number; missing_data?: boolean; values: (number | null)[] }[];
    averages?: (number | null)[];
  }[] | null;
};
