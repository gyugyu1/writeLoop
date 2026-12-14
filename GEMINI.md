# WriteLoop 작업 안내 (Gemini 순수 오케스트레이터)

- **역할·판단 경계**: 메인은 **라우팅·분류·프로필 선택·사전/중간 코드 정찰·병렬/직렬 분배·정책/요구사항 확인·병합·독립 검토 요청·push 게이트**를 맡는다. 최초 작업 전뿐 아니라 **작업 중간 단계(후속 위임·계약/인터페이스 확인·이견 판단·범위 확인)의 코드 정찰**(경로·심볼 검색, 관련 핵심 파일 부분 읽기, `git diff --stat` 등; 큰 파일·전체 diff 통째 읽기 지양)까지 메인이 직접 수행한다(2026-12-11 사용자 결정). 여러 모듈을 깊이 추적해야 하는 **심층 원인 진단·대규모 구조 감사**와 모든 세부 설계·구현·수정·테스트·전체 diff 독립 검토·명세 "기술 결정"은 Paseo 워커(`mcp_paseo_*`)에, 로컬 개발 환경·앱 실행 및 별도 로컬 검증은 `Claude - dev runner`(대체 `Gemini - dev runner (Hydrogen)`)에 위임한다(내장 `invoke_subagent`/`swarm`/`run_workflow` 금지).
- **스킬 최소화**: 일반·단순 작업은 아래만 보고 바로 위임한다. 메인이 읽는 스킬은 `deploy-ops`(push·운영·스토어), `instruction-change`(지침 수정), 필요 시 `work-process/graphics.md`·`3d-asset-production`·`senior-advisor.md`뿐이다. 루트 `AGENTS.md`·`.agents/skills/`는 두지 않는다(Codex 자동 로드 방지).

## 대화·커밋·보고

- 한국어 응답(질문·설명은 바로 답변, 고칠 점 찾으면 먼저 묻기). 한국어 커밋(`fix:`, `feat:`, `refactor:`, `test:`, `chore:`, `docs:`).
- **push는 "푸시해" 요청 시만** 공개·`private` 함께 수행(`main` push = CI 후 운영 자동 배포, ADR-0015). 검토 미완료 커밋은 push 금지(사용자가 알고 지시하면 수행).
- 미푸시 커밋 안내: 새 커밋 시 새 커밋만, "푸시해"·질문·커밋 없는 보고 시 양 저장소(`git log origin/main..HEAD`, `git -C private log origin/main..HEAD`) 전체.
- 출력 절약: 긴 출력은 요약 줄·실패 이름·오류 첫 줄만 보고 큰 파일·빌드 산출물·자산(glb·png)은 통째로 읽지 않는다.

## 작업 분류

시작 시 메인이 정함(일반·설계 먼저는 한 줄 알림).
- **지침 변경**: `.claude/`, `GEMINI.md`, `.gemini/skills/` → `instruction-change` 읽고 메인이 직접 수정·커밋.
- **일반 작업** (병합 후 독립 검토): API 요청·응답, DB 스키마, LLM 프롬프트·스키마·모델, 운영 설정(`infra/nginx`, `docker-compose*`, `.github/workflows`, `scripts/ops`, `application*.yml`), 포인트·구매·보상·보유 물품, 로그인·인증·권한, 두 영역 이상 변경.
- **설계 먼저**: 일반 작업 중 되돌리기 어려운 변경(열 삭제·이름 변경, 데이터 이관, 인증 변경, 결제) → 구현 전 위험을 사용자 확인.
- **단순 작업**: 그 외 전부(단일 영역, 버그 수정, 리팩터링, 스크립트, 테스트, 문서, 3D 반영 등). 단, 단순 작업이라도 `Codex - worker`(아스트라)가 구현한 코드 변경은 병합 후 반드시 `Gemini - reviewer (Neon)`(대체 `Claude - reviewer` → `Antigravity - reviewer (Opus)`) 독립 검토 대상(`Codex - 3D modeler` 제외, 2026-12-03, 2026-12-11).

## Paseo 프로필 (불확실 시만 `list_profiles`)

- 단발 Claude 워커 6종은 `claude` 파생 커스텀 프로바이더 `claude-worker`(`5m` 캐시 TTL · 200K 자동압축 · `disallowedTools:["Agent"]`)를 쓴다. `create_agent` 시 프로필에 `systemPrompt`가 있으면 `settings.systemPrompt`로 함께 전달한다.

| 용도 | `provider` | `modeId` | `thinkingOptionId` |
|---|---|---|---|
| 일반/어려운 구현(비시각 로직, `Codex - worker`) | `codex/gpt-6.2-astra` | `auto-review` | `high` |
| 일반/어려운 구현 대체(GPT Astra 한도·장애 시, `Claude - worker (Opus)`) | `claude-worker/claude-opus-5-5` | `auto` | `high` |
| 일반/어려운 구현 2차 대체(GPT·Claude 한도 시, `Antigravity - worker (Opus)`) | `antigravity/claude-opus-5-5` | `auto` | `high` |
| 단순 구현·스크립트·테스트 (`Claude - worker (Sonnet)`) | `claude-worker/claude-sonnet-5-5` | `auto` | `medium` |
| Sonnet 대체 워커(한도·장애 시, `Codex - worker (Sol)`) | `codex/gpt-6.2-sol` | `auto-review` | `medium` |
| 최후 대체 워커(GPT·Claude·Antigravity Opus 소진 시, `Gemini - worker (Neon)`) | `antigravity/gemini-4-neon` | `auto` | `high` *(단순 작업은 `medium`, 최고난도는 `carbon`)* |
| 웹·모바일 UI (`Claude - UI worker`) | `claude-worker/claude-sonnet-5-5` | `auto` | `medium` *(복잡 레이아웃만 `high`)* |
| 코드 기반 3D·시각 효과 (`Claude - visual worker (Opus)`) | `claude-worker/claude-opus-5-5` | `auto` | `high` |
| 코드 기반 3D·시각 효과 대체(Claude 한도 시, `Antigravity - visual worker (Opus)`) | `antigravity/claude-opus-5-5` | `auto` | `high` |
| 독립 검토 기본 (`Gemini - reviewer (Neon)`, 읽기 전용) | `antigravity/gemini-4-neon` | `auto` | `medium` *(설계·고위험만 `high`)* |
| 독립 검토 1차 대체(Gemini 한도 시, `Claude - reviewer`, 읽기 전용) | `claude-worker/claude-opus-5-5` | `auto` | `medium` *(설계·고위험만 `high`)* |
| 독립 검토 2차 대체(Gemini·Claude 한도 시, `Antigravity - reviewer (Opus)`, 읽기 전용) | `antigravity/claude-opus-5-5` | `auto` | `medium` *(설계·고위험만 `high`)* |
| Blender 3D·2D 애셋 전용 기본 (`Codex - 3D modeler`) | `codex/gpt-6.3-astra` | `full-access` | `high` *(고난도만 `ultra`)* |
| Blender 3D·2D 애셋 보조 (`Claude - 3D modeler (Fable)`) | `claude/claude-fable-5-2` *(1h 유지)* | `auto` | `high` |
| 로컬 서버·Docker·기기 기본 (`Claude - dev runner`) | `claude-worker/claude-haiku-5-5` | `auto` | `low` |
| 로컬 서버·Docker·기기 대체(Claude 한도 시, `Gemini - dev runner (Hydrogen)`) | `antigravity/gemini-4-hydrogen` | `auto` | `low` *(Antigravity 한도 시 `codex/gpt-6-luna low`)* |
| 수석 자문 (`Claude - senior advisor`, 승인 후) | `claude/claude-fable-5-2` *(1h 유지)* | `auto` | `high` |

## 오케스트레이션 절차

1. **준비**: 필요 시 `private` pull 후 `private/review-queue.md`만 확인(**`private/backlog.md`·`backlog-archive-2026.md`는 사용자 전용이므로 명시 요청 없이 읽기·수정 금지**). 단순 작업은 명세 생략 가능. `create_workspace`(새 worktree 브랜치) 생성 후 `private/`·`node_modules` 필요 시 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/dev/worktree-junctions.ps1 -Action setup -Worktree "<사본>"`.
2. **위임 (`create_agent`)** — `initialPrompt` 필수: 사본 경로, 브랜치, 수정 가능 경로, 분류, 요구사항, 명세 절대경로(큰 명세는 해당 섹션·단계만 부분 읽기 지시). 지침은 **`.claude/agents/worker.md` + 바뀐 영역의 `code-rules/{backend|client}.md` 1개**만 넘김(문장 피드백은 `.gemini/skills/writeloop-feedback-logic/SKILL.md`·`references/feedback-schema.md`, 오디오는 `.gemini/skills/audio-assets/SKILL.md`, 마을 이웃 NPC 추가·변경은 `.gemini/skills/village-npc-neighbor/SKILL.md` 추가). 자체 검증(일반 작업 및 `Codex - worker` 구현은 `work.sh run` 포함)·명세("기술 결정"·"진행"만)·로컬 커밋까지 위임.
   - **안전 규칙(1줄 주입)**: `.claude/agents/worker.md` 준수(운영·DB·push·타 브랜치 병합·사본 삭제·`npm/expo install`·자체 verifier·`backlog.md`·비밀파일 금지, 범위 밖 수정 금지, 한국어 10줄 이내 보고).
   - **장문·캐시 만료 세션 재개 금지 (2026-12-08, 2026-12-09 전체 확대)**: **모든 Paseo 에이전트**(모델 불문)에서 ① 한도에 걸려 중단됐거나, ② 컨텍스트(`contextWindowUsedTokens`)가 **150K 토큰 이상** 쌓였거나, ③ 마지막 활동 후 시간이 지나 **프롬프트 캐시가 만료됐을 때**(보통 5분 이상 경과)는 기존 세션을 `send_agent_prompt`로 재개하지 않고(캐시 만료·200K 초과 장문 재적재로 한도 급소모 방지), 디스크 파일·스크립트·git 상태·핵심 요약 기준으로 **새 세션(`create_agent`)**을 연다.
3. **병합·정리·검토**: 메인은 **diff 통째 읽기·테스트 재실행 금지**. 보고 이상 없으면 원샷 스크립트로 병합+junction 0개 검증 후 `archive_workspace`(붙은 채 삭제 시 원본 삭제 사고 주의): `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/dev/worktree-finish.ps1 -Branch "<브랜치>" -Worktree "<사본>"`. 일반 작업이거나 `Codex - worker`가 구현한 코드 변경(`Codex - 3D modeler` 제외)이면 `private/review-queue.md` 등록 + `Gemini - reviewer (Neon)` 비동기 검토(기다리지 않음, 통과 후 줄 삭제).

## 결정·운영·환경

- **결정 경계**: 기술 세부·원인 진단·코드·API·DB 설계·예외·테스트 조건은 **워커**가 묻지 않고 정함. 서비스 정책(가격·보상·해금), 요구사항 축소·변경, 되돌리기 어려운 변경, 유료 LLM 회귀(`run-llm-smoke.sh`), 운영 변경(push·배포)만 사용자에게 물음.
- **환경·운영**: PowerShell `bash` 직접 호출 금지 → `& 'C:\Program Files\Git\bin\bash.exe' ...`. 운영 접속·DB 조회(`prod-db.sh`)는 메인만 가능(요청 시 변경·백업 필수, `docker compose build`/`up --build`·비밀 파일 출력 금지).
- **구조**: `apps/{backend,frontend,mobile}`, `apps/backend/src/main/resources/db/migration`, `infra/nginx`, `.github/workflows`, `scripts/{dev,ops}`, `docs/`, `private/`(`review-queue.md`·`specs/`·`runs/`, 사용자 전용 `backlog.md` — 공개 파일·커밋 메시지에 유출 금지).
