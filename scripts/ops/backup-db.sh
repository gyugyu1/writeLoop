#!/usr/bin/env bash
# cron/systemd에서 실행한다. BACKUP_OFFSITE_CMD는 최종 파일 경로 하나를 받는 실행 파일이다.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
source scripts/ops/db-backup-lib.sh

BACKUP_DIR="${BACKUP_DIR:-$HOME/db-backups}"
BACKUP_KEEP_COUNT="${BACKUP_KEEP_COUNT:-14}"
BACKUP_MIN_BYTES="${BACKUP_MIN_BYTES:-1024}"
check_keep_count "$BACKUP_KEEP_COUNT"
if [[ ! $BACKUP_MIN_BYTES =~ ^[1-9][0-9]{0,14}$ ]]; then
  echo "Invalid BACKUP_MIN_BYTES" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
file="$BACKUP_DIR/writeloop-daily-$(date +%Y%m%d-%H%M%S-%N).sql.gz"
tmp=$(mktemp "$BACKUP_DIR/.daily.XXXXXXXX")
trap 'rm -f -- "$tmp" "$tmp.enc"' EXIT
dump_database "$tmp" "$BACKUP_MIN_BYTES"
if [[ -n ${BACKUP_ENCRYPTION_PASSPHRASE_FILE:-} ]]; then
  file+=.enc
  openssl enc -aes-256-cbc -pbkdf2 -salt -pass stdin \
    -in "$tmp" -out "$tmp.enc" < "$BACKUP_ENCRYPTION_PASSPHRASE_FILE"
  rm -f -- "$tmp"
  mv -- "$tmp.enc" "$file"
else
  mv -- "$tmp" "$file"
fi
echo "backup: $file"
rotate_backups "$BACKUP_DIR" writeloop-daily- "$BACKUP_KEEP_COUNT" "$file"
if [[ -n ${BACKUP_OFFSITE_CMD:-} ]]; then
  "$BACKUP_OFFSITE_CMD" "$file"
fi
