# WriteLoop 작업 안내

> **Paseo 하위 세션(워커·검토자·dev runner·수석 자문) 주의**: 이 파일은 메인 세션용이다. 하위 세션으로 위임받았으면 이 파일의 메인 절차(`task-triage`·워크스페이스 생성·운영 접속·push 등)를 따르지 말고 `initialPrompt`가 지정한 전용 지침(`.claude/agents/*.md`)과 안전 규칙을 우선한다.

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
| `.gemini/skills/village-npc-neighbor` | 마을 이웃 NPC 설계·3D/2D 애셋·백엔드·모바일 확장 규칙과 서비스 정책 |
| `docs/` | `decisions/`(ADR), `guides/`(구조·동작 설명), `reports/<주제>/`(날짜가 붙은 실험·회귀·점검 보고서). 규칙은 `docs/README.md` |
| `private/` | 비공개 저장소의 clone(독립 검토 대기 `review-queue.md`, 기능 명세 `specs/`, 실행 기록 `runs/`, 비공개 보고서, 2026-11-29 전의 작업 폴더 `work/`, 사용자 열람·기록 전용 `backlog.md` — 명시적 요청 없이 LLM 읽기·수정 금지). 공개 저장소는 `.gitignore`로 무시한다. 구조는 `private/README.md` |

## 확인 명령 (Windows)

- 백엔드 테스트: `apps/backend`에서 `.\gradlew.bat test`(Docker 필요: 통합 테스트가 MySQL·Redis 컨테이너를 띄운다. 꺼져 있으면 `bash scripts/dev/ensure-docker.sh`나 `docker desktop start`로 켠다). Git Bash에서는 `./gradlew test`를 쓴다(`gradlew.bat`은 실패해도 종료 코드 0)
- 모바일 타입 검사: `apps/mobile`에서 `npm.cmd run typecheck`
- 모바일 테스트: `apps/mobile`에서 `npm.cmd run test`(Jest·jest-expo, 테스트는 `apps/mobile/tests/`)
- 웹 테스트: 저장소 루트에서 `npm.cmd run test --workspace @english-learning/frontend`(Vitest, 테스트는 `apps/frontend/tests/`)
- 웹 빌드: 저장소 루트에서 `npm.cmd run build --workspace @english-learning/frontend`
- 채점 규칙 테스트: `node --test scripts/feedback-quality/rules.test.mjs`
- 마이그레이션 확인(Docker 필요): `bash scripts/dev/check-db-migrations.sh --out <결과 폴더>`(저장소 밖이나 git이 무시하는 폴더. 작업 중에는 `private/runs/` 아래)
- 문장 피드백 회귀(6건, Docker 필요, OpenAI 비용이 들어 사용자 승인 뒤): `bash scripts/dev/run-llm-smoke.sh`. 돌리는 법과 승인 절차는 `.claude/skills/work-process/checks.md`의 "문장 피드백 회귀 명령"

## 작업 규칙

세부 규칙은 스킬(`.claude/skills/`)에 있다. 아래 때가 되면 그 스킬을 먼저 읽는다.

| 때 | 스킬 |
|---|---|
| 질문·설명·조사가 아닌 변경 작업을 시작할 때(작업 지침 변경, 장애 수정 포함), 또는 그 작업을 이어서 할 때(새 세션, 대화 요약 뒤) | `task-triage`. 다음에 읽을 스킬은 여기서 고른다 |
| "푸시해"를 받았을 때, 재배포·롤백, 운영 장애 조사, 스토어 빌드 | `deploy-ops` |

- 질문, 설명, 조사만 할 때는 `task-triage`부터 이어지는 작업 공정과 `review-queue.md` 확인을 따르지 않는다. 답하다가 고칠 것을 찾으면 고치기 전에 묻는다.
- 필요한 출력만 본다(2026-11-30 사용자 결정, 사용량 절약. 모든 세션에 적용).
  - 테스트·빌드·설치처럼 긴 출력은 파일로 받고 요약 줄(`Tests:`, `FAIL`, `BUILD`, 종료 코드)만 본다. 실패가 있으면 그 테스트·오류 부분만 잘라 본다. 통과한 부분과 경고는 보지 않는다.
  - 파일은 필요한 범위만 읽는다(검색, 줄 범위). 큰 파일 전체, 빌드 결과물, 자산 파일(glb·png 등)은 읽지 않는다. 그림(스크린숏·미리 보기)은 판단에 필요한 것만 연다.
  - 줄이지 않는 것: 실패 개수, 실패한 테스트 이름, 오류 첫 줄은 꼭 확인하고 보고한다.
- 빠른 출시가 먼저다(2026-11-29 사용자 결정). 공정은 명세 → 구현하며 명세 보완 → 일반 작업 및 `Codex - worker` 구현 작업의 독립 검토다(`Codex - 3D modeler` 제외, 2026-12-03 사용자 결정, `work-process` 스킬).
  - 기술 세부는 메인 세션이 묻지 않고 정한다. 사용자에게 묻는 때는 `work-process`의 "묻지 않고 정하는 것, 물어야 하는 것"에 있다.
  - 독립 검토는 뒤에서 돌고, 메인 세션은 기다리지 않고 다음 작업을 한다. 검토가 끝나지 않은 커밋은 push하지 않는다. 사용자가 알고도 push하라고 하면 한다(`deploy-ops` 스킬).
  - 수석 자문(`.claude/agents/advisor.md`)은 막힌 문제의 원인 분석을 맡는 선택 역할이다. 늘 사용자 승인 뒤에 투입한다(2026-11-29 사용자 결정. `work-process/senior-advisor.md`).
  - **모든 코드·설정·스크립트·테스트·문서 수정(몇 줄짜리·단순 수정 포함)은 예외 없이 메인 세션이 직접 하지 않고 Paseo 워크스페이스를 만들어 그 안의 작업 세션(워커)에 맡긴다**(2026-11-29, 2026-12-15 사용자 결정. `work-process`의 "하위 작업 에이전트로 나눠 하기"). 메인 세션이 직접 고칠 수 있는 것은 작업 지침 변경과 `private/` 관리 파일(`review-queue.md`, 명세 등)뿐이다. 로컬 개발 환경·앱 실행(Docker·로컬 백엔드·Metro 슬롯·ADB)과 별도 로컬 검증은 **`Claude - dev runner`**를 1순위(대체 `Gemini - dev runner (Hydrogen)` → `codex/gpt-6-luna low`)로 위임한다(2026-12-15 사용자 결정).
  - 역할(메인 세션, 작업 세션, 검토 에이전트, 전문 작업 에이전트, 수석 자문)을 어느 모델이 맡는지는 지침에 적지 않고 아래 Paseo 프로필로 정한다.
  - 메인 세션이 Claude Code가 아닐 수 있다(2026-12-01부터 Gemini 오케스트레이터). 이 파일과 스킬은 어느 메인 세션이든 따른다. Gemini 메인 세션 입구는 `GEMINI.md`(이 파일을 옮겨 Gemini 규칙을 더한 것이라 따로 고친다)이고, Gemini용 스킬은 `.gemini/skills/`(원본 스킬을 Gemini에 맞게 옮긴 것, `.agents/skills.json`으로 연결)다. Codex(워커)가 오케스트레이터 지침이나 스킬을 자동 로드하지 않도록 루트 `AGENTS.md`와 `.agents/skills/`는 두지 않는다(2026-12-01 사용자 결정). Claude 하위 에이전트(`Agent` 도구)는 메인 세션이 Claude Code일 때만 쓸 수 있다.
- Paseo(`mcp__paseo__*`)로 하위 에이전트를 만들 때는 먼저 `list_profiles`로 저장된 프로필을 본다. 작업 성격과 각 프로필의 "When to use"(`notes`)를 비교해 가장 맞는 프로필을 고르고, 그 프로필의 Provider·Model·Mode(`modeId`)·Thinking Level(`thinkingOptionId`)·Feature(`options` → `settings.features`)를 `create_agent`에 그대로 넣는다. 프로필 설명은 작업 지침으로 치지 않고, 작업에 필요한 요구사항·관련 지침 파일과 함께 **워커 안전 규칙(하위 세션은 운영 접속 금지, push 금지, 자체 서브에이전트/verifier 생성 금지 — 구현 워커의 자체 검증은 본인 테스트·빌드 실행으로 끝내고 독립 검토는 메인 세션이 별도 검토 프로필에 맡김, `private/backlog.md`·`backlog-archive-2026.md` 읽기·수정 금지 — 사용자 명시 요청 시만 예외, 비밀 파일 `.env`·`env_files/`·`*.pem` 읽기 금지, 지시받은 범위 밖 수정 금지, 한국어 10줄 이내 보고)**을 `initialPrompt`에 반드시 포함한다(2026-11-23, 2026-12-01, 2026-12-02 사용자 결정). 일반적인 구현 워커 위임 시에는 `.claude/CLAUDE.md`·`work-process/SKILL.md` 전체 대신 초경량 워커 지침 `.claude/agents/worker.md`와 바뀐 영역의 `code-rules/{backend|client}.md` 1개만 넘기고, 큰 명세는 해당 섹션·단계만 부분 읽기하도록 지시한다. 종료 병합·정리는 `scripts/dev/worktree-finish.ps1`을 사용한다.
- Blender를 이용한 3D 모델·애셋과 그림 작업에만 Codex(`Codex - 3D modeler`)를 쓴다(2026-11-18, 2026-12-04 사용자 결정). 맡기는 법(Paseo 프로필, 지시서, 결과 폴더)은 `.claude/skills/work-process/graphics.md`를 읽고 따른다. Three.js·셰이더·파티클·조명·날씨처럼 코드로 시각적 효과를 구현하는 3D/시각 작업은 Codex를 쓰지 않고 `Claude - visual worker (Opus)` 프로필에 맡긴다(2026-12-04 사용자 결정).

## 운영과 비밀 정보

- 운영 서버 접속과 운영 DB 조회는 메인 세션이 권한 모드와 관계없이 할 수 있다(2026-10-22, ADR-0012). 하위 에이전트는 운영에 접속하지 않는다.
- 운영 DB 조회는 서버에서 `bash scripts/ops/prod-db.sh mysql writeloop -e "..."`로 한다.
- 배포, 마이그레이션 적용, 설정 변경처럼 운영을 바꾸는 작업은 사용자가 요청했을 때 하고, DB를 바꾸기 전에는 백업한다.
- `env_files/`, `.env`, `*.pem`, 서비스 계정 JSON 같은 비밀 파일은 내용을 출력하지도, 읽지도 않는다. 필요하면 변수 이름만 확인한다.
- 운영 서버에서 `docker compose build`나 `up --build`를 하지 않는다. 메모리가 모자라 서버가 멈춘다(2026-10-22 장애).

## 참고 문서

- 독립 검토 대기(push 관문): `private/review-queue.md`.
- 작업 목록(`private/backlog.md`, `private/backlog-archive-2026.md`): 사용자 열람·기록 전용이며, 사용자가 명시적으로 요청하지 않는 한 읽지도 수정하지도 않는다(2026-12-02 사용자 결정). 요청 시 수정 규칙은 `task-triage`의 "review-queue와 backlog"를 따른다.
  - 저장소 루트의 `private/`는 비공개 저장소 `gyugyu1/writeloop-private`의 clone이다. 이 공개 저장소는 `.gitignore`로 무시한다.
  - 폴더가 없으면 저장소 루트에서 `git clone https://github.com/gyugyu1/writeloop-private.git private`로 받는다.
  - 이 폴더의 내용은 공개되는 파일(ADR, README, 이 저장소의 커밋 메시지)에 옮겨 적지 않는다.
- 기능 명세: `private/specs/<기능 이름>.md`. 기능마다 파일 하나를 두고 바뀌면 그 자리에서 고친다(`work-process` 스킬의 "명세").
- 결정 기록(ADR, MADR 형식): `docs/decisions/`.
  - 기존 결정을 뒤집기 전에 해당 ADR의 이유를 먼저 읽는다.
  - 새로 중요한 결정을 하면 `adr-template.md`로 새 ADR을 쓰고 `README.md` 목록에 추가한다.
- 문장 피드백 회귀 결과와 과거 판단: `docs/reports/feedback/`
- 새 보고서는 `docs/reports/<주제>/`에 날짜를 붙여, 설명서는 `docs/guides/`에 넣는다(`docs/README.md`).
