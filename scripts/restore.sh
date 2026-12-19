#!/usr/bin/env bash
set -euo pipefail
file=${1:?supply a backup filename}
echo "Replacing items in postgres/resilience in ${COMPOSE_PROJECT_NAME:-local-resilience} from $file"
[[ ${2:-} == replace-resilience ]] || { echo "Pass replace-resilience to confirm"; exit 2; }
dc() { docker compose "$@"; }
dc run --rm --no-deps backup validate "$file"
nodes=(api-a1 api-a2 api-b1 api-b2)
trap 'dc start "${nodes[@]}" backup' EXIT
dc stop backup "${nodes[@]}"
dc run --rm --no-deps backup restore "$file" "$2"
dc start "${nodes[@]}" backup
trap - EXIT
url=http://$(dc port nginx 80)
curl -fsS --retry 20 --retry-all-errors --retry-delay 1 --max-time 5 "$url/health/ready"
echo
