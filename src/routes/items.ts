
import type { FastifyPluginAsync } from "fastify";
import { pool } from "../db.js";

async function queryItems(sql: string, values?: string[]) {
  try {
    return await pool.query<Item>(sql, values);
  } catch (cause) {
    throw Object.assign(new Error("Database request failed", { cause }), { statusCode: 503 });
  }
}

interface Item {
  id: string;
  name: string;
  createdAt: string;
}

export const itemRoutes: FastifyPluginAsync = async (app) => {
  // POST /items - Insert an item into PostgreSQL
  app.post<{ Body: { name: string } }>(
    "/items",
    {
      schema: {
        body: {
          type: "object",
          required: ["name"],
          properties: {
            name: { type: "string", minLength: 1, maxLength: 255, pattern: "\\S" },
          },
        },
      },
    },
    async (request, reply) => {
      const { name } = request.body;

      const result = await queryItems(
        `INSERT INTO items (name)
         VALUES ($1)
         RETURNING id::text, name, created_at AS "createdAt"`,
        [name]
      );

      return reply.status(201).send(result.rows[0]);
    }
  );

  // GET /items - Retrieve all items from PostgreSQL
  app.get("/items", async (_request, reply) => {
    const result = await queryItems(
      `SELECT id::text, name, created_at AS "createdAt"
       FROM items
       ORDER BY id ASC`
    );

    return reply.status(200).send(result.rows);
  });
};
