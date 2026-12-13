#!/bin/sh
set -eu
umask 077
cd /var/lib/snubbed-backups
db=/var/lib/snubbed/attempts.sqlite
dir=$(mktemp -d .backup.XXXXXXXX)
trap 'rm -f "$dir"/copy.sqlite*; rmdir "$dir"' EXIT
sqlite3 -readonly "$db" '.timeout 5000' ".backup $dir/copy.sqlite"
test "$(sqlite3 "$dir/copy.sqlite" 'PRAGMA journal_mode=DELETE')" = delete
test "$(sqlite3 -readonly "$dir/copy.sqlite" 'PRAGMA integrity_check')" = ok
mv -f "$dir/copy.sqlite" "attempts-$(date -u +%u).sqlite"
# Expire identifiers after the one-year cookie lifetime. Keep aggregate results.
sqlite3 "$db" '.timeout 5000' "DELETE FROM browsers WHERE visited < date('now', '-366 days');
  UPDATE attempts SET touched=unixepoch() WHERE touched IS NULL;
  DELETE FROM attempts WHERE touched < unixepoch('now','-400 days');"
if [ -n "${BACKUP_HEARTBEAT:-}" ]; then
  printf 'url = "%s"\n' "$BACKUP_HEARTBEAT" | curl --config - --fail --silent --max-time 10 -o /dev/null
fi
