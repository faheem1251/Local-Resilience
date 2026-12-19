import { describe, it, expect, beforeEach, beforeAll, afterEach, afterAll } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { checkDb, initDb, pool } from "../src/db.js";
import { randomUUID } from "node:crypto";

describe("Local Resilience API Integration Tests", () => {
  let app: FastifyInstance;
  const schema = "test_" + randomUUID().replaceAll("-", "");
  beforeAll(async () => {
    if (process.env.DB_NAME !== "resilience_test") throw Error("Use DB_NAME=resilience_test");
    process.env.PGOPTIONS = "-c search_path=" + schema;
    await pool.query(`CREATE SCHEMA ${schema}`);
    await Promise.all([initDb(), initDb()]);
  });
  afterEach(async () => { await app?.close(); });
  afterAll(async () => {
    try {
      if (process.env.DB_NAME === "resilience_test") await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally { await pool.end(); }
  });


  beforeEach(async () => {
    await pool.query(`TRUNCATE ${schema}.items RESTART IDENTITY`);
    app = buildApp();
  });

  describe("Health Check Endpoints", () => {
    it("GET /health/live should return status alive", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/health/live",
      });

      expect(response.statusCode).toBe(200);
      const payload = JSON.parse(response.payload);
      expect(payload.status).toBe("alive");
      expect(payload.timestamp).toBeDefined();
    });

    it("GET /health/ready should return status ready with node metadata", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/health/ready",
      });

      expect(response.statusCode).toBe(200);
      const payload = JSON.parse(response.payload);
      expect(payload.status).toBe("ready");
      expect(payload.region).toBe("local-dev");
      expect(payload.nodeId).toBe("instance-1");
    });
  });

  describe("Items Workload Endpoints", () => {
    it("POST /items should create a new item with valid payload", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/items",
        payload: {
          name: "Test Database Record",
        },
      });

      expect(response.statusCode).toBe(201);
      const payload = JSON.parse(response.payload);
      expect(payload.id).toBe("1");
      expect(payload.name).toBe("Test Database Record");
      expect(payload.createdAt).toBeDefined();
    });

    it("POST /items should return 400 Bad Request when payload is missing required field", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/items",
        payload: {},
      });

      expect(response.statusCode).toBe(400);
      const payload = JSON.parse(response.payload);
      expect(payload.error).toBe("Bad Request");
      expect(payload.code).toBe("FST_ERR_VALIDATION");
    });

    it("GET /items should list created items", async () => {
      await app.inject({
        method: "POST",
        url: "/items",
        payload: { name: "First Item" },
      });

      const response = await app.inject({
        method: "GET",
        url: "/items",
      });

      expect(response.statusCode).toBe(200);
      const payload = JSON.parse(response.payload);
      expect(Array.isArray(payload)).toBe(true);
      expect(payload.length).toBe(1);
      expect(payload[0].name).toBe("First Item");
    });
  });
  it("bounds a probe when every connection is busy and recovers", async () => {
    const clients = [];
    try {
      for (let i = 0; i < pool.options.max; i++) clients.push(await pool.connect());
      const first = checkDb();
      expect(checkDb()).toBe(first);
      const result = await first;
      expect(result.available).toBe(false);
      expect(result.latencyMs).toBeLessThan(2500);
      expect(pool.waitingCount).toBeLessThanOrEqual(1);
    } finally {
      for (const client of clients) client.release();
    }
    await expect.poll(async () => (await checkDb()).available).toBe(true);
  });

  it("rejects invalid names", async () => {
    for (const name of [42, " ", "x".repeat(256)]) {
      expect((await app.inject({ method: "POST", url: "/items", payload: { name } })).statusCode).toBe(400);
    }
  });

  it("correlates requests and exports bounded metrics", async () => {
    const response = await app.inject({ url: "/items", headers: { "x-request-id": "trace" } });
    expect(response.headers["x-request-id"]).toBe("trace");
    await app.inject("/unknown-1234");
    const metrics = await app.inject("/metrics");
    expect(metrics.body).toContain("http_requests_total{");
    expect(metrics.body).toContain("http_request_duration_seconds_bucket");
    expect(metrics.body).toContain("db_up 1");
    expect(metrics.body).not.toContain("unknown-1234");
  });
});
