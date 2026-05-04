import "./load-env.js";

import { z } from "zod";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentDir = path.dirname(fileURLToPath(import.meta.url));

const configSchema = z.object({
  PORT: z.coerce.number().default(4000),
  FINNHUB_API_KEY: z.string().optional(),
  EVENT_STORE_PATH: z
    .string()
    .default(path.resolve(currentDir, "../../../.data/api-events.json")),
  EVENT_STORE_LIMIT: z.coerce.number().int().positive().default(2000)
});

export const config = configSchema.parse(process.env);
