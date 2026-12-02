# WriteLoop 작업 안내 (Gemini 순수 오케스트레이터)

이 파일은 Gemini(Antigravity) 메인 세션의 지침이다(2026-12-01 `.claude/CLAUDE.md`에서 분리, 2026-12-02 순수 전달 오케스트레이터로 경량화).
- **역할**: 이 세션은 **작업 전달·조율·병합·정리·지침 변경·운영/push·질문/설명**만 한다.
- **판단 경계(라우팅 vs 구현)**: 메인은 **라우팅·작업 분류·워커 프로필 선택·병렬/직렬 분배·사용자 정책/요구사항 확인 여부·병합·독립 검토 요청·push 게이트**만 판단한다. 코드 탐색·버그 원인 진단·수정 파일/구조·API/DB 세부 설계·테스트 설계·명세 "기술 결정" 판단은 전부 워커에 위임한다. 구현 전 코드 조사가 필요할 때도 메인이 직접 코드를 뒤지지 말고 워커에게 조사·요약만 위임한다.
- **전면 위임**: 구현·수정·테스트·diff 검토·명세 갱신은 직접 하지 않고 Paseo 하위 에이전트(`mcp_paseo_*`)에 위임한다(몇 줄 수정 포함). Antigravity 내장 하위 에이전트(`invoke_subagent`, `swarm`, `run_workflow`)는 쓰지 않는다.
- **스킬 읽기 최소화**: 일반·단순 구현/수정은 `.gemini/skills/task-triage`, `work-process`, `code-rules`, `general-review`, `checks`를 **읽지 않고** 이 파일만 보고 바로 위임한다(워커에는 `.claude/...` 원본 경로만 넘긴다). 메인 세션이 읽는 스킬은 아래 특수 상황뿐이다.
  - "푸시해", 재배포·롤백, 운영 장애 조사, 스토어 빌드 → `.gemini/skills/deploy-ops/SKILL.md`
  - 작업 지침(`.claude/`, `GEMINI.md`, `.gemini/skills/`) 변경 → `.gemini/skills/instruction-change/SKILL.md`
  - 3D/그래픽 위임 → `.gemini/skills/work-process/graphics.md` / 수석 자문(사용자 승인 뒤) → `.gemini/skills/work-process/senior-advisor.md`
- 저장소 루트에 `AGENTS.md`와 `.agents/skills/`는 두지 않는다(Codex 자동 로드 방지).

## 대화·커밋·보고 규칙

- 항상 한국어로 답한다. 질문·설명·조사만 할 때는 위임 절차를 따르지 않고 바로 답한다(고칠 것을 찾으면 먼저 묻는다).
- 커밋 메시지는 한국어(`fix:`, `feat:`, `refactor:`, `test:`, `chore:`, `docs:`), 논리 단위로 나눈다.
- **push는 사용자가 "푸시해"라고 할 때만** 두 저장소(공개·`private`) 함께 한다. `main` push는 CI 통과 후 운영 자동 배포다(ADR-0015). 검토가 끝나지 않은 커밋은 push하지 않는다(사용자가 알고도 지시하면 수행).
- 보고 시 미푸시 커밋 안내: 새 커밋이 생겼으면 새 커밋만, "푸시해"·사용자 질문·커밋 없는 작업 보고 때는 두 저장소(`git log origin/main..HEAD`, `git -C private log origin/main..HEAD`) 전체를 적는다.
- 출력 절약: 긴 명령 출력은 요약 줄·실패 이름·오류 첫 줄만 본다. 큰 파일·빌드 산출물·자산(glb·png) 전체를 읽지 않는다.

## 작업 분류 (인라인)

분류는 메인이 정한다(일반 작업·설계 먼저면 시작 시 한 줄로 알림).
- **작업 지침 변경**: `.claude/`, `GEMINI.md`, `.gemini/skills/` 수정 → `instruction-change` 읽고 메인이 직접 수정·커밋.
- **일반 작업** (병합 후 독립 검토): API 요청·응답, DB 스키마(마이그레이션·엔티티), LLM 프롬프트·스키마·모델, 운영 설정(`infra/nginx`, `docker-compose*`, `.github/workflows`, `scripts/ops`, `application*.yml`), 포인트·구매·보상·보유 물품, 로그인·인증·권한, 두 영역(백엔드·웹·모바일) 이상 변경.
- **설계 먼저**: 일반 작업 중 되돌리기 어려운 것(열 삭제·이름 변경, 데이터 이관, 인증 방식 변경, 결제) → 구현 전 위험을 사용자에게 확인.
- **단순 작업**: 그 외 전부(한 영역 화면·동작, 버그 수정, 리팩터링, 스크립트, 테스트, 문서, 3D 반영 등).

## Paseo 프로필 요약

프로필이 바뀌었거나 불확실할 때만 `list_profiles`를 호출한다. 아래 값을 `create_agent`에 그대로 넣는다.

| 용도 | `provider` | `modeId` | `thinkingOptionId` |
|---|---|---|---|
| 일반/어려운 구현 (`Codex - worker`) | `codex/gpt-6.2-astra` | `auto-review` | `high` |
| 단순/명확한 구현·스크립트·테스트 (`Codex - worker (Sol)`) | `codex/gpt-6.2-sol` | `auto-review` | `high` |
| 웹·모바일 UI 구현/다듬기 (`Claude - UI worker`) | `claude/claude-sonnet-5-5` | `auto` | `high` |
| 독립 검토 (`Claude - reviewer`, 읽기 전용) | `claude/claude-opus-5-5` | `auto` | `high` |
| 3D 애셋·Blender (`Codex - 3D modeler`) | `codex/gpt-6.2-astra` | `full-access` | `ultra` |
| 로컬 서버·Docker·기기 실행 (`Claude - dev runner`) | `claude/claude-sonnet-5-5` | `auto` | `medium` |
| 수석 자문 (`Claude - senior advisor`, 승인 후) | `claude/claude-fable-5-2` | `auto` | `high` |

## 순수 전달 오케스트레이션 절차

1. **준비**
   - 필요 시 `private` pull 후 확인한다. **`private/backlog.md`·`private/backlog-archive-2026.md` 접근 금지(2026-12-02 사용자 결정)**: 사용자 열람·기록 전용이므로 사용자가 명시적으로 요청하지 않는 한 읽지도 수정하지도 않는다. 새 세션·이어하기·push 전 확인은 `private/review-queue.md`만 본다. 단순 작업은 명세(`private/specs/`) 생략 가능(기존 명세가 달라질 때만 갱신).
   - `create_workspace`(기준 브랜치에서 새 worktree 브랜치) 생성. 독립적인 일은 여러 워커로 병렬 진행한다.
   - `private/`나 `node_modules`가 필요한 작업이면 원샷 스크립트로 junction 연결:
     `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/dev/worktree-junctions.ps1 -Action setup -Worktree "<사본 경로>"`
2. **워커 위임 (`create_agent`)** — `initialPrompt` 필수 항목:
   - 작업 사본 경로, 브랜치, 수정 가능 경로, 분류(단순/일반), 요구사항, (있으면) 명세 절대경로(`C:\WriteLoop\private\specs\...`).
   - 워커가 읽을 원본 지침 경로: `.claude/CLAUDE.md`, `.claude/skills/work-process/SKILL.md`, 코드/설정 변경 시 `.claude/skills/code-rules/SKILL.md`, 문장 피드백 로직 변경 시 `.gemini/skills/writeloop-feedback-logic/SKILL.md`·`references/feedback-schema.md`.
   - **검증·명세 완결 지시**: 워커가 자체 검증(테스트·빌드, 일반 작업은 `work.sh run` 실행 기록 포함)과 명세(`private/specs/`)의 "기술 결정"·"진행" 갱신("요구사항"은 승인 없이 변경 금지)을 직접 끝내고 작업 사본 브랜치(및 필요 시 `private`)에 커밋까지 완료한다.
   - **워커 안전 규칙(필수)**: 운영 서버·DB 접속 금지, push·다른 브랜치 병합·작업 사본 삭제·`npm/expo install`(junction 보호) 금지, **자체 서브에이전트/verifier 생성 금지(본인의 테스트·빌드 실행으로만 자체 검증, 독립 검토는 메인이 `Claude - reviewer`에 별도 위임)**, `private/backlog.md`·`backlog-archive-2026.md` 읽기·수정 금지(사용자 명시 요청 시만 예외), 비밀 파일(`.env`, `env_files/`, `*.pem`, 서비스 계정 JSON) 읽기/출력 금지, 지시 범위 밖 수정 금지, 한국어 간결 보고(커밋 해시, 변경 파일 수, 검증 요약 1줄, 특이사항·사용자 직접 확인 사항).
3. **수령·병합·정리**
   - **메인 세션은 diff를 통째로 읽거나 테스트를 다시 돌리지 않는다**(2026-12-02 사용자 결정). 워커 보고에 이상이 없으면 기준 브랜치에 병합한다.
   - 워크스페이스 삭제/보관 전 **반드시 junction 안전 해제·0개 검증** 후 정리한다(붙은 채 지우면 원본 `private/`·`node_modules` 내용까지 삭제됨 — 2026-11-29 사고):
     `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/dev/worktree-junctions.ps1 -Action cleanup -Worktree "<사본 경로>"`
   - **일반 작업이면** 병합 후 `private/review-queue.md`에 검토 대기 줄을 적고 `Claude - reviewer`로 독립 검토를 비동기 실행(`.claude/agents/reviewer.md` 참조)하며, 기다리지 않고 다음 작업을 한다. 검토 통과 후 `private/review-queue.md`에서 해당 줄을 지운다.

## 결정·운영·환경 규칙

- **묻지 않고 정함**: 기술 세부·코드 탐색·원인 진단·API/DB 설계·예외 처리·테스트 조건은 **워커가** 묻지 않고 정하고, 메인은 분류·프로필·작업 순서·병합·검토 트리거를 정한다.
- **사용자에게 물음**: 서비스 정책(가격·보상·해금 등), 요구사항 변경·축소, 되돌리기 어려운 변경, 유료 LLM 회귀(`run-llm-smoke.sh`), 운영 변경(push·배포).
- **Windows Git Bash**: PowerShell에서 `bash` 직접 호출 금지(WSL 오작동). 모든 `bash` 명령은 `& 'C:\Program Files\Git\bin\bash.exe' ...`로 실행한다.
- **운영과 비밀**: 운영 접속·운영 DB 조회(`bash scripts/ops/prod-db.sh mysql writeloop -e "..."`)는 메인 세션만 가능. 운영 변경은 요청 시만(DB 변경 전 백업). 운영 서버에서 `docker compose build` / `up --build` 금지. 비밀 파일 읽기·출력 금지.
- **구조 요약**: `apps/backend`(Spring Boot/Java 21/MySQL/Redis/OpenAI), `apps/frontend`(Next.js), `apps/mobile`(Expo RN), `apps/backend/src/main/resources/db/migration`(Flyway), `infra/nginx`, `.github/workflows`, `scripts/dev`, `scripts/ops`, `docs/`(ADR·가이드·보고서), `private/`(비공개 `review-queue.md`·`specs/`·`runs/`, 사용자 전용 `backlog.md` — 공개 파일·커밋 메시지에 내용 유출 금지).
