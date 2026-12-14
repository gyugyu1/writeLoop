#!/usr/bin/env bash
# 운영 서버에서 GitHub Actions가 저장소를 배포 커밋으로 맞춘 뒤 호출한다.
# GHCR_USER와 GHCR_TOKEN을 환경에 설정하고 bash scripts/ops/deploy.sh <git-sha> 실행.
# CI가 빌드한 이미지만 사용하고 로그인 유지 토큰을 보존하도록 Redis는 재시작하지 않는다.
set -euo pipefail

SHA="${1:?usage: deploy.sh <git-sha>}"
SHORT_SHA="${SHA:0:7}"
REGISTRY="${WRITELOOP_REGISTRY:-ghcr.io/gyugyu1}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/db-backups}"
STATE_FILE="${STATE_FILE:-$HOME/writeloop-deployed-sha}"
DEPLOY_BACKUP_KEEP="${DEPLOY_BACKUP_KEEP:-14}"
AUTO_ROLLBACK="${AUTO_ROLLBACK:-1}"
GIT_BIN="${GIT_BIN:-git}"
CURL_BIN="${CURL_BIN:-curl}"
API_URL="${API_URL:-https://api.writeloop.kr/api/prompts}"
FRONTEND_URL="${FRONTEND_URL:-https://writeloop.kr/}"

ADMIN_URL="${ADMIN_URL:-}"
APP_SERVICES=(backend frontend admin)

cd "$(dirname "$0")/../.."
source scripts/ops/db-backup-lib.sh
docker_cmd() { "${SUDO_BIN:-sudo}" -n "${DOCKER_BIN:-docker}" "$@"; }

# 호출자가 실패를 처리하는 함수 안에서는 errexit이 적용되지 않으므로 실패를 직접 전달한다.
tag_images() {
  local service repo
  for service in "${APP_SERVICES[@]}"; do
    repo="$REGISTRY/writeloop-$service"
    docker_cmd tag "$repo:$1" "$repo:latest" || return 1
  done
}

wait_backend() {
  local start=$SECONDS logs
  while (( SECONDS - start < 180 )); do
    logs=$(docker_cmd logs --since 4m writeLoop-backend 2>&1) || break
    if [[ $logs =~ Schema-validation|APPLICATION\ FAILED\ TO\ START|Application\ run\ failed|FlywayException ]]; then
      break
    fi
    if [[ $logs == *"Started WriteLoopApplication"* ]]; then
      grep -E "baseline|Migrating|Successfully applied|Started WriteLoopApplication" <<< "$logs" | cut -c1-200
      echo "backend started after $((SECONDS - start))s"
      return 0
    fi
    sleep 3
  done
  echo "backend did not start" >&2
  docker_cmd logs --tail 80 writeLoop-backend >&2 || true
  return 1
}

wait_healthy() {
  local service=$1 health attempt
  for ((attempt=1; attempt<=30; attempt++)); do
    health=$(docker_cmd inspect -f '{{.State.Health.Status}}' "writeLoop-$service" 2>/dev/null) || health=none
    if [[ $health == healthy ]]; then
      echo "$service healthy"
      return 0
    fi
    if [[ $service == backend && ( $health == unhealthy || $health == none ) ]]; then break; fi
    if (( attempt < 30 )); then sleep 3; fi
  done
  echo "$service health is $health" >&2
  docker_cmd logs --tail 80 "writeLoop-$service" >&2 || true
  if [[ $service == backend ]]; then
    docker_cmd exec writeLoop-backend curl -sS --max-time 4 http://127.0.0.1:8080/health >&2 || true
  fi
  return 1
}

start_apps() {
  docker_cmd compose up -d --no-deps --no-build "$@" "${APP_SERVICES[@]/#/writeloop-}" &&
    wait_backend && wait_healthy backend && wait_healthy frontend && wait_healthy admin
}

check_public_url() {
  local url=$1 attempt
  # nginx 재생성 직후 443 포트가 열리기 전에 들어온 첫 요청을 흡수하도록 짧게 재시도한다.
  for ((attempt=1; attempt<=15; attempt++)); do
    if "$CURL_BIN" -fsS -o /dev/null --max-time 20 "$url"; then
      return 0
    fi
    if (( attempt < 15 )); then sleep 1; fi
  done
  return 1
}

check_public() {
  check_public_url "$API_URL" || return 1
  check_public_url "$FRONTEND_URL" || return 1
  # 관리자 도메인의 DNS와 인증서가 준비된 뒤 ADMIN_URL을 설정한다.
  [[ -z $ADMIN_URL ]] || check_public_url "$ADMIN_URL"
}

rollback() {
  local service
  if [[ $AUTO_ROLLBACK != 1 || -z $PREVIOUS_SHA || $PREVIOUS_SHA == "$SHA" ]]; then
    echo "Automatic rollback disabled or no previous release" >&2
    return 1
  fi
  if ! "$GIT_BIN" cat-file -e "$PREVIOUS_SHA^{commit}" ||
     ! "$GIT_BIN" diff --quiet "$PREVIOUS_SHA" "$SHA" -- apps/backend/src/main/resources/db/migration/; then
    echo "Flyway migrations changed or comparison failed. Skipping automatic rollback." >&2
    return 1
  fi
  for service in "${APP_SERVICES[@]}"; do
    if ! docker_cmd image inspect "$REGISTRY/writeloop-$service:$PREVIOUS_SHA" >/dev/null; then
      echo "Missing previous local image: $service" >&2
      return 1
    fi
  done
  echo "Rolling back to $PREVIOUS_SHA" >&2
  tag_images "$PREVIOUS_SHA" && start_apps --pull never --force-recreate && check_public
}

deploy_failed() {
  echo "Deployment failed: $1" >&2
  echo "DB backup before this deploy: $BACKUP" >&2
  if rollback; then
    echo "Rolled back to $PREVIOUS_SHA" >&2
  else
    echo "Manual recovery required. Check Flyway and DB compatibility before redeploying." >&2
    echo "See docs/guides/db-backup-and-restore.ko.md" >&2
  fi
  exit 1
}

check_keep_count "$DEPLOY_BACKUP_KEEP"
head_sha=$("$GIT_BIN" rev-parse --verify HEAD)
target_sha=$("$GIT_BIN" rev-parse --verify "$SHA^{commit}")
if [[ $head_sha != "$target_sha" ]]; then
  echo "repository is not at $SHA; check out the commit before running deploy.sh" >&2
  exit 1
fi
PREVIOUS_SHA=""
if [[ -e $STATE_FILE ]]; then PREVIOUS_SHA=$(cat "$STATE_FILE"); fi
echo "deploying $("$GIT_BIN" log --oneline -1) (previous: ${PREVIOUS_SHA:0:7})"

# Flyway는 백엔드가 기동할 때 실행된다. 완성된 덤프만 보관 개수에 포함한다.
umask 077
mkdir -p "$BACKUP_DIR"
BACKUP="$BACKUP_DIR/writeloop-before-deploy-${SHORT_SHA}-$(date +%Y%m%d-%H%M%S).sql.gz"
dump_tmp=$(mktemp "$BACKUP_DIR/.deploy.XXXXXXXX")
trap 'rm -f -- "$dump_tmp"' EXIT
dump_database "$dump_tmp" 1
mv -- "$dump_tmp" "$BACKUP"
echo "backup: $BACKUP"
rotate_backups "$BACKUP_DIR" writeloop-before-deploy- "$DEPLOY_BACKUP_KEEP" "$BACKUP"
umask 022

echo "$GHCR_TOKEN" | docker_cmd login ghcr.io -u "$GHCR_USER" --password-stdin >/dev/null
trap 'docker_cmd logout ghcr.io >/dev/null 2>&1 || true' EXIT
for service in "${APP_SERVICES[@]}"; do
  docker_cmd pull -q "$REGISTRY/writeloop-$service:$SHA"
done
tag_images "$SHA"
start_apps || deploy_failed "container startup or health check"

# bind mount한 설정 파일이 바뀌었으면 nginx를 재생성해 다시 읽게 한다.
nginx_args=()
if [[ -z $PREVIOUS_SHA ]] || ! "$GIT_BIN" cat-file -e "$PREVIOUS_SHA^{commit}" 2>/dev/null ||
   ! "$GIT_BIN" diff --quiet "$PREVIOUS_SHA" "$SHA" -- infra/nginx; then
  nginx_args+=(--force-recreate)
fi
docker_cmd compose up -d --no-deps "${nginx_args[@]}" writeloop-nginx || deploy_failed "nginx"
check_public || deploy_failed "public URL check"

# 검사 대상 주소가 모두 응답한 뒤 같은 디렉터리에서 원자적으로 교체한다.
state_tmp=$(mktemp "$STATE_FILE.XXXXXXXX")
trap 'rm -f -- "$state_tmp"; docker_cmd logout ghcr.io >/dev/null 2>&1 || true' EXIT
printf '%s\n' "$SHA" > "$state_tmp"
mv -f -- "$state_tmp" "$STATE_FILE"

# 이번·직전 커밋 이미지만 남긴다. 더 예전 커밋은 GHCR에서 다시 받는다.
for service in "${APP_SERVICES[@]}"; do
  repo="$REGISTRY/writeloop-$service"
  for tag in $(docker_cmd images "$repo" --format '{{.Tag}}'); do
    case "$tag" in
      latest | "<none>" | "$SHA" | "$PREVIOUS_SHA") continue ;;
    esac
    docker_cmd rmi "$repo:$tag" >/dev/null || true
  done
done
docker_cmd image prune -f >/dev/null || true
echo "deploy complete: $SHORT_SHA"
