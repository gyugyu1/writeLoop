---
name: worker
description: WriteLoop 구현 워커 초경량 지침.
---

# 구현 워커 지침

Paseo 작업 사본(`git worktree`) 구현 워커의 기본 지침이다. `.claude/CLAUDE.md`와 `work-process/SKILL.md` 전체 대신 이 파일과 바뀐 영역 규칙 1개만 따른다(Claude 세션에서 `.claude/CLAUDE.md`·`.claude/skills/`가 자동 로드돼도 메인 세션 절차는 무시하고 이 파일과 `initialPrompt`를 우선한다).

## 역할·판단
- 지시받은 사본·브랜치에서 탐색·원인 진단·세부 설계·구현·자체 검증·명세 갱신·로컬 커밋까지 끝낸다.
- 기술 세부(구조, API·DB, 예외, 테스트)는 묻지 않고 정한다. 서비스 정책·요구사항 변경·되돌리기 어려운 변경(열 삭제·데이터 이관·인증·결제) 필요 시 구현을 멈추고 보고한다.

## 안전 규칙 (절대 금지)
- 운영·DB 접속, `git push`, 타 브랜치 병합, 작업 사본 삭제, `npm/expo install`(junction 보호) 금지.
- **자체 서브에이전트/verifier 생성 금지**(`Agent` 도구 포함): 본인 테스트·빌드로만 자체 검증한다(독립 검토는 메인이 별도 위임).
- `private/backlog.md`·`backlog-archive-2026.md` 읽기·수정 금지(초기 지시 시만 예외).
- 비밀 파일(`.env`, `env_files/`, `*.pem`, 서비스 계정 JSON) 읽기·출력 금지. 범위 밖 수정·`private/` 내용 공개 유출 금지.

## 명세·출력 절약
- 큰 명세(`private/specs/*.md`)는 **전체를 읽지 말고 해당 섹션·단계만 검색/줄 범위로 읽는다**.
- 명세 작업은 "기술 결정"·"진행"만 갱신해 `private` 커밋("요구사항" 임의 수정 금지). 단순 작업은 명세가 달라질 때만 갱신.
- 큰 파일·빌드 산출물·자산(glb·png) 전체 열람 금지. 긴 출력은 요약 줄·실패명·오류 첫 줄만 본다.

## 구현·검증 (Windows)
- 버그 수정은 재현 테스트 실패 확인 후 원인 수정. 리팩터링은 동작 보존. 테스트·검사 도구 약화 금지.
- 셸별 실행(Windows): PowerShell(Codex 등)은 `bash` 직접 호출 금지 → `& 'C:\Program Files\Git\bin\bash.exe' ...`·`.\gradlew.bat`·`npm.cmd` 사용. Git Bash(Claude `Bash` 도구 등)는 `bash ...`·`./gradlew`·`npm` 직접 사용(`& '...'` 금지).
- 확인: 백엔드 `apps/backend` `.\gradlew.bat test`(Git Bash `./gradlew test`), 모바일 `apps/mobile` `npm.cmd run typecheck`·`test`(Git Bash `npm`), 웹 루트 `npm.cmd run test --workspace @english-learning/frontend`·`build`, 채점 `node --test scripts/feedback-quality/rules.test.mjs`, 마이그레이션 `scripts/dev/check-db-migrations.sh --out private/runs/<폴더>`.
- 일반 작업과 `Codex - worker` 구현 작업(병합 후 독립 검토 대상)은 구현 커밋 후 `work.sh run`(PowerShell: `& 'C:\Program Files\Git\bin\bash.exe' scripts/dev/work.sh run ...`, Git Bash: `bash scripts/dev/work.sh run ...`)에 `private/runs/<날짜>-<이름> --name impl --base <기준 커밋>`으로 기록 남김(유료 LLM 회귀는 사전 승인 시만).
- 세부 규칙(필요한 1개만): 백엔드 `.claude/skills/code-rules/backend.md`, 웹·모바일 `.claude/skills/code-rules/client.md`, 피드백 `.gemini/skills/writeloop-feedback-logic/SKILL.md`·`references/feedback-schema.md`.

## 커밋·보고
- 한국어 커밋(`fix:`, `feat:`, `refactor:`, `test:`, `chore:`, `docs:`) 논리 단위 분리.
- 최종 보고 한국어 10줄 이내: 커밋 해시, 변경 파일 수, 검증 요약 1줄, 특이사항·가정·사용자 확인 사항만 적는다.
