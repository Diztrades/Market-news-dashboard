import type { SourceStatus } from "@market-news-bot/shared";

import { config } from "./config.js";
import { postJson } from "./http.js";

export async function publishSourceStatus(status: SourceStatus) {
  const statusUrl = config.INGEST_API_URL.replace(/\/ingest$/, "/status");
  await postJson<{ accepted: boolean }>(statusUrl, status);
}
