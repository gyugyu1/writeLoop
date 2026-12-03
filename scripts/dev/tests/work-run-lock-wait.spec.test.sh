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
ls "$QA_GIT" 2> /dev/null | grep "^work-run-.*[.]lock$" | paste -sd' ' >> "$QA_LOG/locks-npm.log"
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
ls "$QA_GIT" 2> /dev/null | grep "^work-run-.*[.]lock$" | paste -sd" " >> "$QA_LOG/locks-gradle.log"
exit 0'
put scripts/dev/ensure-docker.sh '#!/usr/bin/env bash
echo "docker: already running"'
put apps/mobile/src/app/a.tsx '// a'
put apps/mobile/package.json '{}'
put scripts/feedback-quality/rules.test.mjs "// no tests"
g -C "$R" add -A && g -C "$R" commit -q -m base
mkdir -p "$R/private/work"
g -C "$R/private" init -q -b main
echo readme > "$R/private/README.md"
g -C "$R/private" add -A && g -C "$R/private" commit -q -m base
LOCK="$R/.git/work-run-client.lock"
DLOCK="$R/.git/work-run-docker.lock"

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
  OUT=$(cd "$R" && env WORK_ROOT="$R" QA_LOG="$L" QA_GIT="$R/.git" PATH="$BIN:$SAFE_PATH" "${envs[@]}" bash "$WORK_SH" "$@" 2> "$L/err.txt")
  RC=$?
  ERR=$(cat "$L/err.txt")
}
latest_runner() { ls -d "$D"/[0-9][0-9]-runner-*/ 2> /dev/null | sort | tail -1 | sed 's|/$||'; }
flat() { cat "$1" 2> /dev/null | tr '\n' '|'; }
show() { echo "rc=$RC out=$OUT err=$ERR npm=$(flat "$L/npm.log")"; }
# 살아 있는 프로세스(잠금 주인 흉내) 시작/종료
hold_lock() { # [잠금 경로] 기본은 클라이언트 잠금
  local l=${1:-$LOCK}
  sleep 120 &
  HOLDER_PID=$!
  mkdir "$l" && echo "$HOLDER_PID" > "$l/pid"
}
release_lock() {
  [ -n "$HOLDER_PID" ] && kill "$HOLDER_PID" 2> /dev/null
  HOLDER_PID=""
  rm -rf "${1:-$LOCK}"
}
residual() { ls "$R/.git" 2> /dev/null | grep -c '^work-run.*[.]lock$'; }

# ================================================================ J. Jest 워커 상한
scenario j1
wsh -- run "$D" --name impl --only mobile-test
F="$(latest_runner)/mobile-test.txt"
expect "J1: 기본값은 --maxWorkers=4로 전달된다" "$(grep -qxF 'args=run test -- --maxWorkers=4 --silent' "$L/npm.log"; echo $?)" "$(show)"
expect "J1: 기록 파일 첫 줄 명령 칸에 -- --maxWorkers=4 --silent" "$(head -1 "$F" | grep -qE '^# cd apps/mobile && npm(\.cmd)? run test -- --maxWorkers=4 --silent \| HEAD '; echo $?)" "$(head -1 "$F")"

scenario j2
wsh WORK_JEST_MAX_WORKERS=2 -- run "$D" --name impl --only mobile-test
F="$(latest_runner)/mobile-test.txt"
expect "J2: WORK_JEST_MAX_WORKERS=2로 재정의되어 --maxWorkers=2로 전달된다" "$(grep -qxF 'args=run test -- --maxWorkers=2 --silent' "$L/npm.log" && ! grep -q 'maxWorkers=4' "$L/npm.log"; echo $?)" "$(show)"
expect "J2: 기록 파일 첫 줄에도 --maxWorkers=2" "$(head -1 "$F" | grep -qF -- '-- --maxWorkers=2 --silent | HEAD '; echo $?)" "$(head -1 "$F")"

for bad_val in 0 abc -1 "2 --coverage"; do
  scenario "j3-$(echo "$bad_val" | tr -c 'a-z0-9' '_')"
  wsh "WORK_JEST_MAX_WORKERS=$bad_val" -- run "$D" --name impl --only mobile-test
  expect "J3: WORK_JEST_MAX_WORKERS='$bad_val'는 종료 코드 2, npm을 부르지 않고 기록 폴더도 없다" \
    "$([ "$RC" = 2 ] && [ ! -s "$L/npm.log" ] && [ -z "$(latest_runner)" ] && echo "$ERR" | grep -q WORK_JEST_MAX_WORKERS; echo $?)" "$(show)"
done

# ---------------------------------------------------------------- S. --silent
# Jest의 --silent는 console.* 출력만 숨기고 실패한 테스트 이름·단언 오류·Test Suites/Tests 요약은 남긴다(S5: 진짜 Jest로 확인).
scenario s1
wsh -- run "$D" --name impl --only mobile-test
F="$(latest_runner)/mobile-test.txt"
expect "S1: 기본값은 --silent가 --maxWorkers=4 뒤에 전달된다" "$(grep -qxF 'args=run test -- --maxWorkers=4 --silent' "$L/npm.log"; echo $?)" "$(show)"
expect "S1: 기록 파일 첫 줄에도 --silent" "$(head -1 "$F" | grep -qF -- '--maxWorkers=4 --silent | HEAD '; echo $?)" "$(head -1 "$F")"

scenario s2
wsh WORK_JEST_SILENT=0 -- run "$D" --name impl --only mobile-test
F="$(latest_runner)/mobile-test.txt"
expect "S2: WORK_JEST_SILENT=0이면 --silent 없이 --maxWorkers=4만 전달된다" "$([ "$RC" = 0 ] && grep -qxF 'args=run test -- --maxWorkers=4' "$L/npm.log" && ! grep -q silent "$L/npm.log"; echo $?)" "$(show)"
expect "S2: 기록 파일 첫 줄에도 --silent가 없다" "$(head -1 "$F" | grep -qF -- '--maxWorkers=4 | HEAD ' && ! head -1 "$F" | grep -q silent; echo $?)" "$(head -1 "$F")"

scenario s3
wsh WORK_JEST_SILENT=1 WORK_JEST_MAX_WORKERS=3 -- run "$D" --name impl --only mobile-test
expect "S3: WORK_JEST_SILENT=1과 워커 재정의가 함께 전달된다" "$(grep -qxF 'args=run test -- --maxWorkers=3 --silent' "$L/npm.log"; echo $?)" "$(show)"

for v in 2 yes; do
  scenario "s4-$v"
  wsh "WORK_JEST_SILENT=$v" -- run "$D" --name impl --only mobile-test
  expect "S4: WORK_JEST_SILENT='$v'는 종료 코드 2, npm을 부르지 않는다" "$([ "$RC" = 2 ] && [ ! -s "$L/npm.log" ] && echo "$ERR" | grep -q WORK_JEST_SILENT; echo $?)" "$(show)"
done

# S5: 진짜 Jest가 있을 때만(QA_JEST_BIN 또는 저장소의 node_modules): --silent는 console 출력만 숨긴다.
JEST_BIN=${QA_JEST_BIN:-}
if [ -z "$JEST_BIN" ]; then
  for c in "$HERE/../../../apps/mobile/node_modules/jest/bin/jest.js" "$HERE/../../../node_modules/jest/bin/jest.js"; do
    [ -f "$c" ] && { JEST_BIN=$c; break; }
  done
fi
if [ -n "$JEST_BIN" ] && [ -f "$JEST_BIN" ] && command -v node > /dev/null 2>&1; then
  J="$TMP/jestcase"
  mkdir -p "$J"
  cat > "$J/a.test.js" << 'EOF'
test('passes and logs', () => { console.log('NOI' + 'SE-LOG'); console.warn('NOI' + 'SE-WARN'); expect(1).toBe(1); });
test('fails on purpose', () => { console.log('NOI' + 'SE-LOG-2'); expect(1).toBe(2); });
EOF
  loud=$(cd "$J" && node "$JEST_BIN" --rootDir "$J" --maxWorkers=2 2>&1)
  quiet=$(cd "$J" && node "$JEST_BIN" --rootDir "$J" --maxWorkers=2 --silent 2>&1)
  expect "S5: (기준) --silent 없이는 console 출력이 남는다" "$(echo "$loud" | grep -q NOISE-LOG; echo $?)" "$(echo "$loud" | head -5 | tr '\n' '|')"
  expect "S5: --silent는 console.log/warn 출력을 숨긴다" "$(! echo "$quiet" | grep -q NOISE; echo $?)" "$(echo "$quiet" | head -8 | tr '\n' '|')"
  expect "S5: --silent여도 실패 테스트 이름·단언 오류·Test Suites/Tests 요약은 남는다" \
    "$(echo "$quiet" | grep -q 'fails on purpose' && echo "$quiet" | grep -q 'Expected' && echo "$quiet" | grep -q '^Test Suites:' && echo "$quiet" | grep -q '^Tests:'; echo $?)" "$(echo "$quiet" | tail -14 | tr '\n' '|')"
else
  echo "skip S5: jest not installed in this checkout (set QA_JEST_BIN=<jest.js> to run it)"
fi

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
  "$([ "$(echo "$ERR" | grep -c 'holds the lock')" = 1 ] && echo "$ERR" | grep -q "pid [0-9]" && echo "$ERR" | grep -qF "work-run-client.lock"; echo $?)" "$(show)"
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
  "$(echo "$ERR" | grep -q "pid $HOLDER_PID" && echo "$ERR" | grep -qF "work-run-client.lock" && ! echo "$ERR" | grep -q 'waiting up to'; echo $?)" "$(show)"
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
  "$([ "$(echo "$ERR" | grep -c 'waiting up to')" = 1 ] && echo "$ERR" | grep -q "pid $HOLDER_PID" && echo "$ERR" | grep -qF "work-run-client.lock"; echo $?)" "$(show)"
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

# ================================================================ L. 잠금 분리(docker / client)
# L1: docker 잠금이 잡혀 있어도 모바일 전용 run은 막히지 않는다
scenario l1
hold_lock "$DLOCK"
T0=$(date +%s)
wsh WORK_LOCK_WAIT_SEC=0 -- run "$D" --name impl --only mobile-test
T1=$(date +%s)
expect "L1: docker 잠금이 잡혀 있어도 모바일 전용 run은 바로 종료 코드 0" "$([ "$RC" = 0 ] && [ $((T1 - T0)) -lt 5 ] && grep -qxF 'OK mobile-test mobile-test.txt' "$(latest_runner)/summary.txt"; echo $?)" "$(show)"
expect "L1: 남의 docker 잠금은 그대로 남아 있다" "$([ "$(cat "$DLOCK/pid" 2> /dev/null)" = "$HOLDER_PID" ]; echo $?)" "pid=$(cat "$DLOCK/pid" 2> /dev/null)"
release_lock "$DLOCK"

# L1b: 반대로 client 잠금이 잡혀 있어도 docker 항목(backend-test)은 막히지 않는다
scenario l1b
hold_lock "$LOCK"
wsh WORK_LOCK_WAIT_SEC=0 -- run "$D" --name impl --only backend-test
expect "L1b: client 잠금이 잡혀 있어도 backend-test는 종료 코드 0" "$([ "$RC" = 0 ] && grep -qxF 'OK backend-test backend-test.txt' "$(latest_runner)/summary.txt"; echo $?)" "$(show)"
release_lock "$LOCK"

# L2: client 잠금이 잡혀 있으면 다른 모바일 run은 WAIT=0에서 종료 코드 2(대기는 W1에서 확인)
scenario l2
hold_lock "$LOCK"
wsh WORK_LOCK_WAIT_SEC=0 -- run "$D" --name impl --only mobile-test
expect "L2: client 잠금이 잡혀 있고 WAIT=0이면 종료 코드 2, 메시지에 client 잠금 경로" "$([ "$RC" = 2 ] && echo "$ERR" | grep -qF "work-run-client.lock" && [ ! -s "$L/npm.log" ]; echo $?)" "$(show)"
expect "L2: 웹 항목(web-test)도 같은 client 잠금에 막힌다" \
  "$(wsh WORK_LOCK_WAIT_SEC=0 -- run "$D" --name impl2 --only web-test; [ "$RC" = 2 ] && echo "$ERR" | grep -qF "work-run-client.lock"; echo $?)" "$(show)"
release_lock "$LOCK"

# L3: 백엔드+모바일을 함께 고르면 두 잠금을 잡고(실행 중 둘 다 있다) 끝나면 하나도 남지 않는다
scenario l3
wsh -- run "$D" --name impl --only backend-test,mobile-test
expect "L3: 종료 코드 0, backend-test와 mobile-test 모두 OK" "$([ "$RC" = 0 ] && grep -qxF 'OK backend-test backend-test.txt' "$(latest_runner)/summary.txt" && grep -qxF 'OK mobile-test mobile-test.txt' "$(latest_runner)/summary.txt"; echo $?)" "$(show)"
expect "L3: 실행 중에는 docker와 client 잠금이 둘 다 있었다" "$([ "$(cat "$L/locks-gradle.log" 2> /dev/null)" = "work-run-client.lock work-run-docker.lock" ] && [ "$(cat "$L/locks-npm.log" 2> /dev/null)" = "work-run-client.lock work-run-docker.lock" ]; echo $?)" "gradle=$(flat "$L/locks-gradle.log") npm=$(flat "$L/locks-npm.log")"
expect "L3: 끝난 뒤 남은 잠금 0개" "$([ "$(residual)" = 0 ]; echo $?)" "residual=$(residual)"

# L4: client 잠금을 남이 잡고 있으면, 둘 다 필요한 run은 docker를 먼저 잡고 client를 기다린다(순서). 못 잡고 끝나면 docker 잠금도 남지 않는다.
scenario l4
hold_lock "$LOCK"
wsh WORK_LOCK_WAIT_SEC=0 -- run "$D" --name impl --only backend-test,mobile-test
expect "L4: client 잠금을 못 잡으면 종료 코드 2, 메시지에 client 잠금 경로" "$([ "$RC" = 2 ] && echo "$ERR" | grep -qF "work-run-client.lock"; echo $?)" "$(show)"
expect "L4: 먼저 잡았던 docker 잠금은 풀렸고 남의 client 잠금만 남아 있다" "$([ ! -e "$DLOCK" ] && [ "$(residual)" = 1 ] && [ "$(cat "$LOCK/pid")" = "$HOLDER_PID" ]; echo $?)" "residual=$(residual)"
expect "L4: 항목은 하나도 돌지 않았다" "$([ ! -s "$L/npm.log" ] && [ ! -s "$L/locks-gradle.log" ]; echo $?)" "$(show)"
# 같은 상황에서 기다리는 중에는 docker 잠금이 이 run의 pid로 잡혀 있다(docker -> client 순서)
( cd "$R" && env WORK_ROOT="$R" QA_LOG="$L" QA_GIT="$R/.git" PATH="$BIN:$SAFE_PATH" WORK_LOCK_WAIT_SEC=60 WORK_LOCK_POLL_SEC=1 \
  bash "$WORK_SH" run "$D" --name waiter --only backend-test,mobile-test > "$L/bg.out" 2> "$L/bg.err" ) &
BG=$!
for _ in $(seq 1 50); do [ -f "$DLOCK/pid" ] && grep -q 'holds the lock' "$L/bg.err" 2> /dev/null && break; sleep 0.2; done
WAITER_PID=$(cat "$DLOCK/pid" 2> /dev/null)
expect "L4: client를 기다리는 동안 docker 잠금은 대기 중인 run의 pid, client 잠금은 남의 pid" \
  "$([ -n "$WAITER_PID" ] && [ "$WAITER_PID" != "$HOLDER_PID" ] && kill -0 "$WAITER_PID" 2> /dev/null && [ "$(cat "$LOCK/pid")" = "$HOLDER_PID" ] && grep -q 'work-run-client.lock' "$L/bg.err"; echo $?)" "waiter=$WAITER_PID holder=$HOLDER_PID err=$(flat "$L/bg.err")"
release_lock "$LOCK"
wait "$BG"
BG_RC=$?
expect "L4: client 잠금이 풀리면 대기하던 run이 종료 코드 0으로 끝나고 남은 잠금 0개" "$([ "$BG_RC" = 0 ] && [ "$(residual)" = 0 ] && grep -qxF 'OK mobile-test mobile-test.txt' "$(latest_runner)/summary.txt"; echo $?)" "rc=$BG_RC residual=$(residual) err=$(flat "$L/bg.err")"

# L5: docker 잠금을 남이 잡고 있으면 둘 다 필요한 run은 client 잠금을 만들지도 않는다
scenario l5
hold_lock "$DLOCK"
wsh WORK_LOCK_WAIT_SEC=0 -- run "$D" --name impl --only backend-test,mobile-test
expect "L5: docker 잠금을 못 잡으면 종료 코드 2, 메시지에 docker 잠금 경로" "$([ "$RC" = 2 ] && echo "$ERR" | grep -qF "work-run-docker.lock"; echo $?)" "$(show)"
expect "L5: client 잠금은 만들어지지 않았다(남은 잠금은 남의 docker 잠금 하나)" "$([ ! -e "$LOCK" ] && [ "$(residual)" = 1 ]; echo $?)" "residual=$(residual)"
release_lock "$DLOCK"

# L6: 가벼운 정적 검사만 고르면 두 잠금이 다 잡혀 있어도 기다리지 않고 잠금도 만들지 않는다
scenario l6
hold_lock "$DLOCK"
mkdir "$LOCK" && echo "$HOLDER_PID" > "$LOCK/pid"
T0=$(date +%s)
wsh WORK_LOCK_WAIT_SEC=0 -- run "$D" --name impl --only rules-test
T1=$(date +%s)
expect "L6: --only rules-test는 잠금 없이 종료 코드 0" "$([ "$RC" = 0 ] && [ $((T1 - T0)) -lt 5 ] && grep -qxF 'OK rules-test rules-test.txt' "$(latest_runner)/summary.txt"; echo $?)" "$(show)"
expect "L6: 남의 두 잠금만 그대로 남아 있다" "$([ "$(residual)" = 2 ]; echo $?)" "residual=$(residual)"
release_lock "$DLOCK"
rm -rf "$LOCK"
scenario l6b
wsh -- run "$D" --name impl --only rules-test
expect "L6: 아무도 안 잡았을 때 rules-test만 돌려도 잠금이 만들어지지 않고 남지 않는다" "$([ "$RC" = 0 ] && [ "$(residual)" = 0 ]; echo $?)" "$(show) residual=$(residual)"

echo
echo "PASS $PASS FAIL $FAIL"
[ "$FAIL" = 0 ]
