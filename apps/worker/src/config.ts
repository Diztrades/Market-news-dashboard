import "./load-env.js";

import { z } from "zod";

const envSchema = z.object({
  INGEST_API_URL: z.string().url().default("http://localhost:4000/ingest"),
  WORKER_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(60000),
  X_BEARER_TOKEN: z.string().optional(),
  X_TRACKED_USERNAMES: z.string().default("realDonaldTrump"),
  TRUTHSOCIAL_TRACKED_USERNAMES: z.string().default("realDonaldTrump"),
  NEWS_RSS_FEEDS: z
    .string()
    .default(
      "CNBC|https://www.cnbc.com/?format=rss;CNN Markets|http://rss.cnn.com/rss/money_markets.rss;Fox Politics|https://moxie.foxnews.com/google-publisher/politics.xml;Fox World|https://moxie.foxnews.com/google-publisher/world.xml;Fox Business Markets|https://moxie.foxbusiness.com/google-publisher/markets.xml;Nasdaq Stocks|https://www.nasdaq.com/feed/rssoutbound?category=Stocks;Nasdaq NVDA|https://www.nasdaq.com/feed/rssoutbound?symbol=NVDA;NVIDIA Press|https://nvidianews.nvidia.com/cats/press_release.xml;DOD News|https://www.war.gov/DesktopModules/ArticleCS/RSS.ashx?ContentType=1&Site=945&max=10;DOD Releases|https://www.war.gov/DesktopModules/ArticleCS/RSS.ashx?ContentType=9&Site=945&max=10;DOD Advisories|https://www.war.gov/DesktopModules/ArticleCS/RSS.ashx?ContentType=2&Site=945&max=10;Federal Reserve Press|https://www.federalreserve.gov/feeds/press_all.xml;Federal Reserve Data|https://www.federalreserve.gov/feeds/datadownload.xml;SEC Press Releases|https://www.sec.gov/news/pressreleases.rss;TreasuryDirect Auctions|https://treasurydirect.fiscal.treasury.gov/rss/RSS-CPI-Auction.xml;TreasuryDirect Results|https://treasurydirect.fiscal.treasury.gov/rss/RSS-CPI-Results.xml;NPR News|https://feeds.npr.org/1001/rss.xml;NPR World|https://feeds.npr.org/1004/rss.xml;Google News Trump Policy|https://news.google.com/rss/search?q=Trump+tariffs+OR+Trump+policy+OR+White+House+markets&hl=en-US&gl=US&ceid=US:en;Google News Hormuz|https://news.google.com/rss/search?q=Strait+of+Hormuz+OR+Hormuz+shipping+OR+Hormuz+oil&hl=en-US&gl=US&ceid=US:en"
    ),
  NEWS_RSS_REFRESH_INTERVAL_MS: z.coerce.number().int().positive().default(120000),
  FOREX_FACTORY_CALENDAR_URL: z
    .string()
    .url()
    .default("https://nfs.faireconomy.media/ff_calendar_thisweek.json"),
  FOREX_FACTORY_MIN_IMPACT: z
    .enum(["Low", "Medium", "High"])
    .default("High"),
  FOREX_FACTORY_WATCH_CURRENCIES: z
    .string()
    .default("USD,EUR,GBP,JPY,CAD,AUD,NZD,CHF,CNY"),
  FOREX_FACTORY_REFRESH_INTERVAL_MS: z
    .coerce
    .number()
    .int()
    .positive()
    .default(3600000)
});

export const config = envSchema.parse(process.env);

export function parseCsv(value: string) {
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}
