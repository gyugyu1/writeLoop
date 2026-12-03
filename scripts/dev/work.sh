#!/usr/bin/env bash
# 작업 폴더(private/work/) 도우미: 손으로 하던 폴더 만들기, 다음 번호, 변경분 만들기, 진행 상태 보기를 한다.
# 규칙은 .claude/skills/work-process(run --base, 실행 기록)와 .claude/skills/instruction-change/review.md(지침 검토 자료의 new --instr, next, diff)에 있다. 판단(끝났는지, 무엇을 고칠지)은 하지 않는다.
#
#   bash scripts/dev/work.sh new <이름> [--instr] [--parent <폴더>]
#   bash scripts/dev/work.sh next <폴더>
#   bash scripts/dev/work.sh diff <폴더> [--guide <경로>]... [--drop-guide <경로>]... [--no-guides] [--head <커밋>]
#   bash scripts/dev/work.sh status [--all]
#   bash scripts/dev/work.sh run <폴더> --name <이름> [--base <커밋>] [--only <항목>[,<항목>...]] [--tests <패턴>]... [--db-tables <a,b>] [--db-api <파일>] [--llm-approved <요청 수>] [--llm-cases <파일>]...
#   bash scripts/dev/work.sh check <폴더>
#
# new     private/work/에 <다음 세 자리 순번>-<오늘 날짜>-<이름>/ 폴더와 01 뼈대를 만들고 경로를 출력한다.
#         01 첫 줄에 두 저장소의 지금 HEAD를 기준 커밋으로 적는다.
#         --instr  지침 변경 폴더(이름 앞에 "지침-", 01-main-purpose.md)
#         --parent 그 폴더 안에 <다음 두 자리 번호>-<이름>/ 자식 폴더를 만든다(첫 줄은 부모 경로).
# next    폴더의 다음 두 자리 번호를 출력한다.
# diff    01의 기준 커밋으로 변경분 파일을 다음 번호로 만든다.
#         일반 작업: NN-main-diff-all.txt(기준..끝 커밋). -runner-test 기록이 있으면 NN-main-diff-tests.txt(테스트 커밋..끝 커밋)도.
#                    끝 커밋은 --head, 없으면 구현 기록(-runner-test가 아닌 것)이 있을 때 번호가 가장 큰 runner 기록
#                    summary.txt의 커밋, 구현 기록이 아직 없으면 HEAD.
#         지침 작업: NN-main-diff.txt(기준 커밋부터 커밋하지 않은 변경까지, .claude·GEMINI.md·.gemini와 안내 파일).
#                    둘째 줄에 안내 파일 목록, 그 아래 기준 커밋 뒤 커밋 목록을 적는다. 다음 diff는 앞 목록을 다시 쓰고
#                    --guide를 더하고 --drop-guide를 뺀다. 목록을 잃었을 수 있으면(검토 보고만 있음) --guide나 --no-guides가 필요하다.
#                    앞 목록이 남아 있으면 --no-guides는 거부한다(빼려면 --drop-guide). 공백이 든 --guide 경로는 거부한다.
#                    지침과 안내 파일의 새 파일은 git add -N 한다. private/ 안의 안내 파일은 비공개 저장소 diff를 이어 붙인다.
# status  최근 작업 폴더 5개(--all이면 전부)의 파일 수와 마지막 파일, 커밋하지 않은 작업 폴더 파일, push 안 된 커밋 수.
# run     실행 기록 도구. 커밋하지 않은 변경이 있으면 거부하고, 같은 잠금이 필요한 다른 run이 돌고 있으면 풀릴 때까지 기다린다
#         (WORK_LOCK_WAIT_SEC 기본 1800초, 0이면 바로 거부, 확인 간격 WORK_LOCK_POLL_SEC 기본 3초, 시간이 지나면 종료 코드 2).
#         기준 커밋부터 HEAD까지 바뀐 경로로 돌릴 항목을 고르고(--only면 그 항목만), 다음 번호의 NN-runner-<이름>/에 항목별 기록과 summary.txt를 남긴다.
#         mobile-test의 Jest는 워커를 WORK_JEST_MAX_WORKERS(기본 4)개까지만 쓰고 --silent로 돈다(WORK_JEST_SILENT=0이면 끈다).
#         잠금은 고른 항목에 필요한 것만 잡는다: Docker 항목이면 work-run-docker.lock, 웹·모바일 항목이면 work-run-client.lock
#         (둘 다면 이 순서로). 가벼운 정적 검사만이면 잠그지 않는다.
#         Docker가 필요한 항목이 있으면 먼저 ensure-docker.sh로 켠다. LLM 회귀는 --llm-approved를 줄 때만 돌린다.
#         마이그레이션 확인이나 LLM 회귀를 돌렸으면 끝에 wl-check- 컨테이너와 18080 포트가 남았는지 보고, 남았으면 FAIL cleanup.
#         종료 코드: 모두 OK 0, FAIL이 있으면 1, FAIL 없이 NEEDS(돌리지 않은 필요 확인)가 있으면 3, 쓰임 잘못 2.
#         --base <커밋>을 주면 폴더의 01 파일 대신 그 커밋을 기준 커밋으로 쓰고, 폴더가 없으면 만든다
#         (2026-11-29부터의 작업 공정: 기록 폴더는 private/runs/<날짜>-<작업 이름>, .claude/skills/work-process).
# check   기록 대조: qa 시나리오·겨냥 케이스가 첫 공개 커밋보다 먼저 한 번만 커밋됐는지, 기존 코드 흐름의 고치기 전 기록
#         (NN-runner-test)보다 먼저 테스트·문서 밖의 경로가 바뀌지 않았는지, 겨냥 케이스 sha256이 보고·기록과
#         같은지, 실행 기록마다 커밋하지 않은 변경이 0인지, 가장 큰 실행 기록의 커밋이 가장 최근 변경분의 HEAD인지.
#         한 줄씩 OK/FAIL/NOTE를 출력하고 FAIL이 있으면 종료 코드 1.
#
# <폴더>는 저장소 루트 기준 경로(예: private/work/026-2026-10-27-작업폴더-스크립트)나 절대경로다.
# 저장소 위치는 이 스크립트 위치로 정하고, WORK_ROOT가 있으면 그것을 쓴다(테스트가 가짜 저장소를 가리킬 때).
set -uo pipefail

ROOT=${WORK_ROOT:-$(dirname "$0")/../..}
ROOT=$(cd "$ROOT" && pwd -P) || exit 2
PRIV="$ROOT/private"
WORK="$PRIV/work"
# 테스트 변경분 경로. 테스트 코드와 판정 기준(채점 규칙, 검사 도구)이 바뀐 곳을 보는 데 쓴다(옛 공정의 일반 작업 diff가 테스트 변경분을 만들 때 쓴다).
TEST_PATHS=(apps/backend/src/test apps/frontend/tests apps/mobile/tests scripts/feedback-quality scripts/run-feedback-quality-check.mjs scripts/dev)

die() { echo "work.sh: $*" >&2; exit 2; }
usage() { sed -n '5,10p' "$0" | sed 's/^# *//'; }

need_private() {
  [ -d "$PRIV/.git" ] || die "private is not cloned: $PRIV (git clone https://github.com/gyugyu1/writeloop-private.git private)"
}

# 폴더 인자를 절대경로로 바꾼다. $(...) 안에서 부르면 die가 서브셸만 끝내므로 부른 쪽에서 || exit 2로 받는다.
abs_dir() {
  local d=$1
  case "$d" in /* | [A-Za-z]:*) ;; *) d="$ROOT/$d" ;; esac
  [ -d "$d" ] || die "folder not found: $1"
  (cd "$d" && pwd -P)
}
rel() { echo "${1#"$ROOT"/}"; }

# 폴더 안 파일과 폴더 이름 앞 두 자리 번호 중 가장 큰 것 + 1
next_no() {
  local d=$1 max=0 n e
  for e in "$d"/*; do
    [ -e "$e" ] || continue
    e=$(basename "$e")
    if [[ $e =~ ^([0-9]{2})- ]]; then
      n=$((10#${BASH_REMATCH[1]}))
      [ "$n" -gt "$max" ] && max=$n
    fi
  done
  printf '%02d' $((max + 1))
}

is_runner_name() { [[ $1 =~ ^[0-9]{2}-runner- ]]; }

spec_body() {
  cat <<'EOF'

# 작업 입력

- 작업 종류: (채울 것)
- 규모: (채울 것)
- backlog 항목: (채울 것)

## 확인받은 명세 (원문)

(채울 것)
EOF
}

purpose_body() {
  cat <<'EOF'

# 변경의 목적

(채울 것)

backlog 항목: (채울 것)

# 사용자와 이미 정한 내용

(채울 것)

메인 세션: 이 대화의 메인 세션.
EOF
}

cmd_new() {
  local name="" instr=0 parent=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --instr) instr=1; shift ;;
      --parent) parent=${2:-}; [ -n "$parent" ] || die "--parent needs a folder"; shift 2 ;;
      -*) die "unknown option: $1" ;;
      *) [ -z "$name" ] || die "extra argument: $1"; name=$1; shift ;;
    esac
  done
  [ -n "$name" ] || { usage >&2; exit 2; }
  # 자식 폴더는 부모 작업의 일부라 지침 폴더로 따로 만들지 않는다. 함께 주면 한쪽이 조용히 무시되므로 막는다.
  [ "$instr" = 1 ] && [ -n "$parent" ] && die "--instr and --parent cannot be used together"
  case "$name" in */* | *\\*) die "name must not contain a slash: $name" ;; esac
  # private/.gitignore가 NN-runner-로 시작하는 폴더를 runner 원본 기록으로 보고 커밋에서 뺀다.
  is_runner_name "$name" && die "name must not start with NN-runner-: $name"
  need_private

  local pub pri base_line dir
  pub=$(git -C "$ROOT" rev-parse --short HEAD) || die "cannot read HEAD of $ROOT"
  pri=$(git -C "$PRIV" rev-parse --short HEAD) || die "cannot read HEAD of $PRIV"
  base_line="기준 커밋: $pub / 비공개 저장소 첫 변경 전 HEAD: $pri"

  if [ -n "$parent" ]; then
    local pd child
    pd=$(abs_dir "$parent") || exit 2
    child="$(next_no "$pd")-$name"
    is_runner_name "$child" && die "child folder name would start with NN-runner-: $child"
    dir="$pd/$child"
    mkdir "$dir" || die "cannot create $dir"
    { echo "부모: $(rel "$pd")/ · 계획 (채울 것)"; echo "$base_line"; spec_body; } > "$dir/01-main-spec.md"
  else
    local max=0 n e prefix=""
    mkdir -p "$WORK"
    for e in "$WORK"/*/; do
      e=$(basename "$e")
      if [[ $e =~ ^([0-9]{3})- ]]; then
        n=$((10#${BASH_REMATCH[1]}))
        [ "$n" -gt "$max" ] && max=$n
      fi
    done
    [ "$instr" = 1 ] && prefix="지침-"
    dir="$WORK/$(printf '%03d' $((max + 1)))-$(date +%F)-$prefix$name"
    mkdir "$dir" || die "cannot create $dir"
    if [ "$instr" = 1 ]; then
      { echo "$base_line"; purpose_body; } > "$dir/01-main-purpose.md"
    else
      { echo "$base_line"; spec_body; } > "$dir/01-main-spec.md"
    fi
  fi
  rel "$dir"
}

cmd_next() {
  [ $# = 1 ] || { usage >&2; exit 2; }
  local d
  d=$(abs_dir "$1") || exit 2
  next_no "$d"
  echo
}

# 01 파일에서 처음 나오는 "기준 커밋:" 줄을 읽어 BASE(공개)와 PBASE(비공개, 없으면 빈 값)를 정한다.
read_base() {
  local d=$1 f line
  f=$(ls "$d"/01-main-*.md 2>/dev/null | head -1)
  [ -n "$f" ] || die "no 01-main-*.md in $(rel "$d")"
  line=$(grep -m1 '기준 커밋:' "$f") || die "no '기준 커밋:' line in $(rel "$f")"
  BASE=$(echo "$line" | sed -nE 's/.*기준 커밋:[^0-9a-f]*([0-9a-f]{7,40}).*/\1/p')
  [ -n "$BASE" ] || die "cannot read base commit from: $line"
  git -C "$ROOT" rev-parse --verify -q "$BASE^{commit}" > /dev/null || die "base commit not found: $BASE"
  PBASE=$(echo "$line" | sed -nE 's/.*비공개 저장소 첫 변경 전 HEAD:[^0-9a-f]*([0-9a-f]{7,40}).*/\1/p')
}

# 추적하지 않는 새 파일을 diff에 나오게 한다(git add -N). $1 저장소, 나머지 경로.
add_intent() {
  local repo=$1 f
  shift
  [ $# -gt 0 ] || return 0
  while IFS= read -r -d '' f; do
    git -C "$repo" add -N -- "$f"
  done < <(git -C "$repo" ls-files -z --others --exclude-standard -- "$@")
}

is_instr() { [[ $(basename "$1") =~ ^[0-9]{3}-[0-9]{4}-[0-9]{2}-[0-9]{2}-지침- ]]; }

# 커밋 목록을 두 칸 들여 쓴다. 비면 "  없음".
indent_log() { if [ -n "$1" ]; then echo "$1" | sed 's/^/  /'; else echo "  없음"; fi; }

cmd_diff() {
  [ $# -ge 1 ] || { usage >&2; exit 2; }
  local d guides=() drops=() no_guides=0 endarg=""
  d=$(abs_dir "$1") || exit 2
  shift
  while [ $# -gt 0 ]; do
    case "$1" in
      --guide) [ -n "${2:-}" ] || die "--guide needs a path"; guides+=("$2"); shift 2 ;;
      --drop-guide) [ -n "${2:-}" ] || die "--drop-guide needs a path"; drops+=("$2"); shift 2 ;;
      --no-guides) no_guides=1; shift ;;
      --head) [ -n "${2:-}" ] || die "--head needs a commit"; endarg=$2; shift 2 ;;
      *) die "unknown argument: $1" ;;
    esac
  done
  read_base "$d"
  local no
  no=$(next_no "$d")
  if is_instr "$d"; then
    # 지침 변경분은 커밋하지 않은 변경까지 담으므로 끝 커밋이 없다.
    [ -z "$endarg" ] || die "--head is only for non-instruction folders"
    instr_diff "$d" "$no"
  else
    # 안내 파일은 지침 작업에만 쓴다(일반 작업의 변경분은 기준 커밋부터 끝 커밋까지 전부다).
    { [ ${#guides[@]} = 0 ] && [ ${#drops[@]} = 0 ] && [ "$no_guides" = 0 ]; } ||
      die "--guide, --drop-guide, --no-guides are only for instruction folders (지침-)"
    work_diff "$d" "$no"
  fi
}

# 지침 작업 변경분. 안내 파일 목록은 둘째 줄에 적고, 다음 diff 때 가장 최근 변경분의 둘째 줄에서 다시 읽는다.
# 변경분 파일은 커밋되지 않아 다른 컴퓨터에는 없다. 검토 보고는 있는데 읽을 목록이 없으면 목록을 잃었을 수 있으므로
# --guide를 다시 주거나 --no-guides로 없다고 밝혀야 만든다.
instr_diff() {
  local d=$1 no=$2 prev line g x keep found list=() pub=() priv=() out log
  [ "$no_guides" = 1 ] && [ ${#guides[@]} -gt 0 ] && die "--no-guides cannot be used with --guide"
  # 목록은 둘째 줄에 공백으로 나눠 적으므로, 공백이 든 경로는 다음 diff에서 쪼개진다.
  for g in "${guides[@]}"; do
    [[ $g =~ [[:space:]] ]] && die "--guide path must not contain spaces: $g"
  done
  prev=$(ls "$d"/[0-9][0-9]-main-diff.txt 2> /dev/null | sort | tail -1)
  line=""
  [ -n "$prev" ] && line=$(sed -n 2p "$prev")
  if [ "$no_guides" = 1 ]; then
    # --no-guides는 목록을 잃었을 때 안내 파일이 없다고 밝히는 용도다. 앞 목록이 남아 있으면 실수로 비우지 않게 막는다.
    [[ $line == "안내 파일: "* ]] && [ "$line" != "안내 파일: 없음" ] &&
      die "the previous diff has a guide list (${line#안내 파일: }). Use --drop-guide <path> to remove a guide; --no-guides is only for a lost list"
    list=()
  elif [[ $line == "안내 파일: "* ]]; then
    [ "$line" = "안내 파일: 없음" ] || read -r -a list <<< "${line#안내 파일: }"
  elif ls "$d"/*-instruction-reviewer-review.md > /dev/null 2>&1 && [ ${#guides[@]} = 0 ]; then
    die "the guide list may be lost (a review exists but no previous diff with '안내 파일:' on line 2). Give --guide <path>... again, or --no-guides"
  fi
  for g in "${guides[@]}"; do
    found=0
    for x in "${list[@]}"; do [ "$x" = "$g" ] && found=1; done
    [ "$found" = 1 ] || list+=("$g")
  done
  for g in "${drops[@]}"; do
    keep=() found=0
    for x in "${list[@]}"; do if [ "$x" = "$g" ]; then found=1; else keep+=("$x"); fi; done
    [ "$found" = 1 ] || die "--drop-guide path is not in the guide list: $g"
    list=("${keep[@]}")
  done
  for g in "${list[@]}"; do
    case "$g" in private/*) priv+=("${g#private/}") ;; *) pub+=("$g") ;; esac
  done
  if [ ${#priv[@]} -gt 0 ]; then
    need_private
    [ -n "$PBASE" ] || die "private base commit ('비공개 저장소 첫 변경 전 HEAD:') not found in 01 file"
    git -C "$PRIV" rev-parse --verify -q "$PBASE^{commit}" > /dev/null || die "private base commit not found: $PBASE"
  fi
  # 잘못 적은 경로는 git diff가 빈 결과로 조용히 넘어가므로, 작업 트리에도 기준 커밋에도 없으면 막는다.
  for g in "${pub[@]}"; do
    [ -e "$ROOT/$g" ] || git -C "$ROOT" cat-file -e "$BASE:$g" 2> /dev/null || die "--guide path not found: $g"
  done
  for g in "${priv[@]}"; do
    [ -e "$PRIV/$g" ] || git -C "$PRIV" cat-file -e "$PBASE:$g" 2> /dev/null || die "--guide path not found: private/$g"
  done

  local paths=(.claude GEMINI.md .gemini "${pub[@]}")
  add_intent "$ROOT" "${paths[@]}"
  out="$d/$no-main-diff.txt"
  log=$(git -C "$ROOT" log --oneline "$BASE..HEAD" -- "${paths[@]}")
  {
    echo "기준 커밋: $BASE / HEAD: $(git -C "$ROOT" rev-parse --short HEAD) / 명령: git diff $BASE -- ${paths[*]} (커밋하지 않은 변경 포함, 새 파일은 git add -N 뒤)"
    if [ ${#list[@]} -gt 0 ]; then echo "안내 파일: ${list[*]}"; else echo "안내 파일: 없음"; fi
    echo "기준 커밋 뒤 커밋:"
    indent_log "$log"
    git -C "$ROOT" diff "$BASE" -- "${paths[@]}"
  } > "$out"
  if [ ${#priv[@]} -gt 0 ]; then
    add_intent "$PRIV" "${priv[@]}"
    log=$(git -C "$PRIV" log --oneline "$PBASE..HEAD" -- "${priv[@]}")
    {
      echo
      echo "비공개 저장소 기준 커밋: $PBASE / 명령: git -C private diff $PBASE -- ${priv[*]}"
      echo "비공개 기준 커밋 뒤 커밋:"
      indent_log "$log"
      git -C "$PRIV" diff "$PBASE" -- "${priv[@]}"
    } >> "$out"
  fi
  rel "$out"
}

# runner 결과 폴더 summary.txt 첫 줄의 40자리 커밋
summary_commit() {
  local r=${1%/} c
  [ -f "$r/summary.txt" ] || die "no summary.txt in $(rel "$r")"
  c=$(head -1 "$r/summary.txt" | grep -oE '[0-9a-f]{40}' | head -1)
  [ -n "$c" ] || die "no commit in the first line of $(rel "$r")/summary.txt"
  git -C "$ROOT" cat-file -e "$c^{commit}" 2> /dev/null || die "commit in $(rel "$r")/summary.txt not found: $c"
  echo "$c"
}

# 일반 작업 변경분. 끝 커밋은 --head, 없으면 구현 기록이 있을 때 번호가 가장 큰 runner 기록의 커밋, 그 전에는 HEAD.
# 다른 작업의 커밋이 뒤에 쌓여도 변경분이 runner 기록과 같은 코드를 가리키게 하려는 것이다.
work_diff() {
  local d=$1 no=$2 end r rdir tdir tc="" impl=0 es all tests tshort
  if [ -n "$endarg" ]; then
    end=$(git -C "$ROOT" rev-parse --verify -q "$endarg^{commit}") || die "--head is not a commit: $endarg"
  else
    # 구현 기록(-runner-test가 아닌 기록)이 생긴 뒤에만 runner 기록에서 정한다. 그 뒤에 테스트를 더했으면
    # 그 테스트 기록이 가장 최근이므로 종류와 관계없이 번호가 가장 큰 기록을 쓴다.
    # 작업 폴더 이름이나 저장소 경로에 -runner-test가 들어 있을 수 있으므로 runner 폴더 이름만 본다.
    for r in "$d"/[0-9][0-9]-runner-*/; do
      [ -d "$r" ] || continue
      case $(basename "$r") in [0-9][0-9]-runner-test*) ;; *) impl=1 ;; esac
    done
    rdir=""
    [ "$impl" = 1 ] && rdir=$(ls -d "$d"/[0-9][0-9]-runner-*/ 2> /dev/null | sort | tail -1)
    if [ -n "$rdir" ]; then
      end=$(summary_commit "$rdir") || exit 2
    else
      end=$(git -C "$ROOT" rev-parse HEAD)
    fi
  fi
  es=$(git -C "$ROOT" rev-parse --short "$end")
  # 테스트 커밋은 번호가 가장 큰 -runner-test 기록의 summary.txt 첫 줄에서 읽는다.
  tdir=$(ls -d "$d"/[0-9][0-9]-runner-test*/ 2> /dev/null | sort | tail -1)
  if [ -n "$tdir" ]; then
    tc=$(summary_commit "$tdir") || exit 2
  fi
  all="$d/$no-main-diff-all.txt"
  {
    echo "기준 커밋: $BASE / HEAD: $es / 명령: git diff $BASE..$es"
    git -C "$ROOT" diff "$BASE..$end"
  } > "$all"
  rel "$all"
  if [ -n "$tc" ]; then
    tests="$d/$no-main-diff-tests.txt"
    tshort=$(git -C "$ROOT" rev-parse --short "$tc")
    {
      echo "테스트 커밋: $tshort / HEAD: $es / 명령: git diff $tshort..$es -- ${TEST_PATHS[*]}"
      git -C "$ROOT" diff "$tc..$end" -- "${TEST_PATHS[@]}"
    } > "$tests"
    rel "$tests"
  fi
}

# 폴더 한 줄 요약: 이름, 파일 수, 마지막 파일
folder_line() {
  local f=$1 indent=$2 count last
  count=$(ls -1 "$f" | wc -l | tr -d ' ')
  last=$(ls -1 "$f" | sort | tail -1)
  echo "$indent$(basename "$f")  (${count}개, 마지막: ${last:-없음})"
}

cmd_status() {
  local all=0
  case "${1:-}" in --all) all=1 ;; "") ;; *) die "unknown argument: $1" ;; esac
  need_private

  local folders=() f c
  while IFS= read -r f; do folders+=("$f"); done < <(ls -1d "$WORK"/[0-9][0-9][0-9]-*/ 2>/dev/null | sort)
  # ${a[@]: -5}는 원소가 5개보다 적으면 빈 값이 되므로 시작 위치를 계산한다.
  if [ "$all" != 1 ] && [ ${#folders[@]} -gt 5 ]; then folders=("${folders[@]:$((${#folders[@]} - 5))}"); fi
  echo "## 작업 폴더$([ "$all" = 1 ] && echo " (전부)" || echo " (최근 5개)")"
  for f in "${folders[@]}"; do
    f=${f%/}
    folder_line "$f" ""
    # 자식 폴더(두 자리 번호, runner 기록 폴더는 빼고)
    for c in "$f"/[0-9][0-9]-*/; do
      [ -d "$c" ] || continue
      c=${c%/}
      is_runner_name "$(basename "$c")" && continue
      folder_line "$c" "    "
    done
  done

  echo
  echo "## 비공개 저장소에 커밋하지 않은 작업 폴더 파일"
  local pending
  pending=$(git -C "$PRIV" -c core.quotepath=false status --short --untracked-files=all -- work/)
  if [ -n "$pending" ]; then echo "$pending" | sed 's/^/  /'; else echo "  없음"; fi

  echo
  echo "## push 안 된 커밋"
  local repo label
  for repo in "$ROOT" "$PRIV"; do
    if [ "$repo" = "$ROOT" ]; then label="공개 저장소"; else label="비공개 저장소"; fi
    if git -C "$repo" rev-parse --verify -q origin/main > /dev/null; then
      echo "  $label: $(git -C "$repo" rev-list --count origin/main..HEAD)개"
    else
      echo "  $label: 알 수 없음(origin/main 없음)"
    fi
  done
}

# ---------------------------------------------------------------- run

# run이 고르는 항목. 이 순서로 돌린다.
RUN_ITEMS=(backend-test db-check rules-test script-tests web-test web-build mobile-typecheck mobile-lint mobile-test actionlint ops-syntax compose-config claude-config llm-smoke)
# Docker가 있어야 하는 항목
DOCKER_ITEMS=" backend-test db-check llm-smoke actionlint "
# 클라이언트(웹·모바일)의 무거운 검증 항목. Docker와 따로 잠근다.
CLIENT_ITEMS=" web-test web-build mobile-typecheck mobile-lint mobile-test "

# 바뀐 경로 하나에 해당하는 항목(공백으로 나눔). 확인이 필요 없는 경로는 "-", nginx는 "nginx", 규칙이 없으면 빈 값.
# case의 *는 /도 맞추므로 하위 폴더까지 포함한다.
path_items() {
  case "$1" in
    docs/* | *.md | .claude/agents/* | .claude/skills/* | .claude/CLAUDE.md | .gemini/* | .agents/* | private/*) echo - ;;
    apps/backend/src/main/resources/db/migration/* | apps/backend/src/main/resources/application*.yml) echo "backend-test db-check" ;;
    apps/backend/*) echo backend-test ;;
    scripts/feedback-quality/* | scripts/run-feedback-quality-check.mjs) echo rules-test ;;
    scripts/dev/*) echo script-tests ;;
    apps/frontend/* | package.json | package-lock.json) echo "web-test web-build" ;;
    apps/mobile/*) echo "mobile-typecheck mobile-lint mobile-test" ;;
    .github/workflows/*) echo actionlint ;;
    scripts/ops/*) echo ops-syntax ;;
    docker-compose*.yml) echo compose-config ;;
    .claude/hooks/* | .claude/settings.json) echo claude-config ;;
    infra/nginx/*) echo nginx ;;
    *) echo "" ;;
  esac
}

# 테스트 경로. check가 고치기 전 기록보다 먼저 바뀌어도 되는 경로로 본다(문서·지침과 함께).
test_path() {
  case "$1" in
    apps/backend/src/test/* | apps/frontend/tests/* | apps/mobile/tests/* | scripts/dev/tests/* | scripts/feedback-quality/rules.test.mjs) return 0 ;;
  esac
  return 1
}

# 문장 피드백 LLM이 바뀌었을 수 있는 경로. LLM 회귀는 비용과 사용자 승인 때문에 경로로 돌리지 않고 NEEDS로만 알린다.
llm_path() {
  case "$1" in
    scripts/feedback-quality/cases.smoke.json) return 0 ;;
    apps/backend/*) case "${1##*/}" in *Feedback* | *Mission* | *Canonical*) return 0 ;; esac ;;
  esac
  return 1
}

# 잠금 폴더 경로($1 이름). mkdir이 원자적이라 둘이 함께 잡지 못한다. 저장소의 .git 안에 둔다.
lock_path() {
  local g
  g=$(git -C "$ROOT" rev-parse --git-common-dir 2> /dev/null) || die "not a git repository: $ROOT"
  case "$g" in /* | [A-Za-z]:*) ;; *) g="$ROOT/$g" ;; esac
  echo "$g/$1"
}

# 잠금을 한 번 시도한다. 다른 프로세스가 잡고 있으면 1. 잡은 프로세스가 이미 없으면(남은 잠금) 치우고 잡는다.
# pid 파일이 아직 없으면 방금 잡은 참일 수 있으므로 잡혀 있는 것으로 본다.
try_lock() {
  local l=$1 pid
  if mkdir "$l" 2> /dev/null; then echo $$ > "$l/pid"; return 0; fi
  pid=$(cat "$l/pid" 2> /dev/null)
  [ -n "$pid" ] || return 1
  kill -0 "$pid" 2> /dev/null && return 1
  rm -rf "$l"
  mkdir "$l" 2> /dev/null || return 1
  echo $$ > "$l/pid"
}

# 잠금을 잡는다($1 경로). 잡혀 있으면 WORK_LOCK_WAIT_SEC초(기본 1800, 0이면 기다리지 않고 바로 1)까지
# WORK_LOCK_POLL_SEC초(기본 3)마다 다시 시도한다. 기다리기 시작할 때 stderr에 한 번만 안내한다. 끝내 못 잡으면 1.
acquire_lock() {
  local l=$1 wait=${WORK_LOCK_WAIT_SEC:-1800} poll=${WORK_LOCK_POLL_SEC:-3} waited=0 notified=0
  [[ $wait =~ ^[0-9]+$ ]] || die "WORK_LOCK_WAIT_SEC must be a non-negative integer: $wait"
  [[ $poll =~ ^[1-9][0-9]*$ ]] || die "WORK_LOCK_POLL_SEC must be a positive integer: $poll"
  while ! try_lock "$l"; do
    [ "$waited" -lt "$wait" ] || return 1
    if [ "$notified" = 0 ]; then
      echo "work.sh: another work.sh run holds the lock (pid $(cat "$l/pid" 2> /dev/null), lock $l); waiting up to ${wait}s" >&2
      notified=1
    fi
    sleep "$poll"
    waited=$((waited + poll))
  done
}

# run이 잡는 잠금 경로 목록. 잡으려는 경로를 먼저 넣어 두고, 풀 때는 pid가 이 프로세스일 때만 지운다.
RUN_LOCKS=()
release_run_locks() {
  local l
  for l in ${RUN_LOCKS[@]+"${RUN_LOCKS[@]}"}; do
    if [ "$(cat "$l/pid" 2> /dev/null)" = "$$" ]; then rm -rf "$l"; fi
  done
}
# run 잠금 하나를 잡는다($1 이름). 못 잡으면 메시지와 함께 종료 코드 2.
acquire_run_lock() {
  local l
  l=$(lock_path "$1") || exit 2
  RUN_LOCKS+=("$l")
  acquire_lock "$l" || die "another work.sh run is running (pid $(cat "$l/pid" 2> /dev/null), lock $l; gave up after ${WORK_LOCK_WAIT_SEC:-1800}s)"
}

# 경로 인자를 절대경로로(저장소 루트 기준). 파일이 없으면 멈춘다.
abs_file() {
  local f=$1
  case "$f" in /* | [A-Za-z]:*) ;; *) f="$ROOT/$f" ;; esac
  [ -f "$f" ] || die "file not found: $1"
  echo "$f"
}

# 항목 하나를 돌려 기록 파일($2)에 남긴다. 첫 줄은 명령, HEAD, 커밋하지 않은 변경 수.
run_item() {
  local it=$1 f=$2 rc=0 t npm=npm
  # Windows에서는 npm.cmd(Git Bash에서도 종료 코드가 제대로 나온다)
  [ -n "${WINDIR:-}" ] && npm=npm.cmd
  hdr() { echo "# $1 | HEAD $RUN_HEAD | uncommitted $RUN_DIRTY" > "$f"; }
  case "$it" in
    backend-test)
      # Git Bash에서 gradlew.bat은 실패해도 종료 코드 0이라 ./gradlew를 쓴다. --rerun이 없으면 앞 결과가 남아 있을 때
      # Gradle이 테스트를 돌리지 않는다(UP-TO-DATE).
      hdr "cd apps/backend && bash ./gradlew test --no-daemon --rerun${RUN_TESTS[*]:+ ${RUN_TESTS[*]}}"
      (cd "$ROOT/apps/backend" && bash ./gradlew test --no-daemon --rerun "${RUN_TESTS[@]}") >> "$f" 2>&1 || rc=1
      ;;
    db-check)
      hdr "bash scripts/dev/check-db-migrations.sh --out <기록 폴더>/db${RUN_DB_ARGS[*]:+ ${RUN_DB_ARGS[*]}}"
      (cd "$ROOT" && bash scripts/dev/check-db-migrations.sh --out "$RUN_DIR/db" "${RUN_DB_ARGS[@]}") >> "$f" 2>&1 || rc=1
      ;;
    rules-test)
      hdr "node --test scripts/feedback-quality/rules.test.mjs"
      (cd "$ROOT" && node --test scripts/feedback-quality/rules.test.mjs) >> "$f" 2>&1 || rc=1
      ;;
    script-tests)
      hdr "bash scripts/dev/tests/*.test.sh (하나씩)"
      for t in "$ROOT"/scripts/dev/tests/*.test.sh; do
        [ -f "$t" ] || continue
        echo "## bash ${t#"$ROOT"/}" >> "$f"
        (cd "$ROOT" && bash "$t") >> "$f" 2>&1 || { rc=1; echo "## FAIL ${t#"$ROOT"/}" >> "$f"; }
      done
      ;;
    web-test)
      hdr "$npm run test --workspace @english-learning/frontend"
      (cd "$ROOT" && $npm run test --workspace @english-learning/frontend) >> "$f" 2>&1 || rc=1
      ;;
    web-build)
      hdr "$npm run build --workspace @english-learning/frontend"
      (cd "$ROOT" && $npm run build --workspace @english-learning/frontend) >> "$f" 2>&1 || rc=1
      ;;
    mobile-typecheck)
      hdr "cd apps/mobile && $npm run typecheck"
      (cd "$ROOT/apps/mobile" && $npm run typecheck) >> "$f" 2>&1 || rc=1
      ;;
    mobile-lint)
      hdr "cd apps/mobile && $npm run lint"
      (cd "$ROOT/apps/mobile" && $npm run lint) >> "$f" 2>&1 || rc=1
      ;;
    mobile-test)
      hdr "cd apps/mobile && $npm run test -- ${JEST_ARGS[*]}"
      (cd "$ROOT/apps/mobile" && $npm run test -- "${JEST_ARGS[@]}") >> "$f" 2>&1 || rc=1
      ;;
    actionlint)
      hdr "docker run --rm -v <저장소>:/repo -w /repo rhysd/actionlint:1.7.7 -no-color"
      (cd "$ROOT" && MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W 2> /dev/null || pwd)":/repo -w /repo rhysd/actionlint:1.7.7 -no-color) >> "$f" 2>&1 || rc=1
      ;;
    ops-syntax)
      hdr "bash -n scripts/ops/*.sh"
      for t in "$ROOT"/scripts/ops/*.sh; do
        [ -f "$t" ] || continue
        bash -n "$t" >> "$f" 2>&1 || { rc=1; echo "FAIL ${t#"$ROOT"/}" >> "$f"; }
      done
      ;;
    compose-config)
      hdr "docker compose config -q"
      (cd "$ROOT" && docker compose config -q) >> "$f" 2>&1 || rc=1
      ;;
    claude-config)
      # ast.parse는 캐시 파일을 남기지 않는다.
      hdr "python ast.parse(.claude/hooks/*.py) && node JSON.parse(.claude/settings.json)"
      (cd "$ROOT" && python -c "import ast, sys; [ast.parse(open(p, encoding='utf-8').read(), p) for p in sys.argv[1:]]" .claude/hooks/*.py &&
        node -e "JSON.parse(require('fs').readFileSync('.claude/settings.json', 'utf8'))") >> "$f" 2>&1 || rc=1
      ;;
    llm-smoke)
      hdr "bash scripts/dev/run-llm-smoke.sh --out <기록 폴더>/llm --expect-requests $RUN_APPROVED${RUN_LLM_ARGS[*]:+ ${RUN_LLM_ARGS[*]}}"
      (cd "$ROOT" && bash scripts/dev/run-llm-smoke.sh --out "$RUN_DIR/llm" --expect-requests "$RUN_APPROVED" "${RUN_LLM_ARGS[@]}") >> "$f" 2>&1 || rc=1
      ;;
  esac
  return $rc
}

# 임시 컨테이너와 백엔드가 남았는지 본다. 남았으면 FAIL 줄을 출력하고 1을 돌려준다. netstat이 없으면 NOTE 줄을 더한다.
# 깨끗하면 아무것도 출력하지 않는다. 컨테이너 이름은 줄 어디에 있든 wl-check-로 시작하는 낱말을 찾는다.
run_cleanup_check() {
  local out left="" names pids note=""
  if out=$(docker ps -a --format '{{.Names}}' 2>&1); then
    names=$(echo "$out" | grep -oE '(^|[[:space:]])wl-check-[^[:space:]]*' | tr -d ' \t\r' | sort -u | tr '\n' ' ' | sed 's/ $//')
    left=$names
  else
    left="docker ps failed"
  fi
  if command -v netstat > /dev/null 2>&1; then
    pids=$(netstat -ano 2> /dev/null | grep ":18080 .*LISTENING" | awk '{print $NF}' | tr -d '\r' | sort -u | tr '\n' ' ' | sed 's/ $//')
    [ -n "$pids" ] && left="${left:+$left; }port 18080 LISTENING pid $pids"
  else
    note="NOTE cleanup: netstat not found; port 18080 not checked"
  fi
  [ -n "$left" ] && echo "FAIL cleanup: $left"
  [ -n "$note" ] && echo "$note"
  [ -z "$left" ]
}

cmd_run() {
  [ $# -ge 1 ] || { usage >&2; exit 2; }
  local d dir_arg=$1 base="" name="" only="" tables="" api="" t it p its x
  RUN_TESTS=() RUN_DB_ARGS=() RUN_LLM_ARGS=() RUN_APPROVED=""
  # --base를 주면 폴더가 아직 없어도 된다(기록을 남길 때 만든다).
  case " $* " in *" --base "*) ;; *) d=$(abs_dir "$1") || exit 2 ;; esac
  shift
  while [ $# -gt 0 ]; do
    case "$1" in
      --name | --base | --only | --tests | --db-tables | --db-api | --llm-approved | --llm-cases)
        [ -n "${2:-}" ] || die "$1 needs a value"
        case "$1" in
          --name) name=$2 ;;
          --base) base=$2 ;;
          --only) only=$2 ;;
          --tests) RUN_TESTS+=(--tests "$2") ;;
          --db-tables) tables=$2 ;;
          --db-api) api=$(abs_file "$2") || exit 2 ;;
          --llm-approved) RUN_APPROVED=$2 ;;
          --llm-cases) x=$(abs_file "$2") || exit 2; RUN_LLM_ARGS+=(--cases "$x") ;;
        esac
        shift 2
        ;;
      *) die "unknown argument: $1" ;;
    esac
  done
  [ -n "$name" ] || die "--name is required (NN-runner-<name>/)"
  [[ $name =~ ^[a-z0-9][a-z0-9-]*$ ]] || die "--name must use lowercase letters, digits and -: $name"
  if [ -n "$RUN_APPROVED" ]; then
    [[ $RUN_APPROVED =~ ^[1-9][0-9]*$ ]] || die "--llm-approved needs a positive number of requests: $RUN_APPROVED"
  else
    [ ${#RUN_LLM_ARGS[@]} = 0 ] || die "--llm-cases needs --llm-approved"
  fi
  if [ -n "$base" ]; then
    BASE=$(git -C "$ROOT" rev-parse --verify -q "$base^{commit}") || die "base commit not found: $base"
    case "$dir_arg" in /* | [A-Za-z]:*) ;; *) dir_arg="$ROOT/$dir_arg" ;; esac
  else
    read_base "$d"
  fi
  [ -z "$(git -C "$ROOT" status --short)" ] || die "uncommitted changes in the repository; commit them before run"

  JEST_WORKERS=${WORK_JEST_MAX_WORKERS:-4}
  [[ $JEST_WORKERS =~ ^[1-9][0-9]*$ ]] || die "WORK_JEST_MAX_WORKERS must be a positive integer: $JEST_WORKERS"
  JEST_SILENT=${WORK_JEST_SILENT:-1}
  [[ $JEST_SILENT =~ ^[01]$ ]] || die "WORK_JEST_SILENT must be 0 or 1: $JEST_SILENT"
  JEST_ARGS=(--maxWorkers="$JEST_WORKERS")
  [ "$JEST_SILENT" = 1 ] && JEST_ARGS+=(--silent)

  # 항목 고르기
  local selected=" " needs=() notes=() llm_files=() nginx=0
  if [ -n "$only" ]; then
    for it in ${only//,/ }; do
      case " ${RUN_ITEMS[*]} " in *" $it "*) ;; *) die "unknown item in --only: $it (items: ${RUN_ITEMS[*]})" ;; esac
      [ "$it" = llm-smoke ] && [ -z "$RUN_APPROVED" ] && die "--only llm-smoke needs --llm-approved"
      selected+="$it "
    done
  else
    while IFS= read -r p; do
      [ -n "$p" ] || continue
      its=$(path_items "$p")
      case "$its" in
        -) ;;
        nginx) nginx=1 ;;
        "") notes+=("NOTE unmatched $p") ;;
        *) for it in $its; do case "$selected" in *" $it "*) ;; *) selected+="$it " ;; esac; done ;;
      esac
      llm_path "$p" && llm_files+=("$p")
    # --no-renames: 다른 영역으로 옮긴 파일은 옛 경로(지운 쪽)도 나오게 해, 옛 영역의 확인도 고른다.
    done < <(git -C "$ROOT" -c core.quotepath=false diff --no-renames --name-only "$BASE..HEAD")
    [ "$nginx" = 1 ] && needs+=("NEEDS nginx-syntax infra/nginx changed; nginx -t is not run automatically")
    [ -z "$RUN_APPROVED" ] && [ ${#llm_files[@]} -gt 0 ] &&
      needs+=("NEEDS llm-smoke sentence feedback LLM may have changed (${llm_files[*]}); run with --llm-approved <requests> after user approval")
  fi
  if [ -n "$RUN_APPROVED" ]; then
    case "$selected" in *" llm-smoke "*) ;; *) selected+="llm-smoke " ;; esac
  fi
  if [ ${#RUN_TESTS[@]} -gt 0 ]; then
    case "$selected" in *" backend-test "*) ;; *) die "--tests needs backend-test to be run" ;; esac
  fi
  if [ -n "$tables" ] || [ -n "$api" ]; then
    case "$selected" in *" db-check "*) ;; *) die "--db-tables and --db-api need db-check to be run" ;; esac
    [ -n "$tables" ] && RUN_DB_ARGS+=(--tables "$tables")
    [ -n "$api" ] && RUN_DB_ARGS+=(--api "$api")
  fi

  # 잠금: 고른 항목에 필요한 것만, 항상 docker -> client 순서로 잡는다(둘 다 필요한 run끼리 서로 기다리지 않게).
  # 가벼운 정적 검사만 고르면 잠그지 않는다. 끝나면(멈춰도) 이 프로세스가 잡은 잠금만 푼다.
  local need_docker_lock=0 need_client_lock=0
  for it in $selected; do
    case "$DOCKER_ITEMS" in *" $it "*) need_docker_lock=1 ;; esac
    case "$CLIENT_ITEMS" in *" $it "*) need_client_lock=1 ;; esac
  done
  RUN_LOCKS=()
  trap release_run_locks EXIT
  [ "$need_docker_lock" = 1 ] && { acquire_run_lock work-run-docker.lock || exit 2; }
  [ "$need_client_lock" = 1 ] && { acquire_run_lock work-run-client.lock || exit 2; }

  # 기록 폴더
  if [ -n "$base" ]; then
    mkdir -p "$dir_arg" || die "cannot create $dir_arg"
    d=$(abs_dir "$dir_arg") || exit 2
  fi
  RUN_DIR="$d/$(next_no "$d")-runner-$name"
  mkdir "$RUN_DIR" || die "cannot create $RUN_DIR"
  RUN_HEAD=$(git -C "$ROOT" rev-parse HEAD)
  RUN_DIRTY=$(git -C "$ROOT" status --short | wc -l | tr -d ' ')
  local summary="$RUN_DIR/summary.txt" failed=0 docker_ok=1 need_docker=0 msg local_backend=0
  echo "HEAD $RUN_HEAD | uncommitted $RUN_DIRTY" > "$summary"

  for it in $selected; do case "$DOCKER_ITEMS" in *" $it "*) need_docker=1 ;; esac; done
  if [ "$need_docker" = 1 ]; then
    if msg=$(bash "$ROOT/scripts/dev/ensure-docker.sh" 2>&1); then
      echo "OK $msg" >> "$summary"
    else
      echo "FAIL $msg" >> "$summary"
      docker_ok=0 failed=1
    fi
  fi

  for it in "${RUN_ITEMS[@]}"; do
    case "$selected" in *" $it "*) ;; *) continue ;; esac
    if [ "$docker_ok" = 0 ] && [[ $DOCKER_ITEMS == *" $it "* ]]; then
      # 돌리지 않았어도 summary는 FAIL <항목> <기록 파일> 모양으로 두고, 기록 파일에 이유를 적는다.
      { echo "# not run | HEAD $RUN_HEAD | uncommitted $RUN_DIRTY"; echo "not run: docker is not available (see the docker line in summary.txt)"; } > "$RUN_DIR/$it.txt"
      echo "FAIL $it $it.txt" >> "$summary"
      continue
    fi
    echo "running $it ..."
    case "$it" in db-check | llm-smoke) local_backend=1 ;; esac
    if run_item "$it" "$RUN_DIR/$it.txt"; then
      echo "OK $it $it.txt" >> "$summary"
    else
      echo "FAIL $it $it.txt" >> "$summary"
      failed=1
    fi
  done
  # 마이그레이션 확인과 LLM 회귀는 임시 컨테이너(wl-check-*)와 백엔드(18080)를 띄운다. 스크립트가 끝날 때 지우지만,
  # 남았으면 다음 확인이 "다른 확인이 돌고 있다"로 멈추므로 여기서 본다. 깨끗하면 줄을 남기지 않는다. 지우지는 않는다.
  if [ "$local_backend" = 1 ]; then
    if msg=$(run_cleanup_check); then :; else failed=1; fi
    [ -n "$msg" ] && echo "$msg" >> "$summary"
  fi
  for x in "${needs[@]}" "${notes[@]}"; do echo "$x" >> "$summary"; done

  rel "$RUN_DIR"
  cat "$summary"
  [ "$failed" = 1 ] && exit 1
  [ ${#needs[@]} -gt 0 ] && exit 3
  exit 0
}

# ---------------------------------------------------------------- check

cmd_check() {
  [ $# = 1 ] || { usage >&2; exit 2; }
  local d f rp lines n pc pts piso fc fts fiso cur name s rec rn line rdir diff rcommit dhead failed=0 first
  d=$(abs_dir "$1") || exit 2
  need_private
  read_base "$d"
  say() { echo "$*"; [ "$1" = FAIL ] && failed=1; return 0; }

  # qa의 1단계 결과는 구현보다 먼저 한 번만 커밋돼야 한다. 구현 커밋은 기준 커밋 뒤 커밋 중 확인이 필요 없는
  # 경로(문서·지침)만 바꾼 커밋을 뺀 첫 커밋이다(034 결정 M: 그 사이에 지침 커밋이 끼어도 잘못 FAIL하지 않게).
  local c cts ciso p docs_only
  first=""
  while read -r c cts ciso; do
    [ -n "$c" ] || continue
    docs_only=1
    while IFS= read -r p; do
      [ -n "$p" ] || continue
      [ "$(path_items "$p")" = - ] || { docs_only=0; break; }
    done < <(git -C "$ROOT" -c core.quotepath=false diff-tree --no-commit-id --name-only -r "$c")
    if [ "$docs_only" = 0 ]; then first="$c $cts $ciso"; break; fi
  done < <(git -C "$ROOT" log --reverse --format='%H %ct %cI' "$BASE..HEAD")
  for f in "$d"/[0-9][0-9]-qa-scenarios.md "$d"/[0-9][0-9]-qa-cases-target.json; do
    [ -f "$f" ] || continue
    rp=${f#"$PRIV"/}
    lines=$(git -C "$PRIV" log --format='%H %ct %cI' -- "$rp")
    n=$(printf '%s' "$lines" | grep -c .)
    if [ "$n" = 0 ]; then
      say FAIL "$(basename "$f"): not committed in private"
      continue
    fi
    if [ "$n" -gt 1 ]; then
      say FAIL "$(basename "$f"): changed after its first commit ($n commits)"
      continue
    fi
    read -r pc pts piso <<< "$lines"
    if [ -z "$first" ]; then
      say OK "$(basename "$f"): committed ${pc:0:7} $piso; no implementation commit after the base yet"
      continue
    fi
    read -r fc fts fiso <<< "$first"
    if [ "$pts" -lt "$fts" ]; then
      say OK "$(basename "$f"): committed ${pc:0:7} $piso, before the first implementation commit ${fc:0:7} $fiso"
    else
      say FAIL "$(basename "$f"): committed ${pc:0:7} $piso, not before the first implementation commit ${fc:0:7} $fiso"
    fi
  done

  # 고치기 전 기록(기존 코드 흐름의 NN-runner-test)은 고치기 전 코드에서 돌아야 한다. 기준 커밋부터 그 기록의
  # 커밋까지 테스트·문서 밖의 경로가 바뀌었으면 구현이 먼저 들어간 것이다. 새 기능(시나리오가 있음)은 구현 뒤에
  # 테스트 기록을 남기므로 보지 않는다. work.sh run 형식이 아닌 옛 기록도 보지 않는다.
  local h bad
  if ! ls "$d"/[0-9][0-9]-qa-scenarios.md > /dev/null 2>&1; then
    for rdir in "$d"/[0-9][0-9]-runner-test/; do
      [ -f "$rdir/summary.txt" ] || continue
      rn=$(basename "$rdir")
      h=$(head -1 "$rdir/summary.txt" | tr -d '\r' | sed -nE 's/^HEAD ([0-9a-f]{40}) \| uncommitted [0-9]+$/\1/p')
      [ -n "$h" ] || continue
      if ! git -C "$ROOT" cat-file -e "$h^{commit}" 2> /dev/null; then
        say FAIL "$rn: commit ${h:0:7} not found"
        continue
      fi
      bad=()
      while IFS= read -r p; do
        [ -n "$p" ] || continue
        test_path "$p" && continue
        [ "$(path_items "$p")" = - ] && continue
        bad+=("$p")
      done < <(git -C "$ROOT" -c core.quotepath=false diff --no-renames --name-only "$BASE" "$h")
      if [ ${#bad[@]} = 0 ]; then
        say OK "$rn: only test paths changed before the pre-fix record"
      else
        say FAIL "$rn: non-test paths changed before the pre-fix record: ${bad[*]}"
      fi
    done
  fi

  # 겨냥 케이스 sha256: 지금 파일 = 1단계 보고에 적은 값 = 실행 기록에 남은 값
  for f in "$d"/[0-9][0-9]-qa-cases-target.json; do
    [ -f "$f" ] || continue
    cur=$(sha256sum "$f" | cut -d' ' -f1)
    # 보고는 둘 중 하나만 있을 수 있다(버그 수정은 -qa-tests.md뿐). cat으로 이으면 없는 파일 때문에 pipefail로
    # 실패하므로 grep에 파일을 바로 준다. -s는 없는 파일 오류를 숨기고, -q는 찾으면 오류가 있어도 0이다.
    if grep -qsF "$cur" -- "$d"/[0-9][0-9]-qa-scenarios.md "$d"/[0-9][0-9]-qa-tests.md; then
      say OK "$(basename "$f"): sha256 $cur is in the phase-1 report"
    else
      say FAIL "$(basename "$f"): sha256 $cur is not in -qa-scenarios.md or -qa-tests.md"
    fi
    name=$(basename "$f" .json)
    local seen=0
    for s in "$d"/[0-9][0-9]-runner-*/llm/summary.txt; do
      [ -f "$s" ] || continue
      rec=$(grep -F "cases valid ($name)" "$s" | grep -oE '[0-9a-f]{64}' | head -1)
      [ -n "$rec" ] || continue
      seen=1
      rn=$(basename "$(dirname "$(dirname "$s")")")
      if [ "$rec" = "$cur" ]; then
        say OK "$(basename "$f"): $rn ran the same file"
      else
        say FAIL "$(basename "$f"): $rn ran sha256 $rec, the file is now $cur"
      fi
    done
    [ "$seen" = 1 ] || say NOTE "$(basename "$f"): no LLM run record yet"
  done

  # 실행 기록마다 커밋하지 않은 변경 수(첫 줄의 마지막 숫자)가 0
  for rdir in "$d"/[0-9][0-9]-runner-*/; do
    [ -d "$rdir" ] || continue
    rn=$(basename "$rdir")
    s="$rdir/summary.txt"
    if [ ! -f "$s" ]; then
      say NOTE "$rn: no summary.txt"
      continue
    fi
    line=$(head -1 "$s" | tr -d '\r')
    n=$(echo "$line" | sed -nE 's/.*[^0-9a-f]([0-9]+)[^0-9]*$/\1/p')
    if [ -z "$n" ]; then
      say NOTE "$rn: cannot read the uncommitted count from: $line"
    elif [ "$n" = 0 ]; then
      say OK "$rn: uncommitted 0"
    else
      say FAIL "$rn: uncommitted $n"
    fi
  done

  # 가장 큰 실행 기록의 커밋 = 가장 최근 전체 변경분의 HEAD
  rdir=$(ls -d "$d"/[0-9][0-9]-runner-*/ 2> /dev/null | sort | tail -1)
  diff=$(ls "$d"/[0-9][0-9]-main-diff-all.txt 2> /dev/null | sort | tail -1)
  if [ -n "$rdir" ] && [ -n "$diff" ]; then
    rcommit=$(head -1 "$rdir/summary.txt" 2> /dev/null | grep -oE '[0-9a-f]{40}' | head -1)
    dhead=$(head -1 "$diff" | sed -nE 's/.*HEAD: ([0-9a-f]+).*/\1/p')
    if [ -n "$rcommit" ] && [ -n "$dhead" ] && [ "${rcommit#"$dhead"}" != "$rcommit" ]; then
      say OK "$(basename "$rdir") commit ${rcommit:0:7} = HEAD of $(basename "$diff")"
    else
      say FAIL "$(basename "$rdir") commit ${rcommit:-?} != HEAD of $(basename "$diff") (${dhead:-?})"
    fi
  fi
  [ "$failed" = 1 ] && exit 1
  exit 0
}

cmd=${1:-}
[ $# -gt 0 ] && shift
case "$cmd" in
  new) cmd_new "$@" ;;
  next) cmd_next "$@" ;;
  diff) cmd_diff "$@" ;;
  status) cmd_status "$@" ;;
  run) cmd_run "$@" ;;
  check) cmd_check "$@" ;;
  *) usage >&2; exit 2 ;;
esac
