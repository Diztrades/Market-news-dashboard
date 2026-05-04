import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync
} from "node:fs";
import path from "node:path";

import type { NormalizedEvent, SourceStatus } from "@market-news-bot/shared";

import { config } from "./config.js";

const events: NormalizedEvent[] = [];
const seenEventIds = new Set<string>();
const sourceStatuses = new Map<string, SourceStatus>();

loadPersistedEvents();

export function appendEvent(event: NormalizedEvent) {
  if (seenEventIds.has(event.id)) {
    return;
  }

  seenEventIds.add(event.id);
  events.unshift(event);
  trimEvents();
  persistEvents();
}

export function listEvents(limit = 200) {
  return events.slice(0, limit);
}

export function upsertSourceStatus(status: SourceStatus) {
  sourceStatuses.set(status.source, status);
}

export function listSourceStatuses() {
  return Array.from(sourceStatuses.values()).sort((a, b) =>
    a.source.localeCompare(b.source)
  );
}

function loadPersistedEvents() {
  if (!existsSync(config.EVENT_STORE_PATH)) {
    return;
  }

  try {
    const contents = readFileSync(config.EVENT_STORE_PATH, "utf8");
    const payload = JSON.parse(contents) as { events?: NormalizedEvent[] };

    for (const event of payload.events ?? []) {
      if (seenEventIds.has(event.id)) {
        continue;
      }

      seenEventIds.add(event.id);
      events.push(event);
    }

    events.sort(
      (left, right) =>
        new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime()
    );
    trimEvents();
  } catch (error) {
    console.error("event_store_load_failed", error);
  }
}

function persistEvents() {
  try {
    mkdirSync(path.dirname(config.EVENT_STORE_PATH), { recursive: true });
    writeFileSync(
      config.EVENT_STORE_PATH,
      JSON.stringify({ events }, null, 2),
      "utf8"
    );
  } catch (error) {
    console.error("event_store_persist_failed", error);
  }
}

function trimEvents() {
  if (events.length <= config.EVENT_STORE_LIMIT) {
    return;
  }

  const removedEvents = events.splice(config.EVENT_STORE_LIMIT);
  for (const event of removedEvents) {
    seenEventIds.delete(event.id);
  }
}
