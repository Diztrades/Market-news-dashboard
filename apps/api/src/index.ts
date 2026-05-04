import cors from "@fastify/cors";
import Fastify from "fastify";

import { config } from "./config.js";
import { registerRoutes } from "./routes.js";

const app = Fastify({
  logger: true
});

await app.register(cors, {
  origin: true
});

await registerRoutes(app);

await app.listen({
  port: config.PORT,
  host: "0.0.0.0"
});
