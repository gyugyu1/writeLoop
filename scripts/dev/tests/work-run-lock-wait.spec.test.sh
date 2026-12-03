#!/usr/bin/env bash
# [spec] work.sh run의 Jest 워커 상한(WORK_JEST_MAX_WORKERS)과 잠금 대기(WORK_LOCK_WAIT_SEC, WORK_LOCK_POLL_SEC) 테스트.
# 임시 폴더에 가짜 공개·비공개 저장소를 만들고 WORK_ROOT=<가짜 저장소>로 work.sh를 부른다(진짜 저장소의 잠금과 겹치지 않는다).
# PATH 맨 앞에 가짜 npm·npm.cmd를 두고, 진짜 docker가 있는 PATH 폴더는 뺀다. 진짜 저장소, private/, .env는 건드리지 않는다.
#
#   bash scripts/dev/tests/work-run-lock-wait.spec.test.sh
#
# 하나라도 실패하면 종료 코드가 1이다.
set -u

HERE=$(cd "$(dirname "$0")" && pwd -P)
WORK_SH="$HERE/../work.sh"
TMP=$(mktemp -d)
HOLDER_PID=""
cleanup() { [ -n "$HOLDER_PID" ] && kill "$HOLDER_PID" 2> /dev/null; rm -rf "$TMP"; }
trap cleanup EXIT
PASS=0
FAIL=0

ok() { PASS=$((PASS + 1)); echo "ok   $1"; }
bad() { FAIL=$((FAIL + 1)); echo "FAIL $1"; [ -n "${2:-}" ] && printf '     %s\n' "$2"; }
expect() { if [ "$2" = 0 ]; then ok "$1"; else bad "$1" "${3:-}"; fi; }

g() { git -c user.name=test -c user.email=test@example.com -c commit.gpgsign=false -c core.autocrlf=false "$@"; }

SAFE_PATH=""
IFS=: read -r -a PATH_DIRS <<< "$PATH"
for d in "${PATH_DIRS[@]}"; do
  [ -n "$d" ] || continue
  if [ -e "$d/docker" ] || [ -e "$d/docker.exe" ]; then continue; fi
  SAFE_PATH="${SAFE_PATH:+$SAFE_PATH:}$d"
done
if PATH="$SAFE_PATH" command -v docker > /dev/null 2>&1; then
  echo "FAIL setup: a real docker is still on the test PATH; refusing to run"
  exit 1
fi

IS_WINDOWS=0
case "$(uname -s)" in MINGW* | MSYS* | CYGWIN*) IS_WINDOWS=1 ;; esac

# ---------------------------------------------------------------- 가짜 npm(PATH)
BIN="$TMP/bin"
mkdir -p "$BIN"
cat > "$BIN/npm-fake.sh" << 'EOF'
#!/usr/bin/env bash
shift
echo "args=$*" >> "$QA_LOG/npm.log"
echo "FAKE-NPM-OUT args=$*"
exit 0
EOF
printf '#!/usr/bin/env bash\nexec bash "$(dirname "$0")/npm-fake.sh" npm "$@"\n' > "$BIN/npm"
BASH_W=$(cygpath -w "$(command -v bash)" 2> /dev/null || command -v bash)
printf '@"%s" "%%~dp0npm-fake.sh" npm.cmd %%*\r\n@exit /b %%ERRORLEVEL%%\r\n' "$BASH_W" > "$BIN/npm.cmd"
chmod +x "$BIN/npm-fake.sh" "$BIN/npm" "$BIN/npm.cmd"

# ---------------------------------------------------------------- 가짜 저장소
R="$TMP/repo"
put() { mkdir -p "$(dirname "$R/$1")"; printf '%s\n' "$2" > "$R/$1"; }
mkdir -p "$R"
g -C "$R" init -q -b main
printf '/private/\n' > "$R/.gitignore"
put apps/backend/gradlew '#!/usr/bin/env bash
exit 0'
put scripts/dev/ensure-docker.sh '#!/usr/bin/env bash
echo "docker: already running"'
put apps/mobile/src/app/a.tsx '// a'
put apps/mobile/package.json '{}'
g -C "$R" add -A && g -C "$R" commit -q -m base
mkdir -p "$R/private/work"
g -C "$R/private" init -q -b main
echo readme > "$R/private/README.md"
g -C "$R/private" add -A && g -C "$R/private" commit -q -m base
LOCK="$R/.git/work-run.lock"

L=""
D=""
OUT=""
ERR=""
RC=""
SUM=""
scenario() {
  local out
  L="$TMP/log-$1"
  mkdir -p "$L"
  out=$(cd "$R" && WORK_ROOT="$R" bash "$WORK_SH" new "$1" 2>&1) || bad "$1: (준비) work.sh new 실패" "$out"
  D="$R/$out"
}
# wsh [VAR=값]... -- <work.sh 인자>. 표준 출력은 OUT, 표준 오류는 ERR, 종료 코드는 RC.
wsh() {
  local envs=()
  while [ $# -gt 0 ] && [ "$1" != -- ]; do envs+=("$1"); shift; done
  [ "${1:-}" = -- ] && shift
  OUT=$(cd "$R" && env WORK_ROOT="$R" QA_LOG="$L" PATH="$BIN:$SAFE_PATH" "${envs[@]}" bash "$WORK_SH" "$@" 2> "$L/err.txt")
  RC=$?
  ERR=$(cat "$L/err.txt")
}
latest_runner() { ls -d "$D"/[0-9][0-9]-runner-*/ 2> /dev/null | sort | tail -1 | sed 's|/$||'; }
flat() { cat "$1" 2> /dev/null | tr '\n' '|'; }
show() { echo "rc=$RC out=$OUT err=$ERR npm=$(flat "$L/npm.log")"; }
# 살아 있는 프로세스(잠금 주인 흉내) 시작/종료
hold_lock() {
  sleep 120 &
  HOLDER_PID=$!
  mkdir "$LOCK" && echo "$HOLDER_PID" > "$LOCK/pid"
}
release_lock() {
  [ -n "$HOLDER_PID" ] && kill "$HOLDER_PID" 2> /dev/null
  HOLDER_PID=""
  rm -rf "$LOCK"
}

# ================================================================ J. Jest 워커 상한
scenario j1
wsh -- run "$D" --name impl --only mobile-test
F="$(latest_runner)/mobile-test.txt"
expect "J1: 기본값은 --maxWorkers=4로 전달된다" "$(grep -qxF 'args=run test -- --maxWorkers=4' "$L/npm.log"; echo $?)" "$(show)"
expect "J1: 기록 파일 첫 줄 명령 칸에 -- --maxWorkers=4" "$(head -1 "$F" | grep -qE '^# cd apps/mobile && npm(\.cmd)? run test -- --maxWorkers=4 \| HEAD '; echo $?)" "$(head -1 "$F")"

scenario j2
wsh WORK_JEST_MAX_WORKERS=2 -- run "$D" --name impl --only mobile-test
F="$(latest_runner)/mobile-test.txt"
expect "J2: WORK_JEST_MAX_WORKERS=2로 재정의되어 --maxWorkers=2로 전달된다" "$(grep -qxF 'args=run test -- --maxWorkers=2' "$L/npm.log" && ! grep -q 'maxWorkers=4' "$L/npm.log"; echo $?)" "$(show)"
expect "J2: 기록 파일 첫 줄에도 --maxWorkers=2" "$(head -1 "$F" | grep -qF -- '-- --maxWorkers=2 | HEAD '; echo $?)" "$(head -1 "$F")"

for bad_val in 0 abc -1 "2 --coverage"; do
  scenario "j3-$(echo "$bad_val" | tr -c 'a-z0-9' '_')"
  wsh "WORK_JEST_MAX_WORKERS=$bad_val" -- run "$D" --name impl --only mobile-test
  expect "J3: WORK_JEST_MAX_WORKERS='$bad_val'는 종료 코드 2, npm을 부르지 않고 기록 폴더도 없다" \
    "$([ "$RC" = 2 ] && [ ! -s "$L/npm.log" ] && [ -z "$(latest_runner)" ] && echo "$ERR" | grep -q WORK_JEST_MAX_WORKERS; echo $?)" "$(show)"
done

# ================================================================ W. 잠금 대기
# W1: 다른 프로세스가 잡았다가 풀면 기다린 뒤 잡고 실행한다. 안내는 stderr에 한 번만, stdout·summary에는 없다.
scenario w1
hold_lock
( sleep 3; kill "$HOLDER_PID" 2> /dev/null; rm -rf "$LOCK" ) &
T0=$(date +%s)
wsh WORK_LOCK_WAIT_SEC=60 WORK_LOCK_POLL_SEC=1 -- run "$D" --name impl --only mobile-test
T1=$(date +%s)
wait
HOLDER_PID=""
RD=$(latest_runner)
expect "W1: 잠금이 풀리면 종료 코드 0으로 실행을 마친다" "$([ "$RC" = 0 ] && grep -qxF 'OK mobile-test mobile-test.txt' "$RD/summary.txt"; echo $?)" "$(show)"
expect "W1: 풀릴 때까지 기다렸다(2초 이상)" "$([ $((T1 - T0)) -ge 2 ]; echo $?)" "elapsed=$((T1 - T0))"
expect "W1: 대기 안내가 stderr에 정확히 한 번(pid와 잠금 경로 포함)" \
  "$([ "$(echo "$ERR" | grep -c 'holds the lock')" = 1 ] && echo "$ERR" | grep -q "pid [0-9]" && echo "$ERR" | grep -qF "work-run.lock"; echo $?)" "$(show)"
expect "W1: stdout과 summary.txt에는 대기 안내가 없다" "$(! echo "$OUT" | grep -qi 'holds the lock' && ! grep -qi 'lock' "$RD/summary.txt"; echo $?)" "out=$OUT sum=$(flat "$RD/summary.txt")"
expect "W1: 끝나면 본인 잠금을 풀었다" "$([ ! -e "$LOCK" ]; echo $?)" "$(show)"

# W2: WORK_LOCK_WAIT_SEC=0이면 기다리지 않고 바로 종료 코드 2
scenario w2
hold_lock
T0=$(date +%s)
wsh WORK_LOCK_WAIT_SEC=0 -- run "$D" --name impl --only mobile-test
T1=$(date +%s)
expect "W2: WAIT=0이면 종료 코드 2" "$([ "$RC" = 2 ]; echo $?)" "$(show)"
expect "W2: 바로 실패한다(3초 미만)" "$([ $((T1 - T0)) -lt 3 ]; echo $?)" "elapsed=$((T1 - T0))"
expect "W2: 메시지에 잡고 있는 pid와 잠금 경로, 대기 안내는 없음" \
  "$(echo "$ERR" | grep -q "pid $HOLDER_PID" && echo "$ERR" | grep -qF "work-run.lock" && ! echo "$ERR" | grep -q 'waiting up to'; echo $?)" "$(show)"
expect "W2: npm을 부르지 않았고 새 기록 폴더가 없다" "$([ ! -s "$L/npm.log" ] && [ -z "$(latest_runner)" ]; echo $?)" "$(show)"
expect "W2: 남의 잠금은 그대로 남아 있다" "$([ "$(cat "$LOCK/pid" 2> /dev/null)" = "$HOLDER_PID" ]; echo $?)" "pid=$(cat "$LOCK/pid" 2> /dev/null)"

# W3: 짧은 양수 시간이 지나면 안내 한 번 뒤 종료 코드 2
scenario w3
T0=$(date +%s)
wsh WORK_LOCK_WAIT_SEC=2 WORK_LOCK_POLL_SEC=1 -- run "$D" --name impl --only mobile-test
T1=$(date +%s)
expect "W3: 대기 시간이 지나면 종료 코드 2" "$([ "$RC" = 2 ]; echo $?)" "$(show)"
expect "W3: 실제로 기다렸다(2초 이상)" "$([ $((T1 - T0)) -ge 2 ]; echo $?)" "elapsed=$((T1 - T0))"
expect "W3: 안내는 한 번, 실패 메시지에 pid와 잠금 경로" \
  "$([ "$(echo "$ERR" | grep -c 'waiting up to')" = 1 ] && echo "$ERR" | grep -q "pid $HOLDER_PID" && echo "$ERR" | grep -qF "work-run.lock"; echo $?)" "$(show)"
expect "W3: npm을 부르지 않았고 새 기록 폴더가 없다" "$([ ! -s "$L/npm.log" ] && [ -z "$(latest_runner)" ]; echo $?)" "$(show)"
release_lock

# W4: 죽은 pid의 남은 잠금은 기다리지 않고 치운다. 잘못된 설정 값은 거부한다.
scenario w4
mkdir "$LOCK" && echo 999999 > "$LOCK/pid"
wsh WORK_LOCK_WAIT_SEC=0 -- run "$D" --name impl --only mobile-test
expect "W4: 죽은 pid의 남은 잠금은 WAIT=0이어도 치우고 실행한다, 끝나면 잠금이 없다" "$([ "$RC" = 0 ] && [ ! -e "$LOCK" ]; echo $?)" "$(show)"
for v in abc -5; do
  wsh "WORK_LOCK_WAIT_SEC=$v" -- run "$D" --name impl --only mobile-test
  expect "W4: WORK_LOCK_WAIT_SEC='$v'는 종료 코드 2" "$([ "$RC" = 2 ] && echo "$ERR" | grep -q WORK_LOCK_WAIT_SEC; echo $?)" "$(show)"
done
wsh WORK_LOCK_POLL_SEC=0 -- run "$D" --name impl --only mobile-test
expect "W4: WORK_LOCK_POLL_SEC=0은 종료 코드 2" "$([ "$RC" = 2 ] && echo "$ERR" | grep -q WORK_LOCK_POLL_SEC; echo $?)" "$(show)"
expect "W4: 거부 뒤에도 잠금이 남지 않는다" "$([ ! -e "$LOCK" ]; echo $?)" "$(show)"

echo
echo "PASS $PASS FAIL $FAIL"
[ "$FAIL" = 0 ]
