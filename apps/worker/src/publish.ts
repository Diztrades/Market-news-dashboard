import type { NormalizedEvent } from "@market-news-bot/shared";

import { config } from "./config.js";
import { postJson } from "./http.js";

export async function publishEvent(event: NormalizedEvent) {
  await postJson<{ accepted: boolean }>(config.INGEST_API_URL, event);
}
