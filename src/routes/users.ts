import type { FastifyPluginAsync } from "fastify";
import { pool } from "../db.js";

export const userRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Body: { name: string } }>("/users", {
    schema: {
      body: {
        type: "object",
        required: ["name"],
        properties: { name: { type: "string", minLength: 1, maxLength: 255 } },
      },
    },
  }, async (request, reply) => {
    const { rows } = await pool.query(
      "INSERT INTO users (name) VALUES ($1) RETURNING id, name",
      [request.body.name]
    );
    return reply.code(201).send(rows[0]);
  });

  app.get<{ Params: { id: number } }>("/users/:id", {
    schema: {
      params: { type: "object", properties: {
        id: { type: "integer", minimum: 1, maximum: 2147483647 },
      } },
    },
  }, async (request, reply) => {
    const { rows } = await pool.query("SELECT id, name FROM users WHERE id = $1", [request.params.id]);
    if (!rows.length) return reply.code(404).send({ error: "User not found" });
    return rows[0];
  });
};
