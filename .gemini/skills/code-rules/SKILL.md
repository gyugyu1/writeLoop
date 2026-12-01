---
name: code-rules
description: WriteLoop 코드 규칙. 백엔드(DB 스키마·Flyway, LLM 요청·프롬프트·스키마, 설정·환경 변수)나 웹·모바일(API 응답 구조, 옛 앱 호환)을 바꾸거나, 그 테스트를 쓰거나, 그 변경을 검토할 때 읽는다.
---

# 코드 규칙

바뀌는 곳에 맞는 파일을 읽고 따른다. 둘 다 바뀌면(API 응답 구조 등) 둘 다 읽는다.

| 바뀌는 곳 | 읽을 파일 |
|---|---|
| 백엔드(DB 스키마·Flyway, LLM 요청·프롬프트·스키마, 설정·환경 변수, `docker-compose*.yml`·`application*.yml`), 채점 규칙, 검사 스크립트(`scripts/dev`) | `.gemini/skills/code-rules/backend.md` |
| 웹(`apps/frontend`), 모바일(`apps/mobile`), API 요청·응답 구조와 옛 앱 호환 | `.gemini/skills/code-rules/client.md` |

## 테스트(공통)

- 기대값을 느슨하게 잡아 아무 결과나 통과하게 만들지 않는다. 요구사항이 "결과는 3"이면 `isEqualTo(3)`이어야 한다.
- 이름이 `SpecTest`로 끝나는 클래스, `[spec]`으로 시작하는 테스트, `.spec.test.*` 파일은 2026-11-29 전 공정에서 `qa` 에이전트가 쓴 테스트다. 지금은 다른 테스트와 똑같이 다루고, 새 테스트에는 이 이름을 붙이지 않는다.
