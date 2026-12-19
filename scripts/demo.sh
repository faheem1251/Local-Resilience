#!/usr/bin/env bash
set -euo pipefail
mode=${1:-demo}
export COMPOSE_PROJECT_NAME="lr-drill-$(cat /proc/sys/kernel/random/uuid)"
export API_PORT='' PROM_PORT='' GRAFANA_PORT='' GRAFANA_PASSWORD=local
export BACKUP_INTERVAL=3600 KEEP_BACKUPS=2
dc() { docker compose "$@"; }
cleanup() {
  if [[ $? != 0 ]]; then dc logs --tail=30 nginx || true; fi
  echo "Removing disposable project $COMPOSE_PROJECT_NAME"
  dc down -v --remove-orphans
}
trap cleanup EXIT
trap 'exit 130' INT TERM
if [[ $mode == test ]]; then
  dc up -d --wait postgres
  dc exec -T postgres createdb -U resilience resilience_test
  dc run --rm --build tests
  exit
fi
dc up -d --wait --wait-timeout 120
url=http://$(dc port nginx 80)
nodes=(api-a1 api-a2 api-b1 api-b2)
get() { curl -fsS --max-time 10 "$url/$1"; }
create() {
  curl -fsS --max-time 10 -H 'Content-Type: application/json' -d "{\"name\":\"$1\"}" "$url/items" | grep -F "$1"
}
distribution() {
  local seen="" body node
  for i in {1..12}; do
    body=$(get health/ready) || return 1
    node=$(sed -n 's/.*"nodeId":"\([^"]*\)".*/\1/p' <<< "$body")
    [[ -n $node && " $* " == *" $node "* ]] || return 1
    seen+=" $node"
  done
  echo "Ready nodes:$seen"
  for node in "$@"; do [[ $seen == *"$node"* ]] || return 1; done
}
recover() {
  for attempt in {1..30}; do
    if distribution "${nodes[@]}"; then
      get items | grep -F before-backup
      return
    fi
    sleep 1
  done
  return 1
}
failover() {
  echo "Stopping $*"
  dc exec -T nginx nginx -t
  dc stop "$@"
  if [[ $# == 1 ]]; then
    distribution api-a2 api-b1 api-b2
  else
    distribution api-b1 api-b2
  fi
  get items | grep -F before-backup
  create "during-$#-node-outage"
  get items | grep -F "during-$#-node-outage"
  dc up -d --no-deps --force-recreate "$@"
  recover
}
outage() {
  dc stop postgres
  get health/live | grep -F alive
  for path in health/ready items; do
    response=$(curl -sS -w '%{http_code}' --max-time 5 "$url/$path")
    echo "$response"
    [[ $response == *503 ]]
    if [[ $path == health/ready ]]; then [[ $response == *not_ready* ]]; fi
  done
  dc start postgres
  recover
}
drill() {
  local file start
  # The startup job must produce a valid archive before manual rotation.
  dc exec -T backup sh -ec 'for i in $(seq 20); do set -- /backups/items-*.dump; [ -f "$1" ] && break; sleep 1; done; sh /backup.sh validate "${1##*/}"'
  dc exec -T backup sh /backup.sh create
  file=$(dc exec -T backup sh /backup.sh create)
  echo "Validated $file"
  dc exec -T backup sh -ec 'set -- /backups/items-*.dump; [ "$#" = 2 ]'
  create after-backup
  dc stop backup "${nodes[@]}"
  dc exec -T postgres psql -U resilience -d resilience -v ON_ERROR_STOP=1 -c 'TRUNCATE items'
  [[ $(dc exec -T postgres psql -U resilience -d resilience -Atc 'SELECT count(*) FROM items') == 0 ]]
  start=$(date +%s%3N)
  bash scripts/restore.sh "$file" replace-resilience
  recover
  restored=$(get items)
  [[ $restored == *before-backup* && $restored != *after-backup* ]]
  echo "Restore through verified API recovery took $(($(date +%s%3N)-start)) ms"
}
monitor() {
  local grafana=http://$(dc port grafana 3000)
  for attempt in {1..45}; do
    if curl -fsS -u admin:local "$grafana/api/dashboards/uid/resilience" | grep '"db_probe_seconds"' >/dev/null &&
       curl -fsS -u admin:local -G "$grafana/api/datasources/proxy/uid/prom/api/v1/query" --data-urlencode 'query=sum(up{job="api"} * db_up)' | grep -F ',"4"]'; then
      echo "Dashboard loaded and all four database probes up through Grafana"
      return
    fi
    sleep 1
  done
  return 1
}
create before-backup
recover
case "$mode" in
  node) failover api-a1 ;;
  region) failover api-a1 api-a2 ;;
  database) outage ;;
  drill) drill ;;
  demo|chaos)
    monitor
    failover api-a1
    failover api-a1 api-a2
    outage
    echo "Database recovered"
    drill
    monitor ;;
  *) exit 2 ;;
esac
echo "$mode passed"
