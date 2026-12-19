# Local Resilience

A local lab for testing API failover and recovering PostgreSQL data. Nginx distributes requests across four TypeScript/Fastify processes that share one PostgreSQL 16 database. Run `make demo` to test the system in a disposable environment.

```mermaid
flowchart LR
  Client --> N[Nginx :8080]
  subgraph A[Logical Region A]
    A1[api-a1]
    A2[api-a2]
  end
  subgraph B[Logical Region B]
    B1[api-b1]
    B2[api-b2]
  end
  N --> A1 & A2 & B1 & B2
  A1 & A2 & B1 & B2 --> P[(PostgreSQL)]
  P --> D[pg_dump] --> V[(Backup volume)]
  V --> R[pg_restore] --> P
  G[Grafana :3000] --> M[Prometheus :9090]
  M --> A1 & A2 & B1 & B2
```

Both regions share a single Docker host and network. Stopping two containers simulates losing an API region. PostgreSQL, Nginx and the host are single points of failure. This lab has no geographic redundancy, production deployment or availability guarantee.

## Start on Ubuntu or WSL2

Use Docker Engine with current Compose v2 or newer, or enable Docker Desktop WSL integration. Work in the Linux filesystem with Bash, curl, GNU Make and standard Linux utilities. Check `docker ps` and `docker compose version` first. Host Node is optional.

```bash
make up
make health
make balance
curl -i -H 'Content-Type: application/json' -d '{"name":"sample"}' http://localhost:8080/items
curl http://localhost:8080/items
make monitor
```

| Command | Effect |
|---|---|
| make build / make up | Build the shared Node 24 image / build and start the stack |
| make down | Remove normal containers and network, preserve named volumes |
| make logs | Follow service logs |
| make test | Build and run Vitest with disposable PostgreSQL |
| make demo or make chaos | Build, smoke test, check monitoring, run all outages and restore, then remove the disposable stack |
| make node / make region / make database / make drill | Run one isolated experiment |
| make backup | Print a validated dump filename |
| make clean PROJECT=lr-drill-… | Remove a stranded drill by exact project name from docker compose ls -a |

The demo uses a UUID project, ephemeral loopback ports and private volumes. Its dashboard disappears on exit. Use the normal stack for interactive exploration. The new project name creates fresh volumes. Old volumes remain separate. Avoid `docker compose down -v` on the normal project.

## Interface and configuration

| Path | Result |
|---|---|
| GET / | Service message |
| POST /items | JSON name string with 1–255 characters including a non-space character. Returns 201 or validation error 400 |
| GET /items | All rows in ID order. Each has string id, name and createdAt |
| GET /health/live | 200 if process responds |
| GET /health/ready | 200 or 503 with region, nodeId, timestamp, database.available and latencyMs |
| GET /metrics | One node's Prometheus exposition |

Compose resolves service names on its own bridge. Only Nginx and monitoring ports bind to host loopback. API containers listen on 3000 and use postgres:5432. Standalone Node defaults to 127.0.0.1. Set these in the shell or a local .env for Compose.

| Compose variables | Defaults |
|---|---|
| API_PORT, PROM_PORT, GRAFANA_PORT | 8080, 9090, 3000 |
| DB_PASSWORD, GRAFANA_PASSWORD | local for each, development only. Existing volumes retain initialized credentials |
| DB_POOL_MAX, DB_IDLE_MS, DB_CONNECT_MS | 10 per API, 30000, 2000 |
| DB_STATEMENT_MS, DB_QUERY_MS, DB_HEALTH_MS | 3000, 4500, 1500 |
| BACKUP_INTERVAL, KEEP_BACKUPS | 3600 seconds between jobs, newest 7 successful archives |

Standalone Node also reads HOST (0.0.0.0), PORT (3000), REGION_ID (local-dev), NODE_ID (instance-1), DB_HOST, DB_PORT (5432), DB_USER and DB_NAME (both resilience). Compose assigns node identities and database host. Use positive integers for pool settings and scheduling.

## Request routing and failure boundaries

Nginx uses round robin with Docker DNS refreshed every two seconds. It passes a generated X-Request-ID to Fastify. Match it to reqId in application logs and the first field of Nginx access logs. X-Served-By identifies the answering API. One failed connection or qualifying timeout or gateway error sidelines a peer for four seconds. Connect timeout is 1s, send/read inactivity limits are 8s. Up to four upstream attempts are allowed. A gateway 502 during DNS changes can trigger one fresh selection for GET/HEAD. Nginx never opts into replaying a sent POST. A connection loss after a write leaves its outcome uncertain.

Docker checks readiness every five seconds. Docker health status alone neither restarts containers nor controls Nginx routing. Nginx learns passively from requests. It passes application 503 responses through. Traffic in flight can fail. DNS refresh and passive failure windows delay reintegration.

Each process shares one pg pool (up to 40 API connections across four processes by default). Startup serializes table creation with a transaction advisory lock and tries six times with randomized exponential delays capped at 8s. SIGINT/SIGTERM close Fastify before draining the pool. Readiness and scrapes share one pending SELECT 1. A deadline reports failure while the underlying operation settles. PostgreSQL enforces statement timeout after receiving SQL. Driver timeouts bound local waiting and failed pool queries discard their client. A caller deadline cannot cancel server work. SELECT 1 checks connectivity, not schema correctness. Database errors on item operations return 503.

## Backup and recovery

The backup container runs immediately after startup readiness and sleeps between jobs. It uses pg_dump -Fc, checks the archive listing for items data and decodes the dump with pg_restore before publishing a UTC filename to the backups volume. Test actual recovery with `make drill`. For manual recovery with the normal stack running and PostgreSQL reachable:

```bash
make backup
docker compose exec backup ls -lt /backups
# Replace the filename below with a trusted archive. This replaces current data.
make restore FILE=items-REPLACE.dump CONFIRM=replace-resilience
curl -fsS http://localhost:8080/items
```

Quiesce other database writers first. The script validates the file, stops scheduled dumps and APIs, restores into postgres/resilience in one transaction, prints count and sample rows, restarts services and checks readiness. Compare expected names and IDs. The drill truncates only its disposable table, verifies zero rows, restores and checks that an earlier marker returns and a later write is absent. Keep independent off-host copies for real data. Both local volumes can be lost together.

RTO is the target time to restore service. The drill times validation through verified API recovery after simulated loss, excluding detection and initial shutdown. RPO is the target acceptable amount of lost history. All writes after the snapshot may be lost. Job duration and failures can extend the gap beyond the configured interval. No guaranteed objectives or point-in-time recovery.

## Monitoring, tests and delivery

Open [Prometheus](http://localhost:9090/targets) and [Grafana](http://localhost:3000/d/resilience) (admin / local). Prometheus scrapes each process every 5s. Use `up{job="api"}` for scrape reachability and `db_up` for database probes. Generate traffic with `make balance` repeatedly across multiple scrapes for one-minute rates and p95. Health and metrics calls are excluded. Missing samples can leave panels empty. A stopped process has no current database gauge.

Use `make test` or with Node 24 and a dedicated local PostgreSQL database named resilience_test owned by the configured user:

```bash
npm ci
npm run build
DB_NAME=resilience_test npm test
```

The suite creates and drops a random schema. GitHub Actions runs host tests with a PostgreSQL service and the Docker demo on PRs, pushes to main or resilience-hardening and v-prefixed tags. Successful tag runs build and publish ghcr.io/OWNER/local-resilience:vX.Y.Z with packages write permission. Registry access requires repository authorization. There is no deployment target.

## Files and troubleshooting

- src/ contains application setup, database access, metrics and routes. tests/ contains Vitest cases.
- scripts/ contains backup, restore and disposable demos. monitoring/ contains Prometheus and Grafana provisioning.
- Dockerfile, docker-compose.yml and nginx.conf define runtime topology. Makefile and .github/workflows/ drive local and CI tasks.
- For port conflicts change the three port variables before make up. For Docker socket errors check engine access and WSL integration.
- For 503 inspect `docker compose ps` and `docker compose logs postgres api-a1`. For 502 inspect Nginx logs and wait for DNS refresh after recreation. Use recent Nginx with upstream resolve support.
- For missing data check the Compose project and volume names before restoring. Check `docker compose logs backup` for failed jobs.

See [Failure scenarios and recovery results](docs/resilience.md) for a walkthrough and measured results.
