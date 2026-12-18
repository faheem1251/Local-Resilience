import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
const query = vi.hoisted(() => vi.fn());
vi.mock("../src/db.js", () => ({ pool: { query } }));

describe("SETU API Integration Tests", () => {
  let app: FastifyInstance;

  beforeEach(() => {
    query.mockReset();
    app = buildApp();
  });

  afterEach(async () => { await app.close(); });

  it("identifies the region and node", async () => {
    const response = await app.inject("/health");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ region: "local-dev", nodeId: "instance-1" });
  });

  it("reads a user by ID", async () => {
    const user = { id: 7, name: "Ada" };
    query.mockResolvedValueOnce({ rows: [user] });
    const response = await app.inject("/users/7");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(user);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("FROM users"), [7]);
  });

  it("returns 404 for an unknown route", async () => {
    expect((await app.inject("/unknown")).statusCode).toBe(404);
  });

  it("does not count scrapes", async () => {
    await app.inject("/health");
    await app.inject("/metrics");
    expect((await app.inject("/metrics")).body).toContain("http_requests_total 1\n");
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
      query.mockResolvedValueOnce({ rows: [
        { id: "1", name: "Test Database Record", createdAt: new Date() },
      ] });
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
      const rows = [{ id: "1", name: "First Item", createdAt: new Date() }];
      query.mockResolvedValueOnce({ rows }).mockResolvedValueOnce({ rows });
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
});