#!/usr/bin/env bash
# deploy.sh와 backup-db.sh에서 set -euo pipefail, umask 077로 호출한다.
check_keep_count() {
  if [[ ! $1 =~ ^[1-9][0-9]{0,8}$ ]]; then
    echo "Invalid backup retention count: $1" >&2
    return 1
  fi
}

dump_database() {
  local target=$1 min_bytes=$2
  bash "${PROD_DB_SCRIPT:-scripts/ops/prod-db.sh}" mysqldump \
    --single-transaction --routines --triggers --set-gtid-purged=OFF \
    --no-tablespaces --column-statistics=0 writeloop 2> >(grep -v "Using a password" >&2) |
    gzip > "$target"
  gzip -t "$target"
  if (( $(wc -c < "$target") < min_bytes )) ||
      ! gzip -dc "$target" | tail -1 | grep -q "Dump completed"; then
    echo "DB backup is too small or incomplete: $target" >&2
    return 1
  fi
}

# 배포 덤프와 정기 덤프는 따로 센다. SHA가 앞에 붙는 배포 덤프도 수정 시각으로 정렬한다.
rotate_backups() {
  local dir=$1 prefix=$2 keep=$3 current=$4 entry file
  find "$dir" -maxdepth 1 -type f \( -name "$prefix*.sql.gz" -o -name "$prefix*.sql.gz.enc" \) \
    -printf '%T@ %p\0' | sort -zrn |
    while IFS= read -r -d '' entry; do
      file=${entry#* }
      [[ ${file##*/} != "${current##*/}" ]] || continue
      if (( keep > 1 )); then
        keep=$((keep - 1))
      else
        rm -f -- "$file"
      fi
    done
}
