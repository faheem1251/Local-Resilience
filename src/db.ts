import pg from "pg";
import { setTimeout as sleep } from "node:timers/promises";

function positive(key: string, fallback: number) {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error("Invalid " + key);
  return value;
}

export const pool = new pg.Pool({
  host: process.env.DB_HOST || "127.0.0.1",
  port: positive("DB_PORT", 5432),
  user: process.env.DB_USER || "resilience",
  password: process.env.DB_PASSWORD || "local",
  database: process.env.DB_NAME || "resilience",
  max: positive("DB_POOL_MAX", 10),
  idleTimeoutMillis: positive("DB_IDLE_MS", 30000),
  connectionTimeoutMillis: positive("DB_CONNECT_MS", 2000),
  statement_timeout: positive("DB_STATEMENT_MS", 3000),
  query_timeout: positive("DB_QUERY_MS", 4500),
});
pool.on("error", err => console.warn("Idle PostgreSQL connection lost", err.name));

export function backoff(attempt: number) {
  return Math.floor(Math.random() * Math.min(8000, 250 * 2 ** attempt));
}

export async function initDb(retries = 6) {
  for (let attempt = 0; ; attempt++) {
    try {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(73142)");
        await client.query(`CREATE TABLE IF NOT EXISTS items (
          id SERIAL PRIMARY KEY,
          name VARCHAR(255) NOT NULL,
          created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query("COMMIT");
      } catch (err) {
        client.release(true); // Disconnect rolls back and unlocks even on timeout.
        throw err;
      }
      client.release();
      return;
    } catch (err) {
      if (attempt + 1 >= retries) throw err;
      const delay = backoff(attempt);
      console.warn(`Database initialization failed, retrying in ${delay}ms`);
      await sleep(delay);
    }
  }
}

type Health = { available: boolean; latencyMs: number };
const deadline = positive("DB_HEALTH_MS", 1500);
let pending: Promise<Health> | undefined;

export function checkDb(): Promise<Health> {
  if (pending) return pending;
  const start = performance.now();
  const result = (available: boolean) => ({ available, latencyMs: performance.now() - start });
  // Share even a timed-out result until pg finishes or its own timeout fires.
  pending = new Promise(resolve => {
    const timer = setTimeout(() => resolve(result(false)), deadline);
    pool.query("SELECT 1").then(
      () => resolve(result(true)),
      () => resolve(result(false))
    ).finally(() => {
      clearTimeout(timer);
      pending = undefined;
    });
  });
  return pending;
}
