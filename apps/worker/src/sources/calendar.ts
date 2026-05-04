import type { NormalizedEvent } from "@market-news-bot/shared";

import { config, parseCsv } from "../config.js";
import { getJson } from "../http.js";
import type { SourceAdapter } from "../types.js";

type ForexFactoryCalendarItem = Record<string, unknown>;

interface ParsedForexFactoryItem {
  id: string;
  title: string;
  date: string;
  currency: string;
  impact: "Low" | "Medium" | "High";
  actual?: string;
  forecast?: string;
  previous?: string;
  url?: string;
}

export class MacroCalendarAdapter implements SourceAdapter {
  name = "macro-calendar";

  private readonly seenEventIds = new Set<string>();
  private cachedPayload: ForexFactoryCalendarItem[] = [];
  private nextRefreshAt = 0;

  async poll(): Promise<NormalizedEvent[]> {
    const currencies = new Set(parseCsv(config.FOREX_FACTORY_WATCH_CURRENCIES));
    const now = Date.now();
    const payload = await this.getCalendarPayload(now);
    const events: NormalizedEvent[] = [];

    for (const item of payload) {
      const parsed = parseForexFactoryItem(item);
      if (!parsed) {
        continue;
      }

      const eventTime = new Date(parsed.date).getTime();
      const inWindow =
        eventTime >= now - 2 * 24 * 60 * 60 * 1000 &&
        eventTime <= now + 7 * 24 * 60 * 60 * 1000;
      const impactAllowed =
        impactRank(parsed.impact) >= impactRank(config.FOREX_FACTORY_MIN_IMPACT);
      const currencyAllowed =
        currencies.size === 0 ||
        parsed.currency === "All" ||
        currencies.has(parsed.currency);

      if (
        !inWindow ||
        !impactAllowed ||
        !currencyAllowed ||
        this.seenEventIds.has(parsed.id)
      ) {
        continue;
      }

      this.seenEventIds.add(parsed.id);

      events.push({
          id: `ff-${parsed.id}`,
          source: "forex-factory",
          sourceType: "macro",
          occurredAt: new Date(parsed.date).toISOString(),
          receivedAt: new Date().toISOString(),
          title: parsed.title,
          body: [
            parsed.currency,
            parsed.forecast ? `Forecast: ${parsed.forecast}` : null,
            parsed.previous ? `Previous: ${parsed.previous}` : null,
            parsed.actual ? `Actual: ${parsed.actual}` : null
          ]
            .filter(Boolean)
            .join(" | "),
          url: parsed.url,
          symbols: inferMacroSymbols(parsed.title),
          countries: inferCountries(parsed.currency, parsed.title),
          importance: mapImportance(parsed.impact),
          eventType: "calendar_update",
          tags: ["macro-countdown", "economic-calendar", parsed.impact.toLowerCase()],
          raw: item
      });
    }

    return events;
  }

  private async getCalendarPayload(now: number) {
    if (this.cachedPayload.length > 0 && now < this.nextRefreshAt) {
      return this.cachedPayload;
    }

    try {
      const payload = await getJson<ForexFactoryCalendarItem[]>(
        config.FOREX_FACTORY_CALENDAR_URL
      );
      this.cachedPayload = payload;
      this.nextRefreshAt = now + config.FOREX_FACTORY_REFRESH_INTERVAL_MS;
      return payload;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      if (message.includes("HTTP 429")) {
        this.nextRefreshAt = now + 5 * 60 * 1000;
      }

      if (this.cachedPayload.length > 0) {
        return this.cachedPayload;
      }

      throw error;
    }
  }
}

function mapImportance(value: string): NormalizedEvent["importance"] {
  if (value === "High") {
    return "critical";
  }

  if (value === "Medium") {
    return "high";
  }

  return "medium";
}

function impactRank(value: string) {
  if (value === "High") return 3;
  if (value === "Medium") return 2;
  return 1;
}

function inferMacroSymbols(title: string) {
  const eventText = title.toLowerCase();

  if (eventText.includes("cpi") || eventText.includes("pce") || eventText.includes("payroll")) {
    return ["DXY", "ES", "NQ", "ZN"];
  }

  if (eventText.includes("rate")) {
    return ["DXY", "ZN", "ZT"];
  }

  return [];
}

export function getCalendarImpactLabel(
  event: Pick<NormalizedEvent, "importance" | "tags">
) {
  if (event.tags?.includes("high") || event.importance === "critical") {
    return "Red";
  }

  if (event.tags?.includes("medium") || event.importance === "high") {
    return "Orange";
  }

  return "Yellow";
}

function inferCountries(currency: string, title: string) {
  if (currency === "USD") return ["US"];
  if (currency === "EUR") return ["EU"];
  if (currency === "GBP") return ["GB"];
  if (currency === "JPY") return ["JP"];
  if (currency === "CAD") return ["CA"];
  if (currency === "AUD") return ["AU"];
  if (currency === "NZD") return ["NZ"];
  if (currency === "CHF") return ["CH"];
  if (currency === "CNY") return ["CN"];
  if (title.toLowerCase().includes("opec")) return ["SA"];
  return [];
}

function parseForexFactoryItem(
  item: ForexFactoryCalendarItem
): ParsedForexFactoryItem | null {
  const title = getString(item, ["title", "event", "name"]);
  const date = getString(item, ["date", "datetime", "timestamp"]);
  const currency = getString(item, ["country", "currency", "ccy"]) ?? "All";
  const impactRaw = getString(item, ["impact", "priority", "importance"]) ?? "Low";
  const id = getString(item, ["id", "calendarId", "timestamp", "date"]) ?? title;

  if (!title || !date) {
    return null;
  }

  return {
    id: id ?? title,
    title,
    date,
    currency,
    impact: normalizeImpact(impactRaw),
    actual: getString(item, ["actual"]),
    forecast: getString(item, ["forecast"]),
    previous: getString(item, ["previous"]),
    url: getString(item, ["url", "link"])
  };
}

function normalizeImpact(value: string): ParsedForexFactoryItem["impact"] {
  const normalized = value.toLowerCase();
  if (normalized.includes("high") || normalized === "3") return "High";
  if (normalized.includes("med") || normalized === "2") return "Medium";
  return "Low";
}

function getString(item: ForexFactoryCalendarItem, keys: string[]) {
  for (const key of keys) {
    const value = item[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }

    if (typeof value === "number") {
      return String(value);
    }
  }

  return undefined;
}
