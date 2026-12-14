---
name: task-triage
description: WriteLoop 작업 분류 상세 기준(일상은 GEMINI.md 사용, 상세 확인 시만 읽음).
---

# 작업 분류

> **Gemini 순수 오케스트레이터 안내(2026-12-02)**: 일상 작업에서는 `GEMINI.md`의 "작업 분류 (인라인)"만 보고 바로 분류·위임하며, 이 파일은 상세 기준 확인이 필요할 때만 읽는다.

변경 작업을 시작하면 아래 순서로 정하고, 다음에 읽을 스킬을 읽는다. 분류는 메인 세션이 스스로 정하고 사용자에게 확인받지 않는다(2026-11-29 사용자 결정. 빠른 개발이 먼저다). 일반 작업이나 설계 먼저로 정했으면 시작할 때 한 줄로 알린다.

## 1. 작업 지침 변경인지

- 작업 지침(`.claude/CLAUDE.md`, `.claude/agents/*.md`, `.claude/skills/*/SKILL.md`, 저장소 루트의 `GEMINI.md`, `.gemini/skills/`)을 바꾸면 작업 지침 변경이다. 아래 2를 정하지 않고 `instruction-change`를 따른다.
- 작업 지침과 다른 파일을 함께 바꾸면 두 작업으로 나눈다. 작업 지침은 작업 지침 변경으로, 나머지는 아래 2로 정한다.
  - 다만 지침이 가리키는 안내 파일(`private/README.md`, `private/.gitignore`, `docs/README.md`, `docs/guides/claude-work-process.ko.md`처럼 지침 규칙을 설명하거나 따르는 파일)을 지침과 함께 고칠 때는 지침 변경에 넣어 함께 반영한다.
  - `private/review-queue.md`, 명세(`private/specs/`), 실행 기록(`private/runs/`), (사용자 요청 시) `private/backlog.md` 항목 추가·정리는 다른 파일로 치지 않는다.

## 2. 검토 강도

줄 수가 아니라 바뀌는 곳으로 정한다.

- 일반 작업: 다음 중 하나라도 바뀐다. 구현을 커밋한 뒤 독립 검토를 받는다(`work-process/general-review.md`).
  - API 요청·응답
  - DB 스키마(마이그레이션, 엔티티 매핑)
  - LLM 프롬프트·스키마·모델
  - 운영 설정(`infra/nginx`, `docker-compose*.yml`, `.github/workflows`, `scripts/ops`, `application*.yml`)
  - 포인트·구매·보상·보유 물품처럼 사용자의 재화와 소유가 바뀌는 로직
  - 로그인·인증·권한
  - 두 영역 이상(백엔드, 웹, 모바일)에 걸친 동작 변경
- 설계 먼저: 일반 작업 가운데 되돌리기 어려운 것(열 삭제·이름 변경, 기존 데이터 옮기기, 인증 방식 변경, 결제). 되돌리기 어려운 위험은 구현 전에 사용자에게 확인받는다(`work-process`의 "물어야 하는 것"). 구현 전 설계 검토는 메인 세션이 필요하다고 볼 때만 받고, 구현 뒤에는 늘 검토받는다.
- 단순 작업: 그 밖의 모든 것. 한 영역 안의 화면·동작 변경, 수치 조정, 3D 장면·애셋 반영, 버그 수정, 리팩터링, 의존성 올리기, 검사 도구, Claude 설정, 문서. 기본은 독립 검토 없이 작업 세션이 구현·자체 검증·커밋하고 메인 세션이 확인·병합하되, `Codex - worker`가 구현한 코드 변경은 병합 후 반드시 `Gemini - reviewer (Neon)`(대체 `Claude - reviewer` → `Antigravity - reviewer (Opus)`) 독립 검토를 받는다(`Codex - 3D modeler` 제외, 2026-12-03, 2026-12-11 사용자 결정).
- 작업 중에 바뀌는 곳이 늘어 일반 작업의 목록에 걸리면 일반 작업으로 올린다.

## 3. 다음에 읽을 스킬

| 분류 | 읽을 스킬 |
|---|---|
| 작업 지침 변경 | `instruction-change` |
| 화면 문구, 문서, 주석만 바꿈 | 없음. 작업 세션에 위임해 고치고 커밋한 뒤 확인·병합한다(`work-process`의 "하위 작업 에이전트로 나눠 하기") |
| 그 밖의 단순 작업, 일반 작업, 설계 먼저 | `work-process` |
| 위 작업 중 `apps/` 아래나 운영 설정(`docker-compose*.yml`, `application*.yml`, `infra/nginx`)이 바뀌면 | 원본 `.claude/skills/code-rules/`도 참고(작업 세션에도 전달) |

이어서 할 때(새 세션, 대화 요약 뒤)는 `work-process`의 "이어서 하기와 보고"대로 어디까지 했는지 먼저 본다.

## review-queue와 backlog

(`GEMINI.md`의 "구조 요약" 참고. 독립 검토 대기: `private/review-queue.md`, 작업 목록: `private/backlog.md`)

- **`private/backlog.md`와 `private/backlog-archive-2026.md`는 사용자 열람·기록 전용이다.** 사용자가 명시적으로 요청하지 않는 한 읽지도, 수정하지도 않는다(2026-12-02 사용자 결정).
- 에이전트가 작업 전후·push 전에 참조·갱신하는 파일은 **`private/review-queue.md`**(독립 검토 대기 / push 관문)뿐이다. 필요 시 `private`에서 `git pull`하고, 검토를 통과하면 해당 줄을 지워 `private`에서 커밋한다(push는 요청받았을 때).
- 작업 중 새로 발견한 문제나 남은 일·후속 과제는 `backlog.md`에 자동으로 쓰지 않고 최종 보고에 간결히 알린다.
- 사용자가 `backlog.md` 조회·수정을 명시적으로 요청한 경우에만 전체를 통째로 읽지 않고 필요한 부분만 검색해 읽으며, 번호·분류·최근 완료 10건 유지(`backlog-archive-2026.md` 분리) 규칙은 `backlog.md` 머리말을 따른다(2026-10-26, 2026-12-02 사용자 결정).
- 개선점 보고서(`private/reports/project/writeloop-improvement-review-2026-10-22.ko.md`)에 항목별 근거가 있다.
