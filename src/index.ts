import { buildApp } from "./app.js";

const PORT = parseInt(process.env.PORT || "3000", 10);
const HOST = process.env.HOST || "0.0.0.0";

const start = async () => {
  const app = buildApp();

  try {
    await app.listen({ port: PORT, host: HOST });
    app.log.info(`SETU Node instance running on http://${HOST}:${PORT}`);
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }

  // Graceful shutdown handler
  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}. Initiating graceful shutdown...`);
    try {
      await app.close();
      app.log.info("Application closed successfully.");
      process.exit(0);
    } catch (err) {
      // Pass the error object FIRST, then the string message
      app.log.error(err, "Error during application shutdown");
      process.exit(1);
    }
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
};

start();