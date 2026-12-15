#!/usr/bin/env bash
# 임시 저장소와 가짜 명령으로만 배포·백업을 실행한다. bash scripts/dev/tests/ops.test.sh
set -euo pipefail
root=$(cd "$(dirname "$0")/../../.." && pwd -P)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/scripts/ops"
cp "$root"/scripts/ops/{deploy,backup-db,db-backup-lib}.sh "$tmp/scripts/ops/"
cd "$tmp"
export HOME="$tmp" PATH="$tmp/bin:$PATH" PROD_DB_SCRIPT="$tmp/bin/prod-db.sh"
export GHCR_USER=test GHCR_TOKEN=dummy WRITELOOP_REGISTRY=example.invalid
export BACKUP_DIR="$tmp/db backups" STATE_FILE="$tmp/state" DEPLOY_BACKUP_KEEP=2 BACKUP_KEEP_COUNT=2
export API_URL=https://api.invalid FRONTEND_URL=https://web.invalid
export LOG="$tmp/events" OLD=1111111 NEW=2222222
DEFAULT_ADMIN_URL=https://writeloop.kr/admin/
unset ADMIN_URL DOCKER_BIN CURL_BIN SUDO_BIN GIT_BIN AUTO_ROLLBACK BACKUP_OFFSITE_CMD BACKUP_ENCRYPTION_PASSPHRASE_FILE
mkdir "$BACKUP_DIR"
fail() { echo "FAIL $*" >&2; cat output "$LOG" >&2; exit 1; }
trap 'fail "line $LINENO"' ERR

cat > bin/prod-db.sh <<'EOF'
#!/usr/bin/env bash
[[ $* == "mysqldump --single-transaction --routines --triggers "*" writeloop" ]] || exit 2
for ((i=0; i<800; ++i)); do echo "INSERT INTO t VALUES ($i);"; done
[[ ${BAD_DUMP:-} == incomplete ]] || echo "-- Dump completed on test"
[[ ${BAD_DUMP:-} != failed ]]
EOF
cat > bin/sudo <<'EOF'
#!/usr/bin/env bash
[[ $1 == -n && $2 == docker ]] || exit 2
shift
exec "$@"
EOF
cat > bin/git <<'EOF'
#!/usr/bin/env bash
case "$1" in
  rev-parse | log) echo "$NEW" ;;
  cat-file) [[ $3 == "$OLD^{commit}" ]] ;;
  diff)
    [[ $3 == "$OLD" && $4 == "$NEW" ]] || exit 2
    case "$6" in
      infra/nginx) exit 0 ;;
      apps/backend/src/main/resources/db/migration/) exit "${MIGRATION_DIFF:-0}" ;;
      *) exit 2 ;;
    esac ;;
  *) exit 2 ;;
esac
EOF
cat > bin/docker <<'EOF'
#!/usr/bin/env bash
state=$(<"$STATE_FILE")
echo "$state docker $*" >> "$LOG"
case "$1" in
  login) read -r _ ;;
  tag) echo "${2##*:}" > "$HOME/version" ;;
  logs) echo "Started WriteLoopApplication" ;;
  inspect)
    version=$(<"$HOME/version")
    echo "$version health $4" >> "$LOG"
    if [[ $version == "$NEW" && $4 == "writeLoop-${FAIL_SERVICE:-}" ]]; then
      echo unhealthy
    else
      echo healthy
    fi ;;
  images) printf '%s\n' latest "$OLD" "$NEW" obsolete ;;
  image) [[ $2 != inspect || $3 != *"/writeloop-${MISSING_IMAGE:-}:$OLD" ]] ;;
  compose) [[ ${!#} != writeloop-nginx || -z ${FAIL_NGINX:-} ]] ;;
  pull | rmi | logout | exec) ;;
  *) exit 2 ;;
esac
EOF
cat > bin/curl <<'EOF'
#!/usr/bin/env bash
echo "$(<"$STATE_FILE") curl ${!#}" >> "$LOG"
if [[ -n ${FAIL_URL_RETRIES:-} && $(<"$HOME/version") == "$NEW" && ${!#} == "${FAIL_URL:-}" ]]; then
  count=0
  [[ -e "$HOME/curl-fails" ]] && count=$(<"$HOME/curl-fails")
  if (( count < FAIL_URL_RETRIES )); then
    echo $((count + 1)) > "$HOME/curl-fails"
    exit 7
  fi
  exit 0
fi
[[ $(<"$HOME/version") != "$NEW" || ${!#} != "${FAIL_URL:-}" ]]
EOF
cat > bin/mv <<'EOF'
#!/usr/bin/env bash
if [[ ${!#} == "$STATE_FILE" ]]; then
  src=${@: -2:1}
  [[ $src == "$STATE_FILE".* && $(<"$src") == "$NEW" ]] || exit 2
  echo "publish state" >> "$LOG"
  [[ -z ${FAIL_STATE:-} ]] || exit 1
fi
exec /usr/bin/mv "$@"
EOF
cat > bin/upload <<'EOF'
#!/usr/bin/env bash
[[ $# == 1 && -s $1 ]] || exit 2
echo "$1" > "$HOME/uploaded"
exit "${UPLOAD_EXIT:-0}"
EOF
printf '#!/usr/bin/env bash\nexit 0\n' > bin/sleep
chmod +x bin/*
for cmd in docker sudo curl git prod-db.sh sleep upload; do
  [[ $(command -v "$cmd") == "$tmp/bin/$cmd" ]] || exit 2
done

deploy() {
  echo "$OLD" > "$STATE_FILE"
  : > "$LOG"
  local rc=0
  bash scripts/ops/deploy.sh "$NEW" > output 2>&1 || rc=$?
  [[ $rc == "$1" ]] || fail "deploy exit $rc (expected $1)"
  if (( rc )); then
    [[ $(<"$STATE_FILE") == "$OLD" ]]
    ! grep -Eq 'docker (rmi|image prune)' "$LOG" || fail "cleanup after failure"
  fi
}
seed() {
  touch -t 202001010000 "$BACKUP_DIR/$1-old.sql.gz"
  touch -t 202101010000 "$BACKUP_DIR/$1-newer.sql.gz"
}
seed writeloop-before-deploy
seed writeloop-daily
deploy 0
[[ $(<"$STATE_FILE") == "$NEW" ]]
grep -Fq "compose up -d --no-deps writeloop-nginx" "$LOG"
[[ $(grep ' curl ' "$LOG") == "$OLD curl $API_URL"$'\n'"$OLD curl $FRONTEND_URL"$'\n'"$OLD curl $DEFAULT_ADMIN_URL" ]]
grep -Fq "$NEW docker image prune" "$LOG"
grep -qx 'publish state' "$LOG"
grep -Fq 'compose up -d --no-deps --no-build writeloop-backend writeloop-frontend writeloop-admin' "$LOG"
for service in backend frontend admin; do
  repo="$WRITELOOP_REGISTRY/writeloop-$service"
  grep -Fqx "$OLD docker pull -q $repo:$NEW" "$LOG"
  grep -Fqx "$OLD docker tag $repo:$NEW $repo:latest" "$LOG"
  grep -Fqx "$NEW health writeLoop-$service" "$LOG"
  grep -Fqx "$NEW docker rmi $repo:obsolete" "$LOG"
done
[[ $(grep -c 'docker rmi' "$LOG") == 3 ]]
[[ ! -e "$BACKUP_DIR/writeloop-before-deploy-old.sql.gz" && -e "$BACKUP_DIR/writeloop-before-deploy-newer.sql.gz" ]]
[[ -e "$BACKUP_DIR/writeloop-daily-old.sql.gz" ]]
echo "ok deploy success and rotation"
rm -f "$HOME/curl-fails"
ADMIN_URL="" FAIL_URL=$API_URL FAIL_URL_RETRIES=2 deploy 0
[[ $(<"$STATE_FILE") == "$NEW" ]]
[[ $(grep -c "$OLD curl $API_URL" "$LOG") == 3 ]]
[[ $(grep -c "$OLD curl $FRONTEND_URL" "$LOG") == 1 ]]
[[ $(grep -Fxc "$OLD curl $DEFAULT_ADMIN_URL" "$LOG") == 1 ]]
[[ $(grep -c ' curl ' "$LOG") == 5 ]]
echo "ok transient public check recovers after nginx restart"
FAIL_STATE=1 deploy 1
if compgen -G "$STATE_FILE.*" >/dev/null; then fail "state temp file leaked"; fi
echo "ok failed atomic rename preserves previous SHA"

rolled_back() {
  grep -Fq "Rolled back to $OLD" output
  local service repo
  grep -Fq -- '--pull never --force-recreate writeloop-backend writeloop-frontend writeloop-admin' "$LOG"
  for service in backend frontend admin; do
    repo="$WRITELOOP_REGISTRY/writeloop-$service"
    grep -Fq "docker image inspect $repo:$OLD" "$LOG"
    grep -Fq "docker tag $repo:$OLD $repo:latest" "$LOG"
    grep -Fq "$OLD health writeLoop-$service" "$LOG"
  done
}
FAIL_SERVICE=admin deploy 1
[[ $(grep -c "$NEW health writeLoop-admin" "$LOG") == 30 ]]
grep -Fq "logs --tail 80 writeLoop-admin" "$LOG"
rolled_back
echo "ok admin timeout and rollback"
FAIL_SERVICE=frontend deploy 1
[[ $(grep -c "$NEW health writeLoop-frontend" "$LOG") == 30 ]]
grep -Fq "logs --tail 80 writeLoop-frontend" "$LOG"
rolled_back
echo "ok frontend timeout and rollback"
FAIL_SERVICE=backend deploy 1
rolled_back
echo "ok backend failure and rollback"
for url in "$API_URL" "$FRONTEND_URL" "$DEFAULT_ADMIN_URL"; do
  FAIL_URL=$url deploy 1
  rolled_back
  grep -Fqx "$OLD curl $DEFAULT_ADMIN_URL" "$LOG"
  echo "ok failed public check $url"
done
export ADMIN_URL=https://admin.invalid
deploy 0
[[ $(grep ' curl ' "$LOG") == "$OLD curl $API_URL"$'\n'"$OLD curl $FRONTEND_URL"$'\n'"$OLD curl $ADMIN_URL" ]]
FAIL_URL=$ADMIN_URL deploy 1
rolled_back
[[ $(grep -Fxc "$OLD curl $ADMIN_URL" "$LOG") == 16 ]]
unset ADMIN_URL
echo "ok configured admin URL checked on deploy and rollback"
FAIL_NGINX=1 deploy 1
rolled_back
echo "ok nginx failure and rollback"

skipped() {
  ! grep -q "docker tag .*:$OLD " "$LOG" || fail "unexpected rollback"
  grep -Fq 'Manual recovery' output
}
MIGRATION_DIFF=1 FAIL_URL=$API_URL deploy 1
skipped
grep -Fq 'Flyway' output
backup=$(sed -n 's/^DB backup before this deploy: //p' output)
gzip -t "$backup"
echo "ok migration blocks rollback and prints backup path"
MIGRATION_DIFF=2 FAIL_URL=$API_URL deploy 1
skipped
for service in frontend admin; do
  MISSING_IMAGE=$service FAIL_URL=$API_URL deploy 1
  skipped
  grep -Fq "Missing previous local image: $service" output
done
AUTO_ROLLBACK=0 FAIL_URL=$API_URL deploy 1
skipped
backup=$(sed -n 's/^DB backup before this deploy: //p' output)
echo "ok unknown migration state, missing image, disabled rollback"

daily() { bash scripts/ops/backup-db.sh > output 2>&1; }
export BACKUP_MIN_BYTES=1024 BACKUP_OFFSITE_CMD=upload
daily || fail "daily backup"
plain=$(<uploaded)
[[ $plain == "$BACKUP_DIR"/writeloop-daily-*.sql.gz ]]
gzip -t "$plain"
gzip -dc "$plain" | tail -1 | grep -Fq 'Dump completed'
[[ ! -e "$BACKUP_DIR/writeloop-daily-old.sql.gz" && -e "$BACKUP_DIR/writeloop-daily-newer.sql.gz" && -f $backup ]]
echo "ok daily dump, rotation and offsite hook"

for mode in incomplete failed; do
  if BAD_DUMP=$mode daily; then fail "accepted $mode dump"; fi
done
if BACKUP_MIN_BYTES=999999 daily; then fail "accepted tiny dump"; fi
if BACKUP_KEEP_COUNT=0 daily; then fail "accepted zero retention"; fi
[[ $(<uploaded) == "$plain" && -f $plain ]]
[[ $(find "$BACKUP_DIR" -name '*daily*' | wc -l) == 2 ]]
echo "ok invalid dumps and retention rejected"

printf 'test-only\n' > key
BACKUP_ENCRYPTION_PASSPHRASE_FILE="$tmp/key" daily || fail "encrypted backup"
encrypted=$(<uploaded)
[[ $encrypted == *.sql.gz.enc && ! -e ${encrypted%.enc} ]]
openssl enc -d -aes-256-cbc -pbkdf2 -pass file:key -in "$encrypted" | gzip -t
[[ $(find "$BACKUP_DIR" -name '*daily*' | wc -l) == 2 && -f $plain ]]
echo "ok encryption and mixed retention"
if UPLOAD_EXIT=1 daily; then fail "upload failure ignored"; fi
[[ -s $(<uploaded) ]]
echo "ok upload failure leaves local backup"
