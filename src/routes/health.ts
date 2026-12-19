import type { FastifyInstance } from "fastify";
import { checkDb } from "../db.js";

export const region = process.env.REGION_ID || "local-dev";
export const nodeId = process.env.NODE_ID || "instance-1";

export async function healthRoutes(app: FastifyInstance) {
  app.get("/health/live", async () => ({
    status: "alive", region, nodeId, timestamp: new Date().toISOString()
  }));

  app.get("/health/ready", async (_, reply) => {
    const database = await checkDb();
    return reply.code(database.available ? 200 : 503).send({
      status: database.available ? "ready" : "not_ready",
      region, nodeId, database, timestamp: new Date().toISOString()
    });
  });
}
