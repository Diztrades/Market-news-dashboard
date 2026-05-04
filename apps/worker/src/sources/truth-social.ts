import type { NormalizedEvent } from "@market-news-bot/shared";

import { config, parseCsv } from "../config.js";
import { getJson } from "../http.js";
import type { SourceAdapter } from "../types.js";

interface TruthSocialAccount {
  id: string;
  username: string;
  display_name?: string;
  url?: string;
}

interface TruthSocialStatus {
  id: string;
  created_at: string;
  url?: string;
  content?: string;
  spoiler_text?: string;
  uri?: string;
  reblog?: unknown;
}

export class TruthSocialAdapter implements SourceAdapter {
  name = "truth-social";

  private readonly usernames = parseCsv(config.TRUTHSOCIAL_TRACKED_USERNAMES);
  private readonly accountIdToUsername = new Map<string, string>();
  private readonly sinceIdByAccountId = new Map<string, string>();
  private readonly seededAccounts = new Set<string>();
  private hydrated = false;

  async poll(): Promise<NormalizedEvent[]> {
    if (this.usernames.length === 0) {
      return [];
    }

    await this.hydrateAccounts();

    const events: NormalizedEvent[] = [];

    for (const [accountId, username] of this.accountIdToUsername.entries()) {
      const url = new URL(`https://truthsocial.com/api/v1/accounts/${accountId}/statuses`);
      url.searchParams.set("exclude_reblogs", "true");
      url.searchParams.set("exclude_replies", "true");
      url.searchParams.set("limit", this.seededAccounts.has(accountId) ? "10" : "5");

      const sinceId = this.sinceIdByAccountId.get(accountId);
      if (sinceId) {
        url.searchParams.set("since_id", sinceId);
      }

      const payload = await getJson<TruthSocialStatus[]>(url, {
        headers: truthSocialHeaders()
      });

      const posts = (payload ?? []).filter((post) => !post.reblog);
      const orderedPosts = [...posts].reverse();

      for (const post of orderedPosts) {
        const body = extractTruthBody(post);
        events.push({
          id: `truth-${post.id}`,
          source: "truth-social",
          sourceType: "social",
          occurredAt: post.created_at,
          receivedAt: new Date().toISOString(),
          title: `New Truth from @${username}`,
          body,
          url: post.url ?? `https://truthsocial.com/@${username}/${post.id}`,
          symbols: inferSymbols(body),
          countries: ["US"],
          importance: username.toLowerCase() === "realdonaldtrump" ? "critical" : "high",
          eventType: "social_post",
          authors: [username],
          tags: ["truth-social-watchlist", "unofficial-source"],
          raw: post
        });
      }

      const newestPost = posts[0];
      if (newestPost) {
        this.sinceIdByAccountId.set(accountId, newestPost.id);
      }

      this.seededAccounts.add(accountId);
    }

    return events;
  }

  private async hydrateAccounts() {
    if (this.hydrated || this.usernames.length === 0) {
      return;
    }

    for (const username of this.usernames) {
      const lookupUrl = new URL("https://truthsocial.com/api/v1/accounts/lookup");
      lookupUrl.searchParams.set("acct", username);

      const account = await getJson<TruthSocialAccount>(lookupUrl, {
        headers: truthSocialHeaders()
      });

      if (account?.id) {
        this.accountIdToUsername.set(account.id, account.username || username);
      }
    }

    this.hydrated = true;
  }
}

function truthSocialHeaders() {
  return {
    accept: "application/json",
    "user-agent": "market-news-bot/0.1"
  };
}

function extractTruthBody(post: TruthSocialStatus) {
  const raw = post.spoiler_text?.trim() || post.content?.trim() || "";
  const withoutTags = raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

  return withoutTags.replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/\s+/g, " ").trim();
}

function inferSymbols(text: string) {
  const matches = text.match(/\$[A-Z]{1,5}\b/g) ?? [];
  return matches.map((value) => value.slice(1));
}
