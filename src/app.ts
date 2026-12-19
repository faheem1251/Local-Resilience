import Fastify from "fastify";
import { randomUUID } from "node:crypto";
import { healthRoutes, nodeId, region } from "./routes/health.js";
import { itemRoutes } from "./routes/items.js";
import { registerMetrics } from "./metrics.js";

export function buildApp() {
  const app = Fastify({
    logger: true,
    ajv: { customOptions: { coerceTypes: false } },
    genReqId: req => String(req.headers["x-request-id"] || randomUUID()),
  });

  app.addHook("onRequest", async (request, reply) => {
    reply.header("X-Served-By", region + "/" + nodeId);
    reply.header("X-Request-ID", request.id);
  });
  registerMetrics(app);
  app.get("/", async () => ({ message: "Local Resilience backend is running" }));
  app.register(healthRoutes);
  app.register(itemRoutes);
  return app;
}
