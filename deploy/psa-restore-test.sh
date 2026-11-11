#!/usr/bin/env bash
# Proves the newest NAS backup can be restored, without touching the live PSA:
# restores the database into a throwaway Postgres container, compares record counts with the
# live database, and checks the uploads and config archives open. Run:  sudo psa-restore-test
set -Eeuo pipefail
STACK=${PSA_STACK:-/srv/netevo-psa}
NAS=${PSA_BACKUP_NAS:-/mnt/psa-nas}
[ "$(id -u)" = 0 ] || { echo "Run as root: sudo psa-restore-test"; exit 1; }
# The result is shown in Settings → Backups.
RSTATUS=$STACK/uploads/.restore-test-status.json
B=""; REST=0; USERS=0; LIVE=0
rstatus() { # ok message
  local tmp; tmp=$(mktemp)
  printf '{"ok":%s,"at":"%s","message":"%s","backup":"%s","records":%s,"users":%s,"live_records":%s}\n' \
    "$1" "$(date -Is)" "${2//\"/\'}" "$(basename "${B:-none}")" "${REST:-0}" "${USERS:-0}" "${LIVE:-0}" > "$tmp"
  chmod 644 "$tmp"; mv "$tmp" "$RSTATUS"
}
trap 'rstatus false "Restore test stopped at line $LINENO"; docker rm -f psa-restore-test >/dev/null 2>&1 || true' ERR
mountpoint -q "$NAS" || mount "$NAS"
B=$(find "$NAS/daily" -mindepth 1 -maxdepth 1 -type d -name '20*' ! -name '*.part' | sort | tail -1)
[ -n "$B" ] || { echo "No backups found in $NAS/daily"; rstatus false "No backups found on the NAS"; exit 1; }
echo "Testing $B"
(cd "$B" && sha256sum -c --quiet SHA256SUMS) && echo "  checksums OK"
tar -tzf "$B/uploads.tar.gz" > /dev/null && echo "  uploads archive OK ($(tar -tzf "$B/uploads.tar.gz" | grep -vc '/$') files)"
tar -tzf "$B/config.tar.gz" | grep -qx '.env' && echo "  config archive OK (.env present)"

IMG=$(docker compose -f "$STACK/compose.yaml" config --images 2>/dev/null | grep -m1 postgres || echo postgres:18)
NAME=psa-restore-test
docker rm -f $NAME >/dev/null 2>&1 || true
trap 'docker rm -f $NAME >/dev/null 2>&1 || true' EXIT
docker run -d --name $NAME -e POSTGRES_PASSWORD=test -e POSTGRES_DB=psa -e POSTGRES_USER=psa "$IMG" >/dev/null
# The postgres image starts a temporary server to initialise, stops it, then starts the real
# one: wait for "init process complete" and then for the real server to answer.
for i in $(seq 1 90); do docker logs $NAME 2>&1 | grep -q "init process complete" && break; sleep 1; done
for i in $(seq 1 60); do docker exec $NAME psql -U psa -d psa -tAc "select 1" >/dev/null 2>&1 && break; sleep 1; done
sleep 2
docker exec -i $NAME pg_restore -U psa -d psa --no-owner < "$B/db.dump"
q() { docker exec -i "$1" psql -U psa -d psa -tAc "$2"; }
LIVE=$(docker compose -f "$STACK/compose.yaml" exec -T db psql -U psa -d psa -tAc "select count(*) from records")
REST=$(q $NAME "select count(*) from records")
USERS=$(q $NAME "select count(*) from users")
echo "  database restored: $REST records, $USERS users (live now: $LIVE records)"
echo "  per type (restored):"; q $NAME "select entity, count(*) from records group by 1 order by 2 desc limit 8" | sed 's/|/: /;s/^/    /'
[ "$REST" -gt 0 ] && [ "$USERS" -gt 0 ] || { echo "FAILED: restored database is empty"; rstatus false "Restored database is empty"; exit 1; }
rstatus true "Restored $REST records and $USERS user(s)"
echo "PASS — this backup restores."
