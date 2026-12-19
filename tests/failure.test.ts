import { afterAll, expect, it, vi } from "vitest";
vi.stubEnv("DB_HOST", "127.0.0.1");
vi.stubEnv("DB_PORT", "1");
const { backoff, checkDb, initDb, pool } = await import("../src/db.js");
const { buildApp } = await import("../src/app.js");

afterAll(async () => {
  await pool.end();
  vi.unstubAllEnvs();
});

it("caps full jitter", () => {
  for (let i = 0; i < 20; i++) {
    const delay = backoff(i);
    expect(delay).toBeGreaterThanOrEqual(0);
    expect(delay).toBeLessThan(Math.min(8000, 250 * 2 ** i));
  }
});

it("shares probes and reports a refused connection safely", async () => {
  await expect(initDb(1)).rejects.toThrow();
  const probe = checkDb();
  expect(checkDb()).toBe(probe);
  expect((await probe).available).toBe(false);
  const app = buildApp();
  try {
    expect((await app.inject("/health/live")).statusCode).toBe(200);
    for (const url of ["/health/ready", "/items"]) {
      const res = await app.inject(url);
      expect(res.statusCode).toBe(503);
      expect(res.body).not.toMatch(/ECONNREFUSED|stack/);
    }
    expect((await app.inject("/metrics")).body).toContain("db_up 0");
  } finally { await app.close(); }
});
