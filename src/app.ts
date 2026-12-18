import { userRoutes } from "./routes/users.js";
import Fastify from "fastify";
import { healthRoutes } from "./routes/health.js";
import { itemRoutes } from "./routes/items.js";

export function buildApp() {
  const app = Fastify({
    logger: true,
  });

  app.get("/", async () => {
    return { message: "SETU backend is running" };
  });

  let requests = 0;
  app.addHook("onRequest", async (request) => {
    if (request.routeOptions.url !== "/metrics") requests++;
  });

  app.get("/metrics", async (_, reply) => {
    reply.type("text/plain; version=0.0.4; charset=utf-8");
    return `# TYPE http_requests_total counter\nhttp_requests_total ${requests}\n`;
  });

  app.register(userRoutes);
  app.register(healthRoutes);
  app.register(itemRoutes);

  return app;
}