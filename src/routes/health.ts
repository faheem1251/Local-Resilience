import type { FastifyInstance } from "fastify";

export async function healthRoutes(app: FastifyInstance) {
  app.get("/health", async () => ({
    region: process.env.REGION_ID || "local-dev",
    nodeId: process.env.NODE_ID || "instance-1",
  }));

  // Liveness check: Is the process up?
  app.get("/health/live", async () => {
    return { status: "alive", timestamp: new Date().toISOString() };
  });

  // Readiness check: Can this instance handle incoming user traffic?
  app.get("/health/ready", async (_request, reply) => {
    // We will hook real database connectivity checks here in Phase 3
    const isDatabaseReady = true; 

    if (!isDatabaseReady) {
      return reply.code(503).send({
        status: "not_ready",
        reason: "Database connection unavailable",
      });
    }

    return reply.code(200).send({
      status: "ready",
      region: process.env.REGION_ID || "local-dev",
      nodeId: process.env.NODE_ID || "instance-1",
    });
  });
}