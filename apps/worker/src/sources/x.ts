import type { NormalizedEvent } from "@market-news-bot/shared";

import { config, parseCsv } from "../config.js";
import { getJson } from "../http.js";
import type { SourceAdapter } from "../types.js";

interface XUserLookupResponse {
  data?: Array<{
    id: string;
    username: string;
    name: string;
  }>;
}

interface XTimelineResponse {
  data?: Array<{
    id: string;
    text: string;
    author_id: string;
    created_at: string;
  }>;
}

export class XSourceAdapter implements SourceAdapter {
  name = "x";

  private readonly usernames = parseCsv(config.X_TRACKED_USERNAMES);
  private readonly userIdToUsername = new Map<string, string>();
  private readonly sinceIdByUserId = new Map<string, string>();
  private readonly seededUsers = new Set<string>();
  private hydrated = false;

  async poll(): Promise<NormalizedEvent[]> {
    if (!config.X_BEARER_TOKEN) {
      return [];
    }

    await this.hydrateUsers();

    const events: NormalizedEvent[] = [];

    for (const [userId, username] of this.userIdToUsername.entries()) {
      const url = new URL(`https://api.x.com/2/users/${userId}/tweets`);
      url.searchParams.set("exclude", "retweets,replies");
      url.searchParams.set(
        "max_results",
        this.seededUsers.has(userId) ? "10" : "5"
      );
      url.searchParams.set("tweet.fields", "author_id,created_at");

      const sinceId = this.sinceIdByUserId.get(userId);
      if (sinceId) {
        url.searchParams.set("since_id", sinceId);
      }

      const payload = await getJson<XTimelineResponse>(url, {
        headers: {
          Authorization: `Bearer ${config.X_BEARER_TOKEN}`
        }
      });

      const posts = payload.data ?? [];
      const orderedPosts = [...posts].reverse();

      for (const post of orderedPosts) {
        events.push({
          id: `x-${post.id}`,
          source: "x",
          sourceType: "social",
          occurredAt: post.created_at,
          receivedAt: new Date().toISOString(),
          title: `New post from @${username}`,
          body: post.text,
          url: `https://x.com/${username}/status/${post.id}`,
          symbols: inferSymbols(post.text),
          countries: ["US"],
          importance: username.toLowerCase() === "realdonaldtrump" ? "critical" : "high",
          eventType: "social_post",
          authors: [username],
          tags: ["x-watchlist"],
          raw: post
        });
      }

      const newestPost = posts[0];
      if (newestPost) {
        this.sinceIdByUserId.set(userId, newestPost.id);
      }

       this.seededUsers.add(userId);
    }

    return events;
  }

  private async hydrateUsers() {
    if (this.hydrated || this.usernames.length === 0) {
      return;
    }

    const url = new URL("https://api.x.com/2/users/by");
    url.searchParams.set("usernames", this.usernames.join(","));

    const payload = await getJson<XUserLookupResponse>(url, {
      headers: {
        Authorization: `Bearer ${config.X_BEARER_TOKEN}`
      }
    });

    for (const user of payload.data ?? []) {
      this.userIdToUsername.set(user.id, user.username);
    }

    this.hydrated = true;
  }
}

function inferSymbols(text: string) {
  const matches = text.match(/\$[A-Z]{1,5}\b/g) ?? [];
  return matches.map((value) => value.slice(1));
}
