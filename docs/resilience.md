# Failure scenarios and recovery results

Run `make demo` to exercise the full sequence in a disposable Compose project. The tests check requests through Nginx, including reads and writes during API outages.

| Command | Failure | Expected result |
|---|---|---|
| `make node` | Stop api-a1 | Three nodes serve requests. The recreated node rejoins. |
| `make region` | Stop api-a1 and api-a2 | Only api-b1 and api-b2 respond until Region A returns. |
| `make database` | Stop PostgreSQL | Liveness returns 200. Readiness and item reads return 503. The original row remains after restart. |
| `make drill` | Truncate the disposable items table | A restore brings back the earlier marker and excludes the later write. |

## A 502 during regional failover

Two early runs returned 502 even though both Region B nodes were healthy. The Nginx access log showed two upstream connection timeouts followed by a failed peer selection. Docker DNS removed both Region A addresses while the request was in progress.

The [Nginx configuration](../nginx.conf) now sends a gateway 502 to a named location that allows one fresh selection for GET and HEAD. POST cannot take that path. A database insert could have committed before the response was lost, so replaying it could create a duplicate. Application 503s pass through to the client.

Two subsequent full runs passed. A sample of successful requests cannot guarantee uninterrupted service during every failure.

## Database recovery

The [drill](../scripts/demo.sh) verifies a scheduled archive, creates fresh dumps, checks retention, writes a marker after the snapshot and stops writers. It truncates the table, confirms zero rows and runs the [restore script](../scripts/restore.sh). The timer starts after confirmed data loss and ends after checking readiness, node distribution and restored rows through the API.

| Full run | Rows at snapshot | Rows before truncation | Rows restored | Elapsed |
|---|---:|---:|---:|---:|
| 1 | 3 | 4 | 3 | 8.816 s |
| 2 | 3 | 4 | 3 | 8.571 s |

Both runs lost the fourth row as expected. The timings exclude detection, operator response and initial shutdown. The standalone drill creates fewer rows because it skips the two API outage writes.

A separate scheduler check used a three-second interval and retained the two newest dumps. The normal defaults are one hour between jobs and seven archives. The database and backup volumes share the host.

## Observe an outage in Grafana

The automated tests have their own temporary monitoring stack. To watch a failure in your usual dashboard, run `make up`, open [Grafana](http://localhost:3000/d/resilience) and generate traffic in a separate terminal.

```bash
for i in {1..90}; do curl -fsS localhost:8080/items >/dev/null; sleep 1; done
```

On a local stack where you can safely stop two API nodes, run the following in Bash.

```bash
(
  set -e
  trap 'docker compose start api-a1 api-a2' EXIT
  docker compose stop api-a1 api-a2
  make balance
  sleep 15
)
sleep 10
make balance
```

Watch the scrape status for both A nodes drop and recover. A failed scrape leaves no fresh database gauge for that node. When PostgreSQL alone fails, a running API can still report `db_up 0` with `up 1`.
