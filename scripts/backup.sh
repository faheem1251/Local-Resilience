#!/bin/sh
set -eu
export PGUSER="$POSTGRES_USER" PGPASSWORD="$POSTGRES_PASSWORD" PGDATABASE="$POSTGRES_DB"
umask 077
cd /backups
validate() {
  pg_restore --list "$1" > /tmp/archive-$$
  grep -q 'TABLE DATA public items ' /tmp/archive-$$
  pg_restore --file=/dev/null "$1"
}
case "${1:-}" in
  schedule)
    [ "$BACKUP_INTERVAL" -ge 1 ] || exit 2
    trap "exit 0" TERM INT
    while true; do
      sh /backup.sh create || echo "Backup failed" >&2
      sleep "$BACKUP_INTERVAL" &
      wait $!
    done ;;
  create)
    [ "$KEEP_BACKUPS" -ge 1 ] || exit 2
    tmp=$(mktemp -d)
    trap 'rm -f "$tmp/data" /tmp/archive-$$; rmdir "$tmp"' EXIT
    file="items-$(date -u +%Y%m%dT%H%M%SZ)-${tmp##*.}.dump"
    pg_dump -Fc -f "$tmp/data"
    validate "$tmp/data"
    cp "$tmp/data" ".$file.part"
    mv ".$file.part" "$file"
    ls -1t items-*.dump | tail -n "+$((KEEP_BACKUPS+1))" | while read -r old; do
      rm -f "$old"
    done
    echo "$file" ;;
  validate|restore)
    echo "Target $PGHOST/$PGDATABASE archive ${2:?missing archive}" >&2
    case "$2" in *[!a-zA-Z0-9.-]*) exit 2 ;; items-*.dump) ;; *) exit 2 ;; esac
    [ -f "./$2" ]
    validate "./$2"
    if [ "$1" = restore ]; then
      [ "${3:-}" = "replace-$PGDATABASE" ] || exit 2
      pg_restore --single-transaction --clean --if-exists --no-owner -d "$PGDATABASE" "./$2"
      psql -X -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM items' -c 'SELECT * FROM items ORDER BY id LIMIT 5'
    fi ;;
  *) exit 2 ;;
esac
