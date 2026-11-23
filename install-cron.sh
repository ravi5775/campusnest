#!/usr/bin/env bash
# Installs the CampusNest backup cron jobs for the current user.
#   chmod +x install-cron.sh && ./install-cron.sh
# Safe to run again: it replaces its own block and leaves other cron lines alone.
# Remove with:  ./install-cron.sh --remove
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NODE_BIN="$(command -v node || true)"
FLOCK_BIN="$(command -v flock || true)"

[ -z "$NODE_BIN" ] && { echo "node not found in PATH"; exit 1; }
[ -z "$FLOCK_BIN" ] && { echo "flock not found (install util-linux)"; exit 1; }

mkdir -p "$APP_DIR/logs" "$APP_DIR/backups"

BEGIN="# >>> campusnest-backup >>>"
END="# <<< campusnest-backup <<<"

# current crontab without our old block
CURRENT="$(crontab -l 2>/dev/null | sed "/$BEGIN/,/$END/d" || true)"

if [ "${1:-}" = "--remove" ]; then
  printf '%s\n' "$CURRENT" | crontab -
  echo "CampusNest cron jobs removed."
  exit 0
fi

BLOCK="$BEGIN
CRON_TZ=Asia/Kolkata
# Daily backup + email report to admin at 01:31 AM
31 1 * * * cd $APP_DIR && $FLOCK_BIN -n /tmp/campusnest-backup.lock $NODE_BIN backup.js >> logs/backup.log 2>&1
# Backup only (no email) every 6 hours
0 */6 * * * cd $APP_DIR && $FLOCK_BIN -n /tmp/campusnest-backup.lock $NODE_BIN backup.js --no-mail >> logs/backup.log 2>&1
$END"

printf '%s\n%s\n' "$CURRENT" "$BLOCK" | crontab -
echo "Installed. Current crontab:"
crontab -l
echo
echo "Test now with:  cd $APP_DIR && node backup.js"
echo "Watch logs:     tail -f $APP_DIR/logs/backup.log"

