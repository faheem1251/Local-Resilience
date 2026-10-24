import type { FastifyInstance } from "fastify";

export async function healthRoutes(app: FastifyInstance) {
  // GET /health checks whether this API process responds.
  app.get("/health", async () => {
    return {
      status: "ok",
    };
  });

  // POST /echo accepts a JSON object from the client.
  app.post(
    "/echo",
    {
      schema: {
        body: {
          // The request body must be a JSON object.
          type: "object",

          // The object must contain a field named "message".
          required: ["message"],

          // Define the permitted fields in the request body.
          properties: {
            message: {
              // The message field must contain text.
              type: "string",

              // The text must contain at least one character.
              minLength: 1,

              // The text cannot exceed 200 characters.
              maxLength: 200,
            },
          },

          // Reject extra fields such as {"admin": true}.
          additionalProperties: false,
        },
      },
    },

    // Fastify executes this handler only if schema validation passes.
    async (request, reply) => {
      // Tell TypeScript the expected shape of the validated body.
      // The schema above performs the actual runtime validation.
      const body = request.body as { message: string };

      // Return HTTP 200 (OK) with the message received.
      return reply.code(200).send({
        received: body.message,
      });
    },
  );
}