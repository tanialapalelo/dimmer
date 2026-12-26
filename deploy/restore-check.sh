#!/bin/sh
# Proves that a backup works: restores it into a separate database, counts what
# is in it and removes that database again. The live one is never touched.
#
#   deploy/restore-check.sh /var/backups/dimmer/dimmer-20270101T020000Z.dump
set -eu

file=${1:?give the backup to check}
CONTAINER=${DB_CONTAINER:-dimmer-live-db-1}
check=dimmer_restore_check

run() { docker exec -i "$CONTAINER" "$@"; }
trap 'run dropdb -U dimmer --if-exists "$check"' EXIT

run dropdb -U dimmer --if-exists "$check"
run createdb -U dimmer "$check"
run pg_restore -U dimmer -d "$check" --exit-on-error <"$file"
run psql -U dimmer -d "$check" -At -c \
	"SELECT (SELECT count(*) FROM users) || ' people, ' || (SELECT count(*) FROM goals) || ' goals, ' || (SELECT count(photo) FROM goals) || ' photos, ' || (SELECT count(*) FROM done_steps) || ' steps'"
