import type { AlertRule } from "@market-news-bot/shared";

import { config } from "./config.js";
import { assessEventSentiment } from "./pipelines/sentiment.js";
import { publishEvent } from "./publish.js";
import { evaluateRule } from "./rules/evaluate.js";
import { MacroCalendarAdapter } from "./sources/calendar.js";
import { RssNewsAdapter } from "./sources/rss-news.js";
import { TruthSocialAdapter } from "./sources/truth-social.js";
import { WhiteHouseLiveAdapter } from "./sources/white-house-live.js";
import { XSourceAdapter } from "./sources/x.js";
import { publishSourceStatus } from "./status.js";

const adapters = [
  new XSourceAdapter(),
  new TruthSocialAdapter(),
  new WhiteHouseLiveAdapter(),
  new MacroCalendarAdapter(),
  new RssNewsAdapter()
];

const rules: AlertRule[] = [
  {
    id: "watch-trump",
    name: "Watch Trump and other high-impact political accounts",
    enabled: true,
    watchAuthors: ["realDonaldTrump", "example_account"],
    minImportance: "high",
    eventTypes: ["social_post"]
  },
  {
    id: "critical-macro",
    name: "Critical macro countdown and release alerts",
    enabled: true,
    minImportance: "critical",
    eventTypes: ["calendar_update", "macro_release"]
  }
];

async function runOnce() {
  for (const adapter of adapters) {
    try {
      const events = await adapter.poll();

      await publishSourceStatus({
        source: adapter.name,
        ok: true,
        updatedAt: new Date().toISOString(),
        eventCount: events.length,
        message: events.length > 0 ? "events_received" : "no_new_events"
      });

      for (const event of events) {
        const sentiment = await assessEventSentiment(event);
        const decisions = rules.map((rule) => evaluateRule(rule, event));

        await publishEvent(event);

        console.log(
          JSON.stringify(
            {
              adapter: adapter.name,
              event,
              sentiment,
              matchedRules: decisions.filter((decision) => decision.matched)
            },
            null,
            2
          )
        );
      }
    } catch (error) {
      console.error("adapter_poll_failed", adapter.name, error);
      await publishSourceStatus({
        source: adapter.name,
        ok: false,
        updatedAt: new Date().toISOString(),
        eventCount: 0,
        message: error instanceof Error ? error.message : String(error)
      });
    }
  }
}

async function main() {
  await runOnce();

  setInterval(() => {
    void runOnce().catch((error: unknown) => {
      console.error("worker_cycle_failed", error);
    });
  }, config.WORKER_POLL_INTERVAL_MS);
}

void main();
