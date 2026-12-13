#!/bin/sh
set -eu
umask 077
cd /var/lib/snubbed-backups
db=/var/lib/snubbed/attempts.sqlite
dir=$(mktemp -d .backup.XXXXXXXX)
trap 'rm -f "$dir"/copy.sqlite*; rmdir "$dir"' EXIT
# Pin a WAL snapshot so a continuous stream of turns cannot restart the copy.
sqlite3 -readonly "$db" '.timeout 5000' 'BEGIN; SELECT 1 FROM sqlite_master LIMIT 1;' \
  ".backup $dir/copy.sqlite" 'ROLLBACK;' >/dev/null
test "$(sqlite3 "$dir/copy.sqlite" 'PRAGMA journal_mode=DELETE')" = delete
test "$(sqlite3 -readonly "$dir/copy.sqlite" 'PRAGMA integrity_check')" = ok
mv -f "$dir/copy.sqlite" "attempts-$(date -u +%u).sqlite"
# Expire identifiers after the one-year cookie lifetime. Keep aggregate results.
expire() {
  while :; do
    changed=$(sqlite3 "$db" '.timeout 5000' "DELETE FROM $1 WHERE $2 IN
      (SELECT $2 FROM $1 WHERE $3 LIMIT 250); SELECT changes();")
    test "$changed" = 250 || break
    sleep 0.02
  done
}
expire browsers id "visited < date('now', '-366 days')"
expire attempts id "touched < unixepoch('now','-400 days')"
expire cancelled id 'expires < unixepoch()'
expire receipts id 'expires < unixepoch()'
expire audience digest "day < date('now','-1 day')"
if [ -n "${BACKUP_HEARTBEAT:-}" ]; then
  printf 'url = "%s"\n' "$BACKUP_HEARTBEAT" | curl --config - --fail --silent --max-time 10 -o /dev/null
fi
