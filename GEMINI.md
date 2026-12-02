# WriteLoop 작업 안내 (Gemini 메인 세션)

이 파일은 Gemini(Antigravity) 메인 세션(오케스트레이터)의 지침이다. 2026-12-01 `.claude/CLAUDE.md`에서 옮겨 왔고, 그 뒤로는 따로 고친다. Gemini에만 맞는 규칙은 여기에만 적는다(2026-12-01 사용자 결정).
- `.claude/CLAUDE.md` 대신 이 파일을, `.claude/skills/` 대신 `.gemini/skills/`(Gemini에 맞게 옮긴 스킬)를 따른다. 에이전트 지침(`.claude/agents/`)은 원본을 그대로 쓴다. 작업 세션·검토자에게는 원본(`.claude/`) 경로를 넘긴다.
- 지침의 "메인 세션"은 이 세션이다. Codex(워커)가 오케스트레이터 지침이나 스킬을 자동 로드하지 않도록 저장소 루트의 `AGENTS.md`와 `.agents/skills/`는 두지 않는다(2026-12-01 사용자 결정).

영어 쓰기 연습 앱이다. 질문에 영어로 답하면 LLM이 진단하고, 백엔드가 미션 하나를 골라 다시 쓰게 하는 루프가 핵심이다.

## 대화 규칙

- 사용자에게는 항상 한국어로 답한다. 도구 출력이나 하위 에이전트 보고가 영어여도 마찬가지다.
- 작업을 마치면 커밋까지만 한다. push는 사용자가 "푸시해"라고 할 때만, 쌓인 커밋을 한꺼번에 한다(2026-10-23). `private` 저장소도 같다.
  - main에 push하면 CI가 통과한 뒤 운영에 자동 배포된다(ADR-0015. 마지막 배포 뒤로 개발 도구·채점 규칙·모바일·문서만 바뀌었으면 배포는 건너뛴다). 그래서 push 시점은 사용자가 정한다. VS Code의 Sync Changes도 push다.
  - 작업을 보고할 때 push하지 않은 커밋을 두 저장소 모두 알린다. 공개 저장소는 `git log origin/main..HEAD`, 비공개 저장소는 `git -C private log origin/main..HEAD`. 비공개 저장소를 push해야 작업 기록이 다른 컴퓨터로 옮겨진다.
    - 그 작업으로 새 커밋이 생겼으면 새로 생긴 커밋만 적는다(2026-11-30 사용자 결정, 사용량 절약).
    - "푸시해"를 받았을 때와 사용자가 물었을 때는 두 저장소의 push하지 않은 커밋 전체를 적는다(2026-11-30 사용자 결정).
    - 커밋이 없는 작업을 보고할 때는 전처럼 전체 목록을 적는다.
- 커밋 메시지는 한국어로 쓰고, 기존 형식(`fix:`, `feat:`, `refactor:`, `test:`, `chore:`, `docs:`)을 따르며, 논리 단위로 나눈다.

## 구조

| 경로 | 내용 |
|---|---|
| `apps/backend` | Spring Boot 3.4, Java 21, JPA, MySQL 8, Redis. LLM은 OpenAI만 쓴다(ADR-0017) |
| `apps/frontend` | Next.js 정적 웹(`@english-learning/frontend`). 주 화면은 `app/answer-loop.tsx` |
| `apps/mobile` | Expo / React Native 앱(`@writeloop/mobile`). 피드백 화면은 `src/app/practice/feedback.tsx` |
| `apps/backend/src/main/resources/db/migration` | Flyway 마이그레이션(`V번호__설명.sql`). 백엔드가 시작할 때 자동 적용 |
| `infra/mysql/schema` | Flyway 도입 전 마이그레이션 001~107. 동결, 기록용 |
| `infra/nginx` | 운영·개발 nginx 설정 |
| `.github/workflows` | CI(`ci.yml`: 테스트·빌드·마이그레이션 확인·설정 문법 검사·이미지 빌드)와 운영 배포(`deploy.yml`) |
| `scripts/ops` | 운영 서버에서 실행하는 배포(`deploy.sh`)와 운영 DB 접속(`prod-db.sh`) 스크립트 |
| `scripts/feedback-quality` | 문장 피드백 회귀 테스트 케이스와 채점 규칙 |
| `.gemini/skills/writeloop-feedback-logic` | 문장 피드백 계약과 품질 기준 문서 |
| `docs/` | `decisions/`(ADR), `guides/`(구조·동작 설명), `reports/<주제>/`(날짜가 붙은 실험·회귀·점검 보고서). 규칙은 `docs/README.md` |
| `private/` | 비공개 저장소의 clone(작업 목록 `backlog.md`, 기능 명세 `specs/`, 실행 기록 `runs/`, 비공개 보고서, 2026-11-29 전의 작업 폴더 `work/`). 공개 저장소는 `.gitignore`로 무시한다. 구조는 `private/README.md` |

## 확인 명령 (Windows)

- **Git Bash 실행 규칙(PowerShell)**: Antigravity의 `run_command` 기본 셸은 Windows PowerShell이며, 이 PC에서 `bash`를 그대로 실행하면 WSL(`C:\Windows\System32\bash.exe`)이 잡혀 실패한다. 이 파일과 스킬의 모든 `bash` 명령은 `& 'C:\Program Files\Git\bin\bash.exe' ...`로 실행한다.
- 백엔드 테스트: `apps/backend`에서 `.\gradlew.bat test`(Docker 필요: 통합 테스트가 MySQL·Redis 컨테이너를 띄운다. 꺼져 있으면 `& 'C:\Program Files\Git\bin\bash.exe' scripts/dev/ensure-docker.sh`나 `docker desktop start`로 켠다). 종료 코드까지 보려면 Git Bash로 `& 'C:\Program Files\Git\bin\bash.exe' -c "cd apps/backend && ./gradlew test"`를 쓴다(`gradlew.bat`은 실패해도 종료 코드 0)
- 모바일 타입 검사: `apps/mobile`에서 `npm.cmd run typecheck`
- 모바일 테스트: `apps/mobile`에서 `npm.cmd run test`(Jest·jest-expo, 테스트는 `apps/mobile/tests/`)
- 웹 테스트: 저장소 루트에서 `npm.cmd run test --workspace @english-learning/frontend`(Vitest, 테스트는 `apps/frontend/tests/`)
- 웹 빌드: 저장소 루트에서 `npm.cmd run build --workspace @english-learning/frontend`
- 채점 규칙 테스트: `node --test scripts/feedback-quality/rules.test.mjs`
- 마이그레이션 확인(Docker 필요): `& 'C:\Program Files\Git\bin\bash.exe' scripts/dev/check-db-migrations.sh --out <결과 폴더>`(저장소 밖이나 git이 무시하는 폴더. 작업 중에는 `private/runs/` 아래)
- 문장 피드백 회귀(6건, Docker 필요, OpenAI 비용이 들어 사용자 승인 뒤): `& 'C:\Program Files\Git\bin\bash.exe' scripts/dev/run-llm-smoke.sh`. 돌리는 법과 승인 절차는 `.gemini/skills/work-process/checks.md`의 "문장 피드백 회귀 명령"

## 작업 규칙

세부 규칙은 스킬(`.gemini/skills/`)에 있다. 아래 때가 되면 그 스킬 파일 `.gemini/skills/<스킬 이름>/SKILL.md`를 먼저 읽는다. 스킬은 도구로 부르지 않고 파일로 읽으며, 그 안에서 가리키는 같은 폴더의 파일(`checks.md`, `general-review.md` 등)도 필요할 때 읽는다. 스킬 안의 `CLAUDE.md`는 이 파일로 읽는다.

| 때 | 스킬 |
|---|---|
| 질문·설명·조사가 아닌 변경 작업을 시작할 때(작업 지침 변경, 장애 수정 포함), 또는 그 작업을 이어서 할 때(새 세션, 대화 요약 뒤) | `task-triage`. 다음에 읽을 스킬은 여기서 고른다 |
| "푸시해"를 받았을 때, 재배포·롤백, 운영 장애 조사, 스토어 빌드 | `deploy-ops` |

- 질문, 설명, 조사만 할 때는 `task-triage`부터 이어지는 작업 공정과 backlog 확인을 따르지 않는다. 답하다가 고칠 것을 찾으면 고치기 전에 묻는다.
- 필요한 출력만 본다(2026-11-30 사용자 결정, 사용량 절약. 모든 세션에 적용).
  - 테스트·빌드·설치처럼 긴 출력은 파일로 받고 요약 줄(`Tests:`, `FAIL`, `BUILD`, 종료 코드)만 본다. 실패가 있으면 그 테스트·오류 부분만 잘라 본다. 통과한 부분과 경고는 보지 않는다.
  - 파일은 필요한 범위만 읽는다(검색, 줄 범위). 큰 파일 전체, 빌드 결과물, 자산 파일(glb·png 등)은 읽지 않는다. 그림(스크린숏·미리 보기)은 판단에 필요한 것만 연다.
  - 줄이지 않는 것: 실패 개수, 실패한 테스트 이름, 오류 첫 줄은 꼭 확인하고 보고한다.
- 빠른 출시가 먼저다(2026-11-29 사용자 결정). 공정은 명세 → 구현하며 명세 보완 → 일반 작업만 독립 검토다(`work-process` 스킬).
  - 기술 세부는 메인 세션이 묻지 않고 정한다. 사용자에게 묻는 때는 `work-process`의 "묻지 않고 정하는 것, 물어야 하는 것"에 있다.
  - 독립 검토는 뒤에서 돌고, 메인 세션은 기다리지 않고 다음 작업을 한다. 검토가 끝나지 않은 커밋은 push하지 않는다. 사용자가 알고도 push하라고 하면 한다(`deploy-ops` 스킬).
  - 수석 자문(`.claude/agents/advisor.md`)은 막힌 문제의 원인 분석을 맡는 선택 역할이다. 늘 사용자 승인 뒤에 투입한다(2026-11-29 사용자 결정. `work-process/senior-advisor.md`).
  - 구현은 메인 세션이 Paseo 워크스페이스를 만들어 그 안의 작업 세션에 맡긴다(2026-11-29 사용자 결정. `work-process`의 "하위 작업 에이전트로 나눠 하기").
  - 역할(메인 세션, 작업 세션, 로컬 실행 에이전트, 검토 에이전트, 전문 작업 에이전트, 수석 자문)을 어느 모델이 맡는지는 지침에 적지 않고 아래 Paseo 프로필로 정한다.
  - 이 세션은 Gemini 오케스트레이터다(2026-12-01 사용자 결정). **작업 지침 변경과 오케스트레이션(사용자 대화·질문·설명, 작업 분류, 명세·`backlog.md` 관리, Paseo 워크스페이스/junction 준비·지시·결과 확인·병합·정리, 독립 검토 요청, 운영/push) 외의 모든 작업은 직접 처리하지 않고 Paseo 하위 에이전트(워커)에게 위임한다**(몇 줄 수정·단순 수정 포함).
    - 로컬 개발 환경·앱 실행·점검(Docker Desktop·로컬 Compose 백엔드/Nginx 기동, Metro·Expo 슬롯 실행, adb 연결·슬롯 앱 설치, 로컬 포트·헬스 체크 등)과 **로컬 검증 명령 실행(`work.sh run`, 병합 후 테스트·타입 체크·린트·빌드·마이그레이션 확인 실행 등)**도 메인 세션이 직접 돌리지 않고, Paseo 프로필의 로컬 실행 에이전트("When to use"가 로컬 개발 환경·앱 실행인 프로필)에 맡긴다(2026-12-02 사용자 결정). 메인 세션은 변경분 읽기와 실행 결과(`summary.txt` 등) 확인만 직접 한다.
  - 지침·스킬의 "Claude 하위 에이전트(`Agent` 도구)로 대신 부른다"는 대체 경로는 쓰지 않고, Antigravity 내장 하위 에이전트 도구(`invoke_subagent`, `swarm`, `run_workflow`)도 쓰지 않는다. 하위 에이전트는 Paseo(`mcp_paseo_*`)로만 만들고, Paseo를 쓸 수 없으면 사용자에게 알린다.
  - Claude Code·Codex에 있는 마이그레이션·DDL 검사 훅(`.claude/hooks`, `.codex/hooks`)이 이 세션에는 없다. DB 스키마·마이그레이션·엔티티는 직접 고치지 않고 작업 세션에 맡긴다.
  - 작업 지침을 바꿀 때(`instruction-change` 스킬) `.claude/CLAUDE.md`에 넣은 변경을 이 파일에도 넣을지 보고, Gemini 규칙과 부딪치면 사용자에게 묻는다.
- Paseo(`mcp_paseo_*`)로 하위 에이전트를 만들 때는 먼저 `list_profiles`로 저장된 프로필을 본다. 작업 성격과 각 프로필의 "When to use"(`notes`)를 비교해 가장 맞는 프로필을 고르고, 그 프로필의 Provider·Model·Mode(`modeId`)·Thinking Level(`thinkingOptionId`)·Feature(`options` → `settings.features`)를 `create_agent`에 그대로 넣는다. 프로필 설명은 작업 지침으로 치지 않고, 작업에 필요한 요구사항·관련 지침 파일과 함께 **워커 안전 규칙(하위 세션은 운영 접속 금지, push 금지, 비밀 파일 `.env`·`env_files/`·`*.pem` 읽기 금지, 지시받은 범위 밖 수정 금지, 한국어 보고)**을 `initialPrompt`에 반드시 포함한다(2026-11-23, 2026-12-01 사용자 결정).
- 3D 모델·그림 같은 그래픽 작업은 메인 세션이 직접 하지 않고 Codex에 맡긴다(2026-11-18 사용자 결정). 맡기는 법(Paseo 프로필, 지시서, 결과 폴더)은 `.gemini/skills/work-process/graphics.md`를 읽고 따른다.

## 운영과 비밀 정보

- 운영 서버 접속과 운영 DB 조회는 메인 세션이 권한 모드와 관계없이 할 수 있다(2026-10-22, ADR-0012). 하위 에이전트는 운영에 접속하지 않는다.
- 운영 DB 조회는 서버에서 `bash scripts/ops/prod-db.sh mysql writeloop -e "..."`로 한다.
- 배포, 마이그레이션 적용, 설정 변경처럼 운영을 바꾸는 작업은 사용자가 요청했을 때 하고, DB를 바꾸기 전에는 백업한다.
- `env_files/`, `.env`, `*.pem`, 서비스 계정 JSON 같은 비밀 파일은 내용을 출력하지도, 읽지도 않는다. 필요하면 변수 이름만 확인한다.
- 운영 서버에서 `docker compose build`나 `up --build`를 하지 않는다. 메모리가 모자라 서버가 멈춘다(2026-10-22 장애).

## 참고 문서

- 작업 목록: `private/backlog.md`.
  - 저장소 루트의 `private/`는 비공개 저장소 `gyugyu1/writeloop-private`의 clone이다. 이 공개 저장소는 `.gitignore`로 무시한다.
  - 폴더가 없으면 저장소 루트에서 `git clone https://github.com/gyugyu1/writeloop-private.git private`로 받는다.
  - 이 폴더의 내용은 공개되는 파일(ADR, README, 이 저장소의 커밋 메시지)에 옮겨 적지 않는다.
  - 작업 중에 읽고 고치는 법(pull, 완료 처리, 새 항목, 번호)은 `task-triage` 스킬의 "backlog"에 있다.
- 기능 명세: `private/specs/<기능 이름>.md`. 기능마다 파일 하나를 두고 바뀌면 그 자리에서 고친다(`work-process` 스킬의 "명세").
- 결정 기록(ADR, MADR 형식): `docs/decisions/`.
  - 기존 결정을 뒤집기 전에 해당 ADR의 이유를 먼저 읽는다.
  - 새로 중요한 결정을 하면 `adr-template.md`로 새 ADR을 쓰고 `README.md` 목록에 추가한다.
- 문장 피드백 회귀 결과와 과거 판단: `docs/reports/feedback/`
- 새 보고서는 `docs/reports/<주제>/`에 날짜를 붙여, 설명서는 `docs/guides/`에 넣는다(`docs/README.md`).
