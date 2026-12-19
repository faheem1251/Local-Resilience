import type { FastifyInstance } from "fastify";
import { Counter, Gauge, Histogram, Registry } from "prom-client";
import { checkDb } from "./db.js";

export function registerMetrics(app: FastifyInstance) {
  const registry = new Registry();
  const registers = [registry];
  const requests = new Counter({
    registers, name: "http_requests_total", help: "Completed application requests",
    labelNames: ["method", "route", "status"]
  });
  const duration = new Histogram({
    registers, name: "http_request_duration_seconds", help: "Application response time",
    buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 3, 7]
  });
  const health = new Gauge({ registers, name: "db_up", help: "Successful SELECT 1" });
  const latency = new Gauge({
    registers, name: "db_probe_seconds", help: "Time until probe result or deadline"
  });

  app.addHook("onResponse", async (req, reply) => {
    const route = req.routeOptions.url ?? "unknown";
    if (route === "/metrics" || route.startsWith("/health/")) return;
    requests.inc({ method: req.method, route, status: reply.statusCode });
    duration.observe(reply.elapsedTime / 1000);
  });

  app.get("/metrics", async (_, reply) => {
    const db = await checkDb();
    health.set(Number(db.available));
    latency.set(db.latencyMs / 1000);
    return reply.type(registry.contentType).send(await registry.metrics());
  });
}
