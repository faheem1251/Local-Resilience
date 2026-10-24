import { describe, it, expect, beforeEach } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { clearItemsStore } from "../src/routes/items.js";

describe("SETU API Integration Tests", () => {
  let app: FastifyInstance;

  beforeEach(() => {
    clearItemsStore(); // Reset state before every single test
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
});