"""Run one live check from the project root with Python 3."""
import json
import subprocess
import sys
import time
import uuid
from tempfile import TemporaryFile
from urllib.parse import urlencode
from urllib.request import Request, urlopen

API = "http://127.0.0.1:8080"
PROM = "http://127.0.0.1:9090/api/v1/query?"
DB = ["docker", "compose", "exec", "-T", "setu-postgres"]
NODES = {"region-a": "api-a1", "region-b": "api-b1"}


def fetch(url, body=None):
    data = json.dumps(body).encode() if body else None
    request = Request(url, data, {"Content-Type": "application/json"})
    with urlopen(request, timeout=6) as response:
        return json.load(response)


def wait_for(check):
    for _ in range(30):
        try:
            result = check()
            if result:
                return result
        except OSError:
            pass
        time.sleep(0.5)
    raise RuntimeError(f"Timed out waiting for {check.__name__}")


def health():
    result = fetch(API + "/health")
    region = result["region"]
    if result["nodeId"] != NODES[region]:
        raise RuntimeError(result)
    return region


def both():
    return {health() for _ in range(4)} == set(NODES)


def failure():
    wait_for(both)
    print("Before", NODES, flush=True)
    try:
        subprocess.run(["docker", "compose", "stop", "api-a"], check=True)
        for _ in range(4):
            region = health()
            print("GET /health", region, NODES[region])
            if region != "region-b":
                raise RuntimeError("Expected only B")
    finally:
        subprocess.run(["docker", "compose", "start", "api-a"], check=True)
        wait_for(both)
        print("Recovered", NODES)


def recovery():
    user = fetch(API + "/users", {"name": "Ada Setu"})
    uid = int(user["id"])
    if user["name"] != "Ada Setu" or fetch(f"{API}/users/{uid}") != user:
        raise RuntimeError("API read mismatch")
    print("Created and read", user)
    target = "restore_" + uuid.uuid4().hex
    auth = ["-U", "setu_user"]
    with TemporaryFile() as dump:
        subprocess.run(DB + ["pg_dump", *auth, "-Fc", "setu_db"], stdout=dump, check=True)
        dump.seek(0)
        subprocess.run(DB + ["createdb", *auth, target], check=True)
        try:
            subprocess.run(DB + ["pg_restore", *auth, "-e", "-d", target], stdin=dump, check=True)
            sql = f"SELECT id, name FROM users WHERE id = {uid}"
            row = subprocess.check_output(DB + ["psql", *auth, "-d", target, "-Atc", sql], text=True)
            print(target, sql, row.strip())
            if row.strip() != f"{uid}|Ada Setu":
                raise RuntimeError("Restore mismatch")
        finally:
            subprocess.run(DB + ["dropdb", *auth, target], check=True)


def counters():
    query = 'http_requests_total{job="setu"} and on(instance) (up{job="setu"} == 1)'
    rows = fetch(PROM + urlencode({"query": query}))["data"]["result"]
    values = {r["metric"]["instance"]: int(r["value"][1]) for r in rows}
    if set(values) == {"api-a:3000", "api-b:3000"}:
        return values


def monitoring():
    wait_for(both)
    time.sleep(3)  # Refresh samples after a possible restart.
    before = wait_for(counters)
    print("Prometheus before", before)
    for _ in range(12):
        health()

    def increased():
        after = counters()
        if after and all(after[k] > before[k] for k in before):
            return after

    print("Prometheus after", wait_for(increased))


if __name__ == "__main__":
    {"failure": failure, "recovery": recovery, "monitoring": monitoring}[sys.argv[1]]()
