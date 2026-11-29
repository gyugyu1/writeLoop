---
version: 1
slug: "src-app-practice-feedback-tsx"
primary_target: "src/app/practice/feedback.tsx"
related_targets: ["src/app/practice/write.tsx","src/app/practice/complete.tsx","src/app/practice/[difficulty].tsx"]
---

## Scope

모바일 연습 흐름(질문 고르기 → 작성 → 피드백·다시 쓰기 → 완료). 첫 화면은 피드백(다시 쓰기). 모드: Operate. 같은 세계를 일기, Now, 기록, 내정보, 로그인 화면으로 넓힌다.

## Direction contract

THESIS: 질문 하나가 도장 카드 한 장이다. 제출할 때마다 도장 한 칸이 찍히고, 카드가 차면 룹을 받는다. 흰 카드를 쌓아 피드백을 길게 늘어놓는 학습 앱 배치를 버리고, 한 화면에 미션 하나만 둔다.

OWN-WORLD: 로비와 같은 크림 바탕(#F4E7D0)과 크림 판(#FFF6E6), 2.5px 진갈색 테두리(#3B2418), 알약 버튼. 주황(#E8700F)은 지금 할 미션과 그 주 버튼에만 쓴다. 도장 잉크 빨강(#C8452F)은 찍힌 도장에만 쓴다. 상태는 모양으로도 보인다: 찍힘은 채운 원을 기울여 표시, 지금은 주황 점선 원, 남은 칸은 갈색 빈 원. 라룹이가 말풍선으로 미션을 건넨다.

STORY: 학습자는 질문과 몇 번째 시도인지 한눈에 알고, 이번에 고칠 것 하나를 읽는다. 바로 아래 칸에서 문장을 고쳐 다시 제출하고, 도장이 찍혀 진척을 느낀다.

FIRST VIEWPORT: 위에 알약 줄(닫기, 화면 이름, 룹). 그 아래 도장 카드(영어 질문 17pt, 한국어 해석 13pt, 도장 칸 줄과 완료 보상). 가운데에 라룹이 얼굴과 말풍선, 말풍선 안에 미션 제목 24pt 하나와 설명 두 줄. 그 아래 지난 답 인용, 고칠 곳 표시, 주황 테두리의 다시 쓰기 칸(미리 채움), 표현 칩. 하단 고정 줄에 '힌트'(테두리 버튼)와 주황 '다시 제출'.

FORM: 카페·동네 가게 도장 쿠폰 카드. 내 후보 목록 7개 중 6번째. seed:a6a755fb1e464c47

Signature interaction: 제출하면 지금 칸에 도장이 쾅 찍힌다(짧게 눌리는 크기 변화, 기울기, 진동 한 번. 동작 줄이기면 페이드). 찍힌 칸을 누르면 그 차수의 답과 피드백을 다시 본다.

Raises: 주황은 지금 할 미션에만(오리엔티어링). 지난 시도는 사라지지 않고 도장 칸으로 남는다(항공권 지갑). 상태는 모양으로도(분광선). 큰 제목은 화면에 하나(Saville). 답변 취소처럼 되돌리기 어려운 동작은 주 버튼에서 떨어뜨린 테두리 버튼(개발 도구).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- 화면 흐름 재설계 세부(질문 고르기와 작성을 합칠지, 완료 화면 구성)는 사용자와 정한다.
- 글꼴: 시안은 Gowun Dodum·Nunito. 앱에 넣을 글꼴은 구현 때 정한다.
