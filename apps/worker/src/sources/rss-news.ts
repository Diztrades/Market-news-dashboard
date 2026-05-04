import type { NormalizedEvent } from "@market-news-bot/shared";

import { config } from "../config.js";
import { getText } from "../http.js";
import type { SourceAdapter } from "../types.js";

interface FeedConfig {
  name: string;
  url: string;
}

interface RssItem {
  title: string;
  link?: string;
  description?: string;
  pubDate?: string;
}

export class RssNewsAdapter implements SourceAdapter {
  name = "rss-news";

  private readonly feeds = parseFeeds(config.NEWS_RSS_FEEDS);
  private readonly seenIds = new Set<string>();
  private nextRefreshAt = 0;

  async poll(): Promise<NormalizedEvent[]> {
    const now = Date.now();
    if (now < this.nextRefreshAt) {
      return [];
    }

    this.nextRefreshAt = now + config.NEWS_RSS_REFRESH_INTERVAL_MS;

    const events: NormalizedEvent[] = [];

    for (const feed of this.feeds) {
      try {
        const xml = await getText(feed.url, {
          headers: {
            accept: "application/rss+xml,application/xml,text/xml,*/*",
            "user-agent": "MarketNewsBot/0.1"
          }
        });

        for (const item of parseRssItems(xml).slice(0, 20)) {
          const id = `rss-${slug(feed.name)}-${stableId(item.link ?? item.title)}`;
          if (this.seenIds.has(id)) {
            continue;
          }

          this.seenIds.add(id);

          events.push({
            id,
            source: feed.name.toLowerCase(),
            sourceType: "newswire",
            occurredAt: parseRssDate(item.pubDate),
            receivedAt: new Date().toISOString(),
            title: item.title,
            body: item.description,
            url: item.link,
            symbols: inferSymbols(`${item.title} ${item.description ?? ""}`),
            countries: inferCountries(`${item.title} ${item.description ?? ""}`),
            importance: inferImportance(`${item.title} ${item.description ?? ""}`),
            eventType: "headline",
            tags: ["rss-news", feed.name],
            raw: item
          });
        }
      } catch (error) {
        console.error("rss_feed_failed", feed.name, error);
      }
    }

    return events;
  }
}

function parseFeeds(value: string): FeedConfig[] {
  return value
    .split(";")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [name, url] = entry.split("|");
      return {
        name: name?.trim() || "News",
        url: url?.trim() || ""
      };
    })
    .filter((feed) => feed.url);
}

function parseRssItems(xml: string): RssItem[] {
  const items = xml.match(/<item[\s\S]*?<\/item>/gi) ?? [];

  return items
    .map((itemXml) => ({
      title: decodeXml(getTag(itemXml, "title") ?? ""),
      link: decodeXml(getTag(itemXml, "link") ?? ""),
      description: stripTags(decodeXml(getTag(itemXml, "description") ?? "")),
      pubDate: decodeXml(getTag(itemXml, "pubDate") ?? "")
    }))
    .filter((item) => item.title);
}

function getTag(xml: string, tag: string) {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match?.[1]?.replace(/^<!\[CDATA\[/, "").replace(/\]\]>$/, "").trim();
}

function decodeXml(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function stripTags(value: string) {
  return value.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

function parseRssDate(value?: string) {
  if (!value) {
    return new Date().toISOString();
  }

  const parsedDate = new Date(value);
  if (Number.isNaN(parsedDate.getTime())) {
    return new Date().toISOString();
  }

  return parsedDate.toISOString();
}

function inferImportance(text: string): NormalizedEvent["importance"] {
  const lowerText = text.toLowerCase();

  if (
    lowerText.includes("trump") ||
    lowerText.includes("truth social") ||
    lowerText.includes("white house") ||
    lowerText.includes("executive order") ||
    lowerText.includes("trade policy") ||
    lowerText.includes("persian gulf") ||
    lowerText.includes("iran") ||
    lowerText.includes("israel") ||
    lowerText.includes("ukraine") ||
    lowerText.includes("russia") ||
    lowerText.includes("china") ||
    lowerText.includes("taiwan") ||
    lowerText.includes("gaza") ||
    lowerText.includes("hormuz") ||
    lowerText.includes("strait") ||
    lowerText.includes("shipping lane") ||
    lowerText.includes("shipping route") ||
    lowerText.includes("tanker") ||
    lowerText.includes("maritime") ||
    lowerText.includes("missile") ||
    lowerText.includes("drone strike") ||
    lowerText.includes("air strike") ||
    lowerText.includes("military") ||
    lowerText.includes("pentagon") ||
    lowerText.includes("nato") ||
    lowerText.includes("sanctions") ||
    lowerText.includes("nvidia") ||
    lowerText.includes("nvda") ||
    lowerText.includes("earnings") ||
    lowerText.includes("guidance") ||
    lowerText.includes("upgrade") ||
    lowerText.includes("downgrade") ||
    lowerText.includes("cpi") ||
    lowerText.includes("fed") ||
    lowerText.includes("tariff") ||
    lowerText.includes("tariffs") ||
    lowerText.includes("inflation") ||
    lowerText.includes("jobs report") ||
    lowerText.includes("bitcoin") ||
    lowerText.includes("btc") ||
    lowerText.includes("ethereum") ||
    lowerText.includes("eth") ||
    lowerText.includes("solana") ||
    lowerText.includes("xrp") ||
    lowerText.includes("bnb") ||
    lowerText.includes("dogecoin") ||
    lowerText.includes("cardano") ||
    lowerText.includes("avax") ||
    lowerText.includes("chainlink") ||
    lowerText.includes("crypto") ||
    lowerText.includes("cryptocurrency") ||
    lowerText.includes("stablecoin") ||
    lowerText.includes("binance") ||
    lowerText.includes("coinbase") ||
    lowerText.includes("token")
  ) {
    return "high";
  }

  return "medium";
}

function inferSymbols(text: string) {
  const lowerText = text.toLowerCase();
  const upperText = text.toUpperCase();
  const symbols = new Set<string>();
  const aliases: Array<[string, string[]]> = [
    ["NVDA", ["NVIDIA", "NVDA"]],
    ["AAPL", ["APPLE", "AAPL"]],
    ["MSFT", ["MICROSOFT", "MSFT"]],
    ["AMZN", ["AMAZON", "AMZN"]],
    ["META", ["META", "FACEBOOK"]],
    ["GOOGL", ["GOOGLE", "ALPHABET", "GOOGL", "GOOG"]],
    ["TSLA", ["TESLA", "TSLA"]],
    ["AMD", ["ADVANCED MICRO DEVICES", "AMD"]],
    ["NFLX", ["NETFLIX", "NFLX"]],
    ["BTC", ["BITCOIN", "BTC"]],
    ["ETH", ["ETHEREUM", "ETH"]],
    ["SOL", ["SOLANA", "SOL"]],
    ["XRP", ["XRP", "RIPPLE"]],
    ["BNB", ["BNB", "BINANCE COIN"]],
    ["DOGE", ["DOGE", "DOGECOIN"]],
    ["ADA", ["ADA", "CARDANO"]],
    ["TRX", ["TRX", "TRON"]],
    ["AVAX", ["AVAX", "AVALANCHE"]],
    ["LINK", ["LINK", "CHAINLINK"]],
    ["COIN", ["COINBASE", "COIN"]]
  ];

  if (lowerText.includes("nasdaq")) symbols.add("QQQ");
  if (lowerText.includes("s&p") || lowerText.includes("spx")) symbols.add("SPY");
  if (lowerText.includes("gold")) symbols.add("GLD");
  if (lowerText.includes("oil") || lowerText.includes("crude")) symbols.add("USO");
  if (lowerText.includes("vix") || lowerText.includes("volatility")) symbols.add("VIXY");
  if (lowerText.includes("crypto") || lowerText.includes("cryptocurrency")) {
    symbols.add("BTC");
    symbols.add("ETH");
  }
  if (lowerText.includes("stablecoin")) {
    symbols.add("BTC");
    symbols.add("ETH");
    symbols.add("COIN");
  }
  if (lowerText.includes("tariff") || lowerText.includes("tariffs")) {
    symbols.add("SPY");
    symbols.add("QQQ");
    symbols.add("VIXY");
  }
  if (
    lowerText.includes("trump") ||
    lowerText.includes("truth social") ||
    lowerText.includes("white house") ||
    lowerText.includes("executive order") ||
    lowerText.includes("trade policy") ||
    lowerText.includes("iran") ||
    lowerText.includes("israel") ||
    lowerText.includes("ukraine") ||
    lowerText.includes("russia") ||
    lowerText.includes("hormuz") ||
    lowerText.includes("strait") ||
    lowerText.includes("shipping lane") ||
    lowerText.includes("shipping route") ||
    lowerText.includes("tanker") ||
    lowerText.includes("maritime") ||
    lowerText.includes("persian gulf") ||
    lowerText.includes("missile") ||
    lowerText.includes("drone strike") ||
    lowerText.includes("air strike") ||
    lowerText.includes("sanctions")
  ) {
    symbols.add("GLD");
    symbols.add("USO");
    symbols.add("VIXY");
    symbols.add("SPY");
  }

  for (const [symbol, names] of aliases) {
    if (names.some((name) => upperText.includes(name))) {
      symbols.add(symbol);
    }
  }

  return Array.from(symbols);
}

function inferCountries(text: string) {
  const lowerText = text.toLowerCase();
  const countries = new Set<string>();

  if (lowerText.includes("u.s.") || lowerText.includes("us ") || lowerText.includes("fed")) {
    countries.add("US");
  }
  if (lowerText.includes("white house") || lowerText.includes("trump")) countries.add("US");
  if (lowerText.includes("ukraine")) countries.add("UA");
  if (lowerText.includes("russia")) countries.add("RU");
  if (lowerText.includes("israel")) countries.add("IL");
  if (lowerText.includes("iran")) countries.add("IR");
  if (lowerText.includes("hormuz") || lowerText.includes("strait")) countries.add("IR");
  if (lowerText.includes("china")) countries.add("CN");
  if (lowerText.includes("taiwan")) countries.add("TW");
  if (lowerText.includes("gaza")) countries.add("PS");
  if (lowerText.includes("nato")) countries.add("EU");

  return Array.from(countries);
}

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function stableId(value: string) {
  return Buffer.from(value).toString("base64url").slice(0, 40);
}
