#!/usr/bin/env bash
# One-off set-up of nightly backups to the NAS. On netevo-psa run:
#   sudo bash /srv/netevo-psa/app/deploy/setup-nas-backup.sh <NAS address>
# e.g. sudo bash .../setup-nas-backup.sh 192.168.0.20
# It asks for the NAS account's username and password (typed here, never stored anywhere but
# /root/.psa-nas-credentials, readable by root only), mounts the "PSA" shared folder at
# /mnt/psa-nas, installs psa-backup and psa-restore-test, schedules the backup for 02:30
# every night, then runs a first backup and a restore test.
set -Eeuo pipefail
NAS_HOST=${1:-}
SHARE=${PSA_NAS_SHARE:-PSA}
MNT=/mnt/psa-nas
APP=$(cd "$(dirname "$0")/.." && pwd)
CRED=/root/.psa-nas-credentials
[ "$(id -u)" = 0 ] || { echo "Run with sudo"; exit 1; }
[ -n "$NAS_HOST" ] || { echo "Usage: sudo bash $0 <NAS IP address or name>"; exit 1; }

echo "== 1/6 Installing the SMB client"
command -v mount.cifs >/dev/null || { apt-get update -qq && apt-get install -y -qq cifs-utils; }

echo "== 2/6 NAS login for //$NAS_HOST/$SHARE"
if [ -s "$CRED" ] && [ "${2:-}" != "--new-password" ]; then
  echo "   using the saved login in $CRED (add --new-password to change it)"
else
  read -rp "   NAS username: " U
  read -rsp "   NAS password: " P; echo
  install -m 600 /dev/null "$CRED"
  printf 'username=%s\npassword=%s\n' "$U" "$P" > "$CRED"
  unset P
fi

echo "== 3/6 Mounting at $MNT"
mkdir -p "$MNT"
LINE="//$NAS_HOST/$SHARE $MNT cifs credentials=$CRED,vers=3.0,uid=0,gid=0,file_mode=0600,dir_mode=0700,_netdev,nofail 0 0"
sed -i "\#[[:space:]]$MNT[[:space:]]#d" /etc/fstab
echo "$LINE" >> /etc/fstab
systemctl daemon-reload 2>/dev/null || true
mountpoint -q "$MNT" && umount "$MNT"
mount "$MNT" || { echo "   Couldn't mount. Check the address, the share name ($SHARE), the login, and that SMB is on (DSM: Control Panel → File Services → SMB)."; exit 1; }
touch "$MNT/.write-test" && rm "$MNT/.write-test" || { echo "   Mounted but can't write: give the NAS account Read/Write on the $SHARE folder."; exit 1; }
echo "   mounted and writable"

echo "== 4/6 Installing psa-backup and psa-restore-test"
install -m 755 "$APP/deploy/psa-backup.sh" /usr/local/bin/psa-backup
install -m 755 "$APP/deploy/psa-restore-test.sh" /usr/local/bin/psa-restore-test

echo "== 5/6 Scheduling: every night at 02:30"
printf '# Nightly PSA backup to the NAS (see /usr/local/bin/psa-backup)\n30 2 * * * root /usr/local/bin/psa-backup >/dev/null 2>&1\n' > /etc/cron.d/psa-backup
chmod 644 /etc/cron.d/psa-backup

echo "== 6/6 First backup and restore test"
/usr/local/bin/psa-backup
/usr/local/bin/psa-restore-test
echo
echo "Done. Backups: //$NAS_HOST/$SHARE/daily, weekly and monthly. Log: /var/log/psa-backup.log"
