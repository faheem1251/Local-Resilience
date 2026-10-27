<div align="center">

# 🌉 SETU Backend Platform

**Distributed Multi-Region Microservice Architecture & Load Balancing Engine**

[![Node.js](https://img.shields.io/badge/Node.js-v24_Alpine-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Fastify](https://img.shields.io/badge/Fastify-v5.0-000000?style=flat-square&logo=fastify&logoColor=white)](https://fastify.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-v5.0-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16_Alpine-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Nginx](https://img.shields.io/badge/Nginx-Load_Balancer-009639?style=flat-square&logo=nginx&logoColor=white)](https://nginx.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose_Orchestration-2496ED?style=flat-square&logo=docker&logoColor=white)](https://www.docker.com/)

---

### Key Architectural Highlights
**Stateless Regional Nodes** • **Automated Health Probes** • **Self-Healing Failover** • **Central PostgreSQL Persistence**

</div>

---

## 🏛️ System Topology

SETU routes public traffic through an Nginx load balancer across isolated regional Fastify nodes connected to a shared PostgreSQL storage layer on a dedicated Docker bridge network (`setu-net`).

```text
                                CLIENT / CURL
                            http://localhost:8080
                                      │
                                      ▼
                        ┌───────────────────────────┐
                        │   NGINX LOAD BALANCER     │
                        │   (Round-Robin Traffic)   │
                        └─────────────┬─────────────┘
                                      │
          ┌───────────────────────────┴───────────────────────────┐
          ▼                                                       ▼
  [ Region A Subnet ]                                     [ Region B Subnet ]
┌───────────────────┐                                   ┌───────────────────┐
│  api-a1 (Node 1)  │                                   │  api-b1 (Node 1)  │
└─────────┬─────────┘                                   └─────────┬─────────┘
┌─────────┴─────────┐                                   ┌─────────┴─────────┐
│  api-a2 (Node 2)  │                                   │  api-b2 (Node 2)  │
└─────────┬─────────┘                                   └─────────┬─────────┘
          │                                                       │
          └───────────────────────────┬───────────────────────────┘
                                      │ Connection Pool (`pg`)
                                      ▼
                        ┌───────────────────────────┐
                        │    POSTGRESQL DATABASE    │
                        │ (setu-postgres Volume DB) │
                        └───────────────────────────┘




Designed for horizontal scalability and zero-downtime fault tolerance across multi-container clusters.

🏭 Application Factory Pattern: Clean separation of Fastify initialization (buildApp()) from runtime server bootstrapping for isolated testing.

🛡️ Boundary Schema Validation: Strict request payload validation powered by Ajv JSON Schemas, returning automatic 400 Bad Request responses on invalid input.

🔄 Connection Retry Backoff: Smart database connection pooling with exponential retry loops in src/db.ts to prevent startup race conditions.

🏥 Failover & Self-Healing: Nginx dynamic upstream probes (max_fails=2 fail_timeout=5s) automatically bypass degraded instances and re-integrate recovered nodes seamlessly.

🧹 Graceful Connection Draining: Operating system signal trap handlers (SIGTERM / SIGINT) close HTTP sockets cleanly before process termination.