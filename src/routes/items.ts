import type { FastifyInstance } from "fastify";

interface Item {
  id: string;
  name: string;
  createdAt: string;
}

const itemsMap = new Map<string, Item>();

// Export helper to reset state between test runs
export function clearItemsStore() {
  itemsMap.clear();
}

export async function itemRoutes(app: FastifyInstance) {
  app.post(
    "/items",
    {
      schema: {
        body: {
          type: "object",
          required: ["name"],
          properties: {
            name: { type: "string", minLength: 1 },
          },
          additionalProperties: false,
        },
      },
    },
    async (request, reply) => {
      const { name } = request.body as { name: string };
      const id = String(itemsMap.size + 1);
      const item: Item = {
        id,
        name,
        createdAt: new Date().toISOString(),
      };

      itemsMap.set(id, item);
      return reply.code(201).send(item);
    }
  );

  app.get("/items/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const item = itemsMap.get(id);

    if (!item) {
      return reply.code(404).send({ error: "Item not found" });
    }

    return item;
  });

  app.get("/items", async () => {
    return Array.from(itemsMap.values());
  });
}