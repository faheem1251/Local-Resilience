// Import Fastify, the framework we use to build our HTTP API.
// Fastify provides routing, request handling, validation,
// response serialization, logging, and other backend features.
import Fastify from "fastify";

// Import our healthRoutes function from the separate route file.
//
// The source file is health.ts, but we write ".js" in the import.
// With NodeNext and ES modules, TypeScript resolves this import
// to the TypeScript source during compilation and preserves a
// usable JavaScript import path in the compiled output.
import { healthRoutes } from "./routes/health.js";

// Define a function responsible for creating and configuring
// the Fastify application.
//
// We export it so other files—including automated tests later—
// can create an application without starting a network server.
export function buildApp() {

  // Create a new Fastify application instance.
  //
  // logger: true enables Fastify's built-in logging.
  // It helps us inspect incoming requests and diagnose errors.
  //
  // We can create multiple instances from buildApp() later,
  // which will be useful when simulating multiple SETU regions.
  const app = Fastify({
    logger: true,
  });

  // Register the root endpoint: GET "/".
  //
  // This is a simple introductory endpoint that returns a
  // message confirming that our SETU API is running.
  //
  // An async handler can use await when it needs to perform
  // asynchronous work, such as querying a database.
  app.get("/", async () => {

    // Return an object. Fastify converts it into a JSON response.
    return {
      message: "SETU backend is running",
    };
  });

  // Register all routes defined by healthRoutes().
  //
  // Fastify passes the application context to this route
  // registration function, allowing it to add GET "/health".
  //
  // Keeping routes separate prevents app.ts from becoming
  // cluttered as we add more endpoints.
  app.register(healthRoutes);

  // Return the configured application to whichever file
  // called buildApp().
  //
  // Notice that we have NOT started listening on a port here.
  // Creating the app and starting the server are separate jobs.
  return app;
}