import pg from "pg";

const { Pool } = pg;

export const pool = new Pool({
  host: process.env.DB_HOST || "setu-postgres",
  port: process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 5432,
  user: process.env.DB_USER || "setu_user",
  password: process.env.DB_PASSWORD || "setu_pass",
  database: process.env.DB_NAME || "setu_db",
});

export async function initDb(retries = 5, delay = 2000): Promise<void> {
  const queryText = `
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL
    );
    CREATE TABLE IF NOT EXISTS items (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );
  `;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await pool.query(queryText);
      console.log("Database initialized successfully.");
      return;
    } catch (err) {
      console.warn(`Database connection attempt ${attempt}/${retries} failed. Retrying in ${delay / 1000}s...`);
      if (attempt === retries) throw err;
      await new Promise((res) => setTimeout(res, delay));
    }
  }
}