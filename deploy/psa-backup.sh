#!/usr/bin/env bash
# Nightly backup of the Netevo PSA to the NAS (Netevo-RS001, shared folder "PSA").
# Installed as /usr/local/bin/psa-backup and run by /etc/cron.d/psa-backup at 02:30.
# Run it by hand with:  sudo psa-backup
#
# Each backup is one folder, e.g. daily/2026-11-12_0230/, holding:
#   db.dump          the whole database (pg_dump custom format; restore with pg_restore)
#   uploads.tar.gz   uploaded files (attachments, logos, PDFs)
#   config.tar.gz    .env, compose.yaml, Caddyfile and Caddy's certificates
#   SHA256SUMS       checksums, re-checked after copying to the NAS
# Kept: 14 daily, 8 weekly (Sundays), 12 monthly (the 1st). The last 3 also stay on this server
# in /srv/netevo-psa/backups. The result is written to uploads/.backup-status.json, which the
# PSA shows in Settings → Backups and on the dashboard if a backup fails or is missing.
set -Eeuo pipefail

STACK=${PSA_STACK:-/srv/netevo-psa}
NAS=${PSA_BACKUP_NAS:-/mnt/psa-nas}
LOCAL=$STACK/backups
KEEP_DAILY=14 KEEP_WEEKLY=8 KEEP_MONTHLY=12 KEEP_LOCAL=3
STAMP=$(date +%F_%H%M)
STATUS=$STACK/uploads/.backup-status.json
LOG=/var/log/psa-backup.log

[ "$(id -u)" = 0 ] || { echo "Run as root: sudo psa-backup"; exit 1; }
exec > >(tee -a "$LOG") 2>&1
echo "=== $(date -Is) backup $STAMP"

list_json() { # folder → [{"name":..,"size_mb":..}, ...] newest first
  local first=1 d s
  printf '['
  if [ -d "$1" ]; then
    while read -r d; do
      [ -n "$d" ] || continue
      s=$(du -sm "$d" 2>/dev/null | cut -f1)
      [ $first = 1 ] || printf ','; first=0
      printf '{"name":"%s","size_mb":%s}' "$(basename "$d")" "${s:-0}"
    done < <(find "$1" -mindepth 1 -maxdepth 1 -type d -name '20*' ! -name '*.part' 2>/dev/null | sort -r)
  fi
  printf ']'
}
status() { # ok message size_mb — also lists what's stored on the NAS, for Settings → Backups
  local tmp stored='null' src=''
  tmp=$(mktemp)
  if [ -n "${PSA_BACKUP_SKIP_MOUNT:-}" ] || mountpoint -q "$NAS"; then
    stored="{\"daily\":$(list_json "$NAS/daily"),\"weekly\":$(list_json "$NAS/weekly"),\"monthly\":$(list_json "$NAS/monthly")}"
    src=$(findmnt -no SOURCE "$NAS" 2>/dev/null || echo "$NAS")
  fi
  printf '{"ok":%s,"at":"%s","message":"%s","size_mb":%s,"name":"%s","nas":"%s","keep":{"daily":%s,"weekly":%s,"monthly":%s},"stored":%s}\n' \
    "$1" "$(date -Is)" "${2//\"/\'}" "${3:-0}" "$STAMP" "$src" "$KEEP_DAILY" "$KEEP_WEEKLY" "$KEEP_MONTHLY" "$stored" > "$tmp"
  chmod 644 "$tmp"; mv "$tmp" "$STATUS"
}
fail() { echo "FAILED: $1"; status false "$1"; exit 1; }
trap 'fail "Backup stopped at line $LINENO (see /var/log/psa-backup.log)"' ERR

dc() { docker compose -f "$STACK/compose.yaml" "$@"; }

# 1. The NAS share must be mounted (see /etc/fstab).
if [ -z "${PSA_BACKUP_SKIP_MOUNT:-}" ]; then   # (skip only for testing into a plain folder)
  mountpoint -q "$NAS" || mount "$NAS" 2>/dev/null || true
  mountpoint -q "$NAS" || fail "NAS share not mounted at $NAS (is Netevo-RS001 on and reachable?)"
fi
touch "$NAS/.write-test" 2>/dev/null && rm -f "$NAS/.write-test" || fail "Can't write to the NAS share $NAS"

# 2. Make the backup locally.
WORK=$LOCAL/$STAMP
mkdir -p "$WORK"; chmod 700 "$LOCAL"
dc exec -T db pg_dump -U psa -d psa -Fc > "$WORK/db.dump"
[ -s "$WORK/db.dump" ] || fail "Database dump is empty"
dc exec -T db pg_restore --list < "$WORK/db.dump" > /dev/null || fail "Database dump can't be read back"
tar -C "$STACK" --exclude='uploads/.backup-status.json' -czf "$WORK/uploads.tar.gz" uploads
cfg=(.env compose.yaml Caddyfile); [ -d "$STACK/caddy/data" ] && cfg+=(caddy/data)
tar -C "$STACK" -czf "$WORK/config.tar.gz" "${cfg[@]}"
(cd "$WORK" && sha256sum db.dump uploads.tar.gz config.tar.gz > SHA256SUMS)
chmod 600 "$WORK"/*

# 3. Copy to the NAS and check the copy.
copy_to() { # folder
  mkdir -p "$NAS/$1"
  rm -rf "$NAS/$1/$STAMP.part"; cp -r "$WORK" "$NAS/$1/$STAMP.part"
  (cd "$NAS/$1/$STAMP.part" && sha256sum -c --quiet SHA256SUMS) || fail "Copy on the NAS ($1) doesn't match"
  rm -rf "${NAS:?}/$1/$STAMP"; mv "$NAS/$1/$STAMP.part" "$NAS/$1/$STAMP"
}
copy_to daily
[ "$(date +%u)" = 7 ] && copy_to weekly
[ "$(date +%d)" = 01 ] && copy_to monthly

# 4. Keep the newest N of each.
prune() { # dir keep
  [ -d "$1" ] || return 0
  find "$1" -mindepth 1 -maxdepth 1 -type d -name '20*' ! -name '*.part' | sort | head -n -"$2" | while read -r d; do rm -rf "$d"; done
}
prune "$NAS/daily" $KEEP_DAILY; prune "$NAS/weekly" $KEEP_WEEKLY; prune "$NAS/monthly" $KEEP_MONTHLY; prune "$LOCAL" $KEEP_LOCAL

SIZE=$(du -sm "$WORK" | cut -f1)
status true "Backed up to the NAS (daily/$STAMP)" "$SIZE"
echo "OK  ${SIZE} MB → $NAS/daily/$STAMP"
