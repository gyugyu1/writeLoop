---
status: accepted
date: 2026-12-10
decision-makers: gyuwon
---

# OpenAI 모델을 클라이언트별로 설정한다

## Context and Problem Statement

문장 피드백과 마을 대사는 필요한 응답 품질과 허용 시간이 다르다. 여러 클라이언트가 코치 모델 설정을 공유해 한 기능의 모델을 바꾸면 다른 기능도 영향을 받았다.

## Decision Drivers

* 글쓰기와 회고의 품질을 독립적으로 검증한다.
* 기능별 모델을 배포 설정으로 선택하고 같은 모델의 장애는 함께 차단한다.

## Considered Options

* 모든 기능에 공통 모델을 배정한다.
* 각 클라이언트와 NPC 오프닝에 독립 설정을 둔다.

## Decision Outcome

문장 피드백, 일기, Now in English 코치 피드백과 하루 회고의 기본 모델은 `gpt-6.1-terra`로 한다. 표현 코치, NPC 오프닝, NPC 답장·찬스·선물, 라룹이 일일 대사, 주간 성장 편지는 `gpt-6-luna`로 한다. 같은 모델로 전송하는 호출은 하나의 서킷을 공유한다.

### Consequences

* 배포 시 원하는 기능만 다른 모델로 전환할 수 있다.
* 모델 설정을 변경하면 해당 모델에서 프롬프트 캐시를 다시 채워야 한다.

### Confirmation

애플리케이션과 Compose 모델 기본값의 일치 여부를 테스트하고 관리자 AI 지표에서 기능별 입력 토큰과 캐시 비율을 확인한다.

## More Information

[기존 공통 모델 결정](0005-openai-gpt-6-luna-models.md)과 [요청 단위 마감](0016-llm-request-deadline-outside-transaction.md)을 참고한다.
