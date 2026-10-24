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

  app.register(healthRoutes);
  app.register(itemRoutes);

  return app;
}