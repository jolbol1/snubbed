#!/bin/sh
set -eu
umask 077
cd /var/lib/snubbed-backups
sqlite3 -readonly /var/lib/snubbed/attempts.sqlite '.timeout 5000' '.backup incoming.sqlite'
test "$(sqlite3 incoming.sqlite 'PRAGMA journal_mode=DELETE')" = delete
test "$(sqlite3 -readonly incoming.sqlite 'PRAGMA quick_check')" = ok
mv -f incoming.sqlite "attempts-$(date -u +%u).sqlite"
