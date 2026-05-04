export type SourceType =
  | "newswire"
  | "social"
  | "macro"
  | "government"
  | "scrape";

export type EventImportance = "low" | "medium" | "high" | "critical";

export type MarketEventType =
  | "headline"
  | "macro_release"
  | "speech"
  | "policy"
  | "social_post"
  | "calendar_update";

export interface NormalizedEvent {
  id: string;
  source: string;
  sourceType: SourceType;
  occurredAt: string;
  receivedAt: string;
  title: string;
  body?: string;
  url?: string;
  symbols: string[];
  countries: string[];
  importance: EventImportance;
  eventType: MarketEventType;
  authors?: string[];
  tags?: string[];
  raw: unknown;
}

export interface SentimentAssessment {
  eventId: string;
  sentiment: "bullish" | "bearish" | "neutral" | "mixed" | "unclear";
  themes: string[];
  impactedAssets: string[];
  rationale: string;
  confidence: number;
}

export interface AlertRule {
  id: string;
  name: string;
  enabled: boolean;
  watchAuthors?: string[];
  watchSymbols?: string[];
  watchCountries?: string[];
  minImportance?: EventImportance;
  eventTypes?: MarketEventType[];
}

export interface AlertDecision {
  ruleId: string;
  matched: boolean;
  reasons: string[];
}

export interface MarketQuote {
  symbol: string;
  label: string;
  price: number;
  change: number;
  changePercent: number;
  history?: number[];
  sourceSymbol?: string;
  note?: string;
  marketState?: string;
  updatedAt: string;
}

export interface SourceStatus {
  source: string;
  ok: boolean;
  updatedAt: string;
  eventCount: number;
  message?: string;
}

export const importanceRank: Record<EventImportance, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4
};
