#!/bin/sh
# Saves the whole database, photos included, and removes copies older than
# KEEP_DAYS. The privacy page promises at most 30 days, so never raise it above.
#
#   BACKUP_DIR=/var/backups/dimmer deploy/backup.sh
#
# BACKUP_REMOTE (optional) is an rclone path. A backup on the same server is
# lost together with that server, so set it.
set -eu
umask 077

DIR=${BACKUP_DIR:-/var/backups/dimmer}
CONTAINER=${DB_CONTAINER:-dimmer-live-db-1}
DATABASE=${DB_NAME:-dimmer}
KEEP_DAYS=${KEEP_DAYS:-14}

mkdir -p "$DIR"
file="$DIR/dimmer-$(date -u +%Y%m%dT%H%M%SZ).dump"
trap 'rm -f "$file.part"' EXIT

# A full disk would stop everything else on the server too.
need=$(docker exec "$CONTAINER" psql -U dimmer -d "$DATABASE" -Atc "SELECT pg_database_size(current_database()) / 1024 + 1048576")
free=$(df -Pk "$DIR" | awk 'NR == 2 { print $4 }')
if [ "$free" -lt "$need" ]; then
	echo "no backup made: $free kB free in $DIR, $need kB needed" >&2
	exit 1
fi

docker exec "$CONTAINER" pg_dump -U dimmer -d "$DATABASE" -Fc >"$file.part"
# A copy that can't be read is no copy.
docker exec -i "$CONTAINER" pg_restore --list <"$file.part" >/dev/null
mv "$file.part" "$file"

# Only after a new one was saved, so a broken backup never removes the last good one.
find "$DIR" -maxdepth 1 -name 'dimmer-*.dump' -mtime +"$KEEP_DAYS" -delete
if [ -n "${BACKUP_REMOTE:-}" ]; then
	rclone copy "$file" "$BACKUP_REMOTE"
	rclone delete --min-age "${KEEP_DAYS}d" --include 'dimmer-*.dump' "$BACKUP_REMOTE"
fi
echo "saved $file"
