import type { NormalizedEvent } from "@market-news-bot/shared";

export interface SourceAdapter {
  name: string;
  poll(): Promise<NormalizedEvent[]>;
}

export interface PollContext {
  now: Date;
}
