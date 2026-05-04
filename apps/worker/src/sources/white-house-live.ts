import type { NormalizedEvent } from "@market-news-bot/shared";

import { getText } from "../http.js";
import type { SourceAdapter } from "../types.js";

interface ParsedSchedule {
  dateLabel?: string;
  timeLabel?: string;
  title?: string;
  location?: string;
}

interface YoutubeEntry {
  id: string;
  title: string;
  link?: string;
  published?: string;
}

const WHITE_HOUSE_YOUTUBE_RSS =
  "https://www.youtube.com/feeds/videos.xml?channel_id=UCYxRlFDqcWM4y7FfpiAN3KQ";

export class WhiteHouseLiveAdapter implements SourceAdapter {
  name = "white-house-live";

  private readonly seenIds = new Set<string>();

  async poll(): Promise<NormalizedEvent[]> {
    const events: NormalizedEvent[] = [];

    await Promise.all([
      this.collectLivePageEvents(events),
      this.collectYoutubeEvents(events)
    ]);

    return events;
  }

  private async collectLivePageEvents(events: NormalizedEvent[]) {
    try {
      const html = await getText("https://www.whitehouse.gov/live/", {
        headers: {
          "user-agent": "MarketNewsBot/0.1",
          accept: "text/html,application/xhtml+xml"
        }
      });

      const schedule = parseUpcomingSchedule(html);
      const liveTitle = parseLiveNowTitle(html);

      if (schedule.title) {
        const occurredAt = parseWhiteHouseDate(schedule.dateLabel, schedule.timeLabel);
        const id = `white-house-live-${slug(`${schedule.title}-${occurredAt}`)}`;

        if (!this.seenIds.has(id)) {
          this.seenIds.add(id);
          events.push({
            id,
            source: "white-house-live",
            sourceType: "government",
            occurredAt,
            receivedAt: new Date().toISOString(),
            title: schedule.title,
            body: schedule.location
              ? `${schedule.location} | Official White House livestream schedule`
              : "Official White House livestream schedule",
            url: "https://www.whitehouse.gov/live/",
            symbols: inferSymbols(`${schedule.title} ${schedule.location ?? ""}`),
            countries: ["US"],
            importance: schedule.title.toLowerCase().includes("trump") ? "critical" : "high",
            eventType: "speech",
            authors: ["White House"],
            tags: ["official-source", "white-house-live", "scheduled-remarks"],
            raw: {
              title: schedule.title,
              dateLabel: schedule.dateLabel,
              timeLabel: schedule.timeLabel,
              location: schedule.location
            }
          });
        }
      }

      if (liveTitle) {
        const id = `white-house-live-now-${slug(liveTitle)}`;
        if (!this.seenIds.has(id)) {
          this.seenIds.add(id);
          events.push({
            id,
            source: "white-house-live",
            sourceType: "government",
            occurredAt: new Date().toISOString(),
            receivedAt: new Date().toISOString(),
            title: liveTitle,
            body: "Official White House livestream is active now.",
            url: "https://www.whitehouse.gov/live/",
            symbols: inferSymbols(liveTitle),
            countries: ["US"],
            importance: liveTitle.toLowerCase().includes("trump") ? "critical" : "high",
            eventType: "speech",
            authors: ["White House"],
            tags: ["official-source", "white-house-live", "live-now"],
            raw: {
              title: liveTitle
            }
          });
        }
      }
    } catch (error) {
      console.error("white_house_live_page_failed", error);
    }
  }

  private async collectYoutubeEvents(events: NormalizedEvent[]) {
    try {
      const xml = await getText(WHITE_HOUSE_YOUTUBE_RSS, {
        headers: {
          accept: "application/atom+xml,application/xml,text/xml,*/*",
          "user-agent": "MarketNewsBot/0.1"
        }
      });

      const recentEntries = parseYoutubeEntries(xml)
        .filter((entry) => isTrumpSpeakingTitle(entry.title))
        .filter((entry) => isRecentVideo(entry.published))
        .slice(0, 4);

      for (const entry of recentEntries) {
        const occurredAt = parseFeedDate(entry.published);
        const id = `white-house-youtube-${slug(entry.id || `${entry.title}-${occurredAt}`)}`;

        if (this.seenIds.has(id)) {
          continue;
        }

        this.seenIds.add(id);
        events.push({
          id,
          source: "white-house-live",
          sourceType: "government",
          occurredAt,
          receivedAt: new Date().toISOString(),
          title: entry.title,
          body: "Official White House video or clip. Useful fallback when the live page is between streams.",
          url: entry.link ?? "https://www.whitehouse.gov/live/",
          symbols: inferSymbols(entry.title),
          countries: ["US"],
          importance: "critical",
          eventType: "speech",
          authors: ["White House"],
          tags: ["official-source", "white-house-youtube", "recent-remarks"],
          raw: entry
        });
      }
    } catch (error) {
      console.error("white_house_youtube_failed", error);
    }
  }
}

function parseUpcomingSchedule(html: string): ParsedSchedule {
  const liveSection = html.split(/#\s+Live News/i)[1] ?? html;
  const dateLabel = matchHeadingValue(liveSection, /([A-Z][a-z]+,\s+[A-Z][a-z]+\s+\d{1,2},\s+\d{4})/);
  const timeLabel = matchHeadingValue(liveSection, /\*\s+(\d{1,2}:\d{2}\s+[ap]m)/i);
  const title = matchHeadingValue(liveSection, /##\s+([^\n]+)/);
  const location = matchHeadingValue(liveSection, /\n([A-Z][A-Za-z.\s]+)\n\s*####\s+Explore More Videos/);

  return { dateLabel, timeLabel, title, location };
}

function parseLiveNowTitle(html: string) {
  const liveNowMatch = html.match(/Live Now[\s\S]{0,800}?##\s+([^\n]+)/i);
  return liveNowMatch?.[1]?.trim();
}

function parseYoutubeEntries(xml: string): YoutubeEntry[] {
  const entries = xml.match(/<entry[\s\S]*?<\/entry>/gi) ?? [];

  return entries
    .map((entryXml) => ({
      id: decodeXml(getTag(entryXml, "yt:videoId") ?? getTag(entryXml, "id") ?? ""),
      title: decodeXml(getTag(entryXml, "title") ?? ""),
      link: getLinkHref(entryXml),
      published: decodeXml(getTag(entryXml, "published") ?? "")
    }))
    .filter((entry) => entry.title);
}

function getTag(xml: string, tag: string) {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match?.[1]?.replace(/^<!\[CDATA\[/, "").replace(/\]\]>$/, "").trim();
}

function getLinkHref(xml: string) {
  const match = xml.match(/<link[^>]+href="([^"]+)"/i);
  return match?.[1]?.trim();
}

function decodeXml(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function parseFeedDate(value?: string) {
  if (!value) {
    return new Date().toISOString();
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString();
  }

  return parsed.toISOString();
}

function isRecentVideo(value?: string) {
  if (!value) return false;
  const publishedAt = new Date(value).getTime();
  if (Number.isNaN(publishedAt)) return false;
  return Date.now() - publishedAt <= 72 * 60 * 60 * 1000;
}

function isTrumpSpeakingTitle(title: string) {
  const lowerTitle = title.toLowerCase();
  return (
    lowerTitle.includes("president trump") ||
    lowerTitle.includes("trump gaggles") ||
    lowerTitle.includes("trump speaks") ||
    lowerTitle.includes("trump delivers remarks") ||
    lowerTitle.includes("trump remarks") ||
    lowerTitle.includes("trump addresses")
  );
}

function matchHeadingValue(input: string, pattern: RegExp) {
  return input.match(pattern)?.[1]?.trim();
}

function parseWhiteHouseDate(dateLabel?: string, timeLabel?: string) {
  if (!dateLabel || !timeLabel) {
    return new Date().toISOString();
  }

  const parsed = new Date(`${dateLabel} ${timeLabel} America/New_York`);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString();
  }

  return parsed.toISOString();
}

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function inferSymbols(text: string) {
  const lowerText = text.toLowerCase();
  const symbols = new Set<string>();

  if (lowerText.includes("hormuz") || lowerText.includes("strait") || lowerText.includes("oil")) {
    symbols.add("USO");
    symbols.add("GLD");
    symbols.add("VIXY");
  }
  if (lowerText.includes("tariff") || lowerText.includes("trade")) {
    symbols.add("SPY");
    symbols.add("QQQ");
    symbols.add("VIXY");
  }

  return Array.from(symbols);
}
