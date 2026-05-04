import type { NormalizedEvent } from "@market-news-bot/shared";

import type { SourceAdapter } from "../types.js";

export class NewswireAdapter implements SourceAdapter {
  name = "newswire";

  async poll(): Promise<NormalizedEvent[]> {
    return [
      {
        id: "wire-demo-1",
        source: "benzinga",
        sourceType: "newswire",
        occurredAt: new Date().toISOString(),
        receivedAt: new Date().toISOString(),
        title: "Newswire headline placeholder",
        body: "Swap in a premium headline feed for production latency.",
        symbols: ["SPY"],
        countries: ["US"],
        importance: "high",
        eventType: "headline",
        tags: ["premium-feed"],
        raw: { stub: true }
      }
    ];
  }
}
