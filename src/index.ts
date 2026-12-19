
import { buildApp } from "./app.js";
import { initDb, pool } from "./db.js";

const app = buildApp();

const PORT = process.env.PORT
  ? parseInt(process.env.PORT, 10)
  : 3000;

const HOST = process.env.HOST || "0.0.0.0";

const start = async () => {
  try {
    // Initialize the database and ensure the items table exists.
    await initDb();

    // Start accepting HTTP requests only after database initialization.
    await app.listen({ port: PORT, host: HOST });

    const region = process.env.REGION_ID || "local-dev";
    const node = process.env.NODE_ID || "instance-1";

    console.log(
      `Local Resilience Node instance [${region}/${node}] running on http://${HOST}:${PORT}`
    );
  } catch (err) {
    console.error("Error starting server:", err);

    // Close the database connection pool if startup fails.
    await pool.end().catch(() => {});
    process.exit(1);
  }
};

const shutdown = async (signal: string) => {
  console.log(`Received ${signal}. Initiating graceful shutdown...`);

  try {
    // Stop accepting requests and close Fastify resources.
    await app.close();
    console.log("HTTP server closed cleanly.");

    // Close PostgreSQL connections.
    await pool.end();
    console.log("Database connections closed cleanly.");

    process.exit(0);
  } catch (err) {
    console.error("Error during shutdown:", err);
    process.exit(1);
  }
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

void start();
