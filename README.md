# SETU | Local API resilience demo

Two Fastify processes simulate two regions on one Docker host. Nginx distributes
requests across them. Both use one PostgreSQL server. Prometheus scrapes each API
directly every two seconds.

## Start and test

Use Bash, Docker Compose v2 or newer, Python 3 and curl. Run from the repository root.

```bash
docker build --target builder -t setu-interview-test .
docker run --rm -v "$PWD/tests:/app/tests:ro" setu-interview-test npm test
docker compose up -d --build --wait
docker compose ps
```

Expect 9 passing tests and five running services. The builder
runs `npm ci` and `npm run build`. Open `tests/app.test.ts` for Fastify injection
with mocked SQL. The following checks in `demo.py` use the live stack.

## 1. Stop a region

```bash
for i in 1 2 3 4; do curl -fsS http://127.0.0.1:8080/health; echo; done
python3 demo.py failure
```

Open `docker-compose.yml`, `src/routes/health.ts`, then `nginx.conf`.
Look for both region-a/api-a1 and region-b/api-b1. The test stops api-a,
expects four consecutive B responses through the same URL, then starts A in
a finally block and checks both again. Nginx retries a failed GET on the other
server and temporarily skips the failed peer. The first request may take
an extra 500 ms. Nginx resolves names at startup. If you replace containers
and their IPs change, run `docker compose restart setu-loadbalancer`.

## 2. Prove a backup restores

```bash
python3 demo.py recovery
```

Open `src/db.ts`, `src/routes/users.ts`, then `recovery()` in `demo.py`.
Each manual run adds Ada Setu via POST /users and reads GET /users/{id}.
It runs pg_dump against setu_db, creates a unique database on the same server,
runs pg_restore there and checks SELECT by ID. Expect e.g. `1|Ada Setu`.
Only the disposable database and temporary dump are removed. The source record
and volumes stay. The existing /items endpoints keep their separate items table.

## 3. Show traffic

Open [Prometheus](http://127.0.0.1:9090/query), execute
`http_requests_total{job="setu"}` in Table view, then run and refresh.

```bash
python3 demo.py monitoring
```

Open `src/app.ts` and `prometheus.yml`. Twelve GETs through Nginx should add
about six per instance. The script checks both counters in Prometheus.
Scrapes are excluded. Each process starts its counter at zero on restart.

## Limits and shutdown

Only API failover is demonstrated. If PostgreSQL goes down, both APIs lose
user and item reads and writes. /health identifies a running process and the
existing /health/ready is a placeholder. Neither proves database connectivity.
Startup requires PostgreSQL. Nginx and the host are also single points of failure.
Real regional deployment, replication, database failover, durable off-host
backups and automated recovery remain future work.

Run `docker compose stop` to stop services while keeping containers and volumes.
