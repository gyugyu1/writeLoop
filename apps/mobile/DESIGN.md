---
name: WriteLoop 모바일 (루프 도장 카드)
description: 질문 하나가 도장 카드 한 장인, 3D 로비와 한 세계로 이어지는 영어 쓰기 연습 앱
colors:
  accent: "#E36A00"
  accent-ink: "#A84F00"
  on-accent: "#FFFFFF"
  stamp: "#C8452F"
  stamp-empty: "#8A6A4F"
  ground: "#F4E7D0"
  panel: "#FFF6E6"
  paper: "#FFFFFF"
  sunken: "#EAD8BB"
  line: "#3D1B0F"
  ink: "#2B1810"
  ink-soft: "#6B4C36"
  ink-mute: "#76563E"
  highlight: "#FFE2C2"
  removed: "#B3261E"
  added: "#2E6B30"
  disabled: "#CDBBA3"
  scrim: "rgba(43, 24, 16, 0.45)"
typography:
  mission:
    fontFamily: "WriteLoopSans-ExtraBold"
    fontSize: "24px"
    fontWeight: 800
    lineHeight: "32px"
  question:
    fontFamily: "WriteLoopSans-Bold"
    fontSize: "17px"
    fontWeight: 700
    lineHeight: "24px"
  title:
    fontFamily: "WriteLoopSans-Bold"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: "22px"
  body:
    fontFamily: "WriteLoopSans-Medium"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: "24px"
  button:
    fontFamily: "WriteLoopSans-Bold"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: "22px"
  button-large:
    fontFamily: "WriteLoopSans-ExtraBold"
    fontSize: "19px"
    fontWeight: 800
    lineHeight: "24px"
  label:
    fontFamily: "WriteLoopSans-Medium"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: "20px"
  caption:
    fontFamily: "WriteLoopSans-Medium"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: "18px"
rounded:
  pill: "999px"
  panel: "20px"
  field: "18px"
  chip: "18px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.button-large}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "56px"
  button-primary-disabled:
    backgroundColor: "{colors.disabled}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.pill}"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "48px"
  round-icon-button:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    size: "48px"
  top-pill:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    typography: "{typography.title}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "48px"
  panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "14px 16px"
  sunken-group:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "12px 16px"
  mascot-bubble:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "14px 16px"
  input-field:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
  input-writing-active:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    padding: "12px 12px 8px"
  chip:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.chip}"
    padding: "6px 12px"
    height: "40px"
  stamp-done:
    backgroundColor: "{colors.stamp}"
    textColor: "{colors.panel}"
    rounded: "{rounded.pill}"
    size: "40px"
  stamp-now:
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.pill}"
    size: "40px"
  stamp-empty:
    textColor: "{colors.stamp-empty}"
    rounded: "{rounded.pill}"
    size: "40px"
---

# Design System: WriteLoop 모바일 (루프 도장 카드)

이 문서는 2026-11-30에 마무리 검토(Android, 판정 ship)를 마친 빌드에서 거꾸로 적었다. 값의 원본은 `src/theme/loop-card.ts`와 `src/theme/fonts.ts`이고, 이 문서와 코드가 다르면 코드가 맞다. 대상은 연습 흐름(질문 답변, 지금 생각나는 대로, 영어일기)과 기록·내정보·로그인 같은 2D 화면, 그리고 3D 로비 위에 겹쳐 그리는 HUD다. 3D 장면 자체는 이 문서의 대상이 아니다.

## Overview

**Creative North Star: "동네 가게 도장 쿠폰"**

질문 하나가 도장 카드 한 장이다. 제출할 때마다 도장 칸 하나가 찍히고, 카드가 차면 룹을 받는다. 화면은 크림 바탕 위에 진갈색 선을 두른 크림 판과 알약 버튼으로 되어 있고, 이 선과 주황은 3D 로비의 버튼과 같은 값이라 연습 화면과 로비가 한 앱으로 보인다. 라룹이가 말풍선으로 지금 할 미션 하나를 건넨다.

밀도는 낮게 둔다. 한 화면에 미션 하나, 큰 제목 하나, 주황 하나다. 피드백을 흰 카드로 길게 쌓지 않고, 판 안의 묶음은 테두리 없는 가라앉은 면으로 나눈다. 상태는 색만이 아니라 모양으로도 보인다(찍힌 도장은 채운 원, 지금 칸은 점선 원, 남은 칸은 빈 원).

밝은 모양 하나만 있다(`app.json`의 `userInterfaceStyle: "light"`). iOS와 Android가 같은 디자인을 쓰고, OS마다 다른 것은 안전 영역, 시스템 뒤로 가기, 동작 줄이기, 글자 크기 설정뿐이다.

**Key Characteristics:**
- 크림 바탕(`ground`)과 크림 판(`panel`), 2px 진갈색 선(`line`), 알약 모양 버튼
- 주황(`accent`)은 지금 할 미션 자리에만
- 도장 상태를 모양으로 구별하는 도장 칸 줄
- 라룹이 얼굴이 달린 흰 말풍선 안의 미션 제목 하나
- 앱에 넣은 글꼴 WriteLoop Sans(Pretendard 축소판), 굵기 500·700·800 셋
- 로비 HUD는 나무 팻말·나무 버튼·손그림 불꽃 같은 그림 자산으로 같은 세계를 잇는다

### 방향 계약과 다른 점

방향 계약(`.impeccable/surfaces/src-app-practice-feedback-tsx.md`, FORM seed:a6a755fb1e464c47)과 빌드가 다른 곳은 빌드가 맞다.

- 선: 계약은 2.5px `#3B2418`, 빌드는 2px `#3D1B0F`(`lineWidth`, `line`). 3D 로비 위 버튼(`lobby3d-screen.tsx`의 `LINE`, 테두리 2)과 같게 맞췄다.
- 주황: 계약은 `#E8700F`, 빌드는 `#E36A00`. 로비 주 버튼의 `ACCENT`와 같다.
- 글꼴: 계약 시안은 Gowun Dodum·Nunito였고, 빌드는 WriteLoop Sans 하나로 정했다.
- 지금 할 미션의 쓰기 칸과 지금 차수 점선 도장만 2.5px 선을 쓴다(지금 자리를 한 단계 강하게).

## Colors

따뜻한 크림과 진갈색 위에 주황과 도장 빨강, 두 점만 올린 팔레트다.

### Primary
- **미션 주황** (`accent`): 지금 할 미션 자리에만 쓴다. 지금 쓰는 쓰기 칸 테두리, 지금 차수의 점선 도장, 주 버튼(예: '다시 제출') 바탕.
- **진한 주황 글자** (`accent-ink`): 크림 위 주황 글자(대비 4.5 이상). 지금 차수 도장 칸 안의 글자처럼 지금 자리에서만.
- **주 버튼 글자** (`on-accent`): 주황 위 흰 글자. 큰 글자 대비(3:1)만 넘으므로 늘 `button-large`(19/800)로 쓴다.

### Secondary
- **도장 잉크 빨강** (`stamp`): 찍힌 도장에만 쓴다(연습 도장 칸, 로비 연속 칩의 숫자 도장).

### Neutral
- **크림 바탕** (`ground`): 화면 바탕, 하단 고정 줄 바탕.
- **크림 판** (`panel`): 판, 위 알약 줄, 보조 버튼, 칩 바탕.
- **흰 종이** (`paper`): 라룹이 말풍선, 입력 칸.
- **가라앉은 면** (`sunken`): 판 안이나 화면 안의 묶음(지난 답 인용, 교정 하나, 잘한 점, 완료 화면의 답). 테두리를 두지 않는다. 하단 줄 위 가는 가름줄에도 쓴다.
- **진갈색 선** (`line`): 판, 알약, 말풍선, 둥근 버튼의 2px 테두리.
- **잉크** (`ink`): 본문과 제목 글자. 링크·보조 버튼·잔액처럼 지금 미션이 아닌 강조도 잉크로 쓴다.
- **부드러운 잉크** (`ink-soft`): 설명 글자, 라벨.
- **흐린 잉크** (`ink-mute`): 해석, 작은 안내, placeholder.
- **빈 도장 갈색** (`stamp-empty`): 남은 도장 칸, 입력 칸의 1px 선, 칩 테두리, 막힌 버튼 테두리, 면 안 가는 가름줄.
- **고칠 곳 바탕** (`highlight`): 지운 부분과 고칠 곳 표시의 바탕.
- **지운 글자 / 고친 글자** (`removed` / `added`): 문법 교정의 지운 부분(취소선)과 고친 부분(굵게). 오류 글자에도 `removed`.
- **막힌 버튼** (`disabled`), **막** (`scrim`).

### Named Rules
**The One Orange Rule.** 주황은 지금 할 미션 자리 셋(지금 쓰는 쓰기 칸 테두리, 지금 차수 점선 도장, 주 버튼)에만 쓴다. 룹 잔액 알약, 링크, 보조 버튼, 라벨, 칩은 진갈색 선과 잉크로 그린다. 한 화면에 주 버튼은 하나다.

**The Red Is Ink Rule.** 도장 빨강은 찍힌 도장의 잉크다. 경고나 강조에 빌려 쓰지 않는다(오류는 `removed`).

## Typography

**Body Font:** WriteLoop Sans(Pretendard 1.3.9에서 앱에 쓰는 글자만 남긴 것, SIL OFL 1.1). 굵기마다 따로 등록한 이름 `WriteLoopSans-Medium`(500)·`WriteLoopSans-Bold`(700)·`WriteLoopSans-ExtraBold`(800) 셋만 넣었다.

**Character:** 둥글고 고른 한글 고딕 하나로 영어 답과 한국어 안내를 함께 쓴다. 위계는 크기보다 굵기와 색으로 만든다.

### Hierarchy
- **Mission** (800, 24/32): 미션 제목. 화면에 하나. 말풍선 안이나 완료 화면 제목.
- **Guide** (700, 18/24): 라룹이 말풍선의 안내 제목(빈 화면, 창 안의 팁, 불러오는 중). 말풍선 제목은 Mission과 Guide 두 단계만 쓴다: 지금 할 미션이나 화면의 큰 제목이면 Mission, 그 밖의 안내면 Guide.
- **Question** (700, 17/24): 도장 카드의 영어 질문.
- **Title** (700, 16/22): 위 알약 줄의 화면 이름, 잔액, 접는 칸 머리. 시트 제목은 18/24로 키워 쓴다.
- **Body** (500, 16/24): 본문과 입력 글자. 설명 문단은 15/22로 낮춰 쓴다.
- **Button** (700, 16/22): 보조 버튼 글자. **Button Large** (800, 19/24): 주 버튼 글자.
- **Label** (14/20): 라벨, 칩, 밑줄 링크. 토큰은 `fontFamilyFor("600")`이지만 600은 Medium으로 보인다(화면 평가에서 글자가 너무 굵다고 해서). 굵게 해야 하는 라벨은 `fontFamilyFor("700")`로 바꾼다.
- **Caption** (500, 13/18): 해석, 작은 안내, 보상 안내.

### Named Rules
**The One Big Title Rule.** 큰 제목(Mission 24/32 800)은 화면에 하나다. 나머지는 굵기를 낮춰 위계를 만든다.

**The No fontWeight Rule.** 앱 글꼴에는 `fontWeight`를 함께 주지 않는다. 굵기는 `fontFamily: fontFamilyFor("700")`처럼 글꼴 이름으로 고른다. Android에서는 등록한 이름에 `fontWeight` 700 이상을 주면 기기 기본 글꼴로 바뀌어 그려진다.

**The Same Font Placeholder Rule.** 모든 입력 칸은 `AppTextInput`을 쓴다. Android에서 placeholder가 기기 글꼴로 그려지는 문제 때문에, 칸이 비어 있으면 안내 글자를 앱 글꼴 `<Text>`로 겹쳐 그린다(원래 placeholder는 투명 글자로 남겨 화면 읽기가 읽는다).

## Layout

세로 화면 한 열이다. 화면 좌우 여백은 16(`space.lg`), 화면 안 묶음 사이도 16이다. 간격은 4·8·12·16·24·32 여섯 단계(`space`)를 쓴다.

화면은 위에서부터 위 알약 줄(닫기·뒤로 둥근 버튼, 화면 이름 알약, 오른쪽 룹 잔액 알약), 스크롤 내용, 하단 고정 줄 순서다. 하단 고정 줄은 왼쪽에 보조 버튼, 오른쪽에 주 버튼을 길게 두고, 안전 영역만큼 아래 여백을 준다.

질문에 답하기 화면(도장 카드)만 예외다. 위 알약 줄 대신 왼쪽 둥근 닫기(×)와 질문(·해석 보기)이 한 줄인 고정 질문 줄이 맨 위에 있고, 키보드가 올라오면 질문은 두 줄까지만 보인다(누르면 전체). 표현 칩은 직접 써 보는 연습이라 눌러도 쓰기 칸에 들어가지 않는 참고용이다(저장 칸만 눌린다). AI 코치 창에도 '문장에 넣기'는 없고 읽기·저장만 한다(영어일기·지금 영어로의 AI 코치 창도 같아서 '일기에 넣기'·'한 줄에 넣기'가 없고, 공용 표현 칩 몸통은 읽기 전용이다). 키보드가 올라오면 쓰기 칸 아래 칩 묶음은 감추고 같은 표현을 쓰기 칸과 버튼 줄 사이의 읽기 전용 가로 줄 하나로만 보여 한 화면에 중복되지 않게 한다.

연습 첫 화면(다시 쓰기)은 도장 카드(질문, 해석 보기, 도장 칸 줄과 보상 안내) → 라룹이 말풍선(미션 제목과 설명) → 지난 답 인용(고칠 곳 표시) → 주황 쓰기 칸 순이다. 고칠 문장과 쓸 칸을 가깝게 두고, 지금 차수의 잘한 점은 쓰기 칸 아래로 내려 쓰기 칸이 첫 화면에 들어오게 한다.

### Named Rules
**The 48 Rule.** 누르는 것은 모두 48dp 이상이다(`minTouch`; iOS 44pt도 넘는다). 그림이 작으면(도장 칸 40) `hitSlop`으로 채운다. 주 버튼은 56.

**The Same Balance Rule.** 룹 잔액은 같은 폰의 로비 알약과 같은 글을 보인다. 규칙은 `src/lib/lobby-top-row.ts` 하나다: 자리에 들어가면 '1,234룹', 모자라면 줄인 '1.2만룹'(내림, 소수 한 자리, 10만 이상 '12만룹', 억 단위까지). 로비가 줄였으면 연습 화면 알약도 줄인다. 화면 읽기 이름은 늘 전체 잔액이다.

## Elevation & Depth

거의 평평하고, 깊이는 선과 면의 높낮이로 만든다. 그림자는 바탕에서 떠 있는 판(도장 카드) 하나에만 부드럽게 준다. 판 안에서는 그림자 대신 한 단계 가라앉은 면(`sunken`)으로 묶음을 나눈다.

### Shadow Vocabulary
- **판 띄움** (`panelShadow`: 색 `line`, 불투명도 0.16, 반경 12, 아래로 6, Android elevation 4): `Panel`의 `raised`. 그림자 없는 판은 `flat`.
- **로비 HUD 띄움**: 연속 칩, 잔액 알약, HUD 메뉴 판은 3D 장면 위에 떠야 해서 검은 그림자를 더 짙게 쓴다(불투명도 0.4~0.5, 아래로 4~10). 로비 위 HUD에서만.

### Named Rules
**The No Nested Panel Rule.** 판 안에 판을 넣지 않는다. 판 안의 묶음은 테두리 없는 가라앉은 면(`sunken`)이고, 면 안을 다시 나눌 때는 `stamp-empty` 가는 가름줄을 쓴다. 판 안에 2px 선을 겹겹이 쌓지 않는다.

## Shapes

모서리는 둥글고 선은 두툼하다. 버튼과 위 알약 줄은 완전한 알약(`rounded.pill`), 판은 20, 말풍선·입력 칸·가라앉은 면은 18, 칩도 18이다. 높이 48 안팎의 한 줄 입력 칸(일기 제목·날짜)은 18이면 알약처럼 보여 10(`radius.fieldLine`, `inputLineFrame`)으로 줄인다. 선은 2px 진갈색이 기본이고, 지금 자리(쓰기 칸, 점선 도장)만 2.5px 주황이다. 입력 칸은 1px 갈색 선이다.

도장은 지름 40의 원이다. 라룹이 얼굴은 52 원에 2px 선, 말풍선은 얼굴 쪽 왼편에 45도로 돌린 꼬리가 달린다.

### Named Rules
**The Pill Means Press Rule.** 알약 모양은 누르는 버튼에만 쓴다(위 알약 줄의 화면 이름과 잔액은 로비 알약을 따른 머리 모양). 입력 칸은 알약이 아니라 `inputFrame`(흰 칸, 1px `stamp-empty` 선, 모서리 18)이다. 지금 할 미션의 쓰기 칸만 예외로 2.5px 주황 선이다.

## Components

### Buttons
두툼하고 손에 잡히는 알약.
- **Shape:** 완전한 알약(999), 2px 진갈색 선.
- **Primary:** 주황 바탕, 흰 19/800 글자, 하단 줄에서는 높이 56(`size="large"`), 좌우 24. 화면에 하나.
- **Secondary:** 크림 판 바탕, 잉크 16/700 글자, 높이 48.
- **Pressed:** 크기 0.97로 살짝 눌린다. 색은 바뀌지 않는다.
- **Disabled:** 주 버튼은 `disabled` 바탕에 `stamp-empty` 선, 보조 버튼은 선만 `stamp-empty`, 글자 `ink-mute`.
- **Loading:** 글자 대신 작은 회전 표시(주 버튼은 흰색, 보조는 잉크).
- **작은 알약:** 판 안의 '고친 문장 전체 보기', AI 코치 같은 버튼은 같은 알약을 높이 36~40으로 쓴다.
- **Round icon:** 48 원, 크림 바탕, 2px 선, 20pt 굵은 시스템 아이콘(닫기·뒤로). 누르면 0.96.

### Chips
- **Style:** 크림 판 바탕, 2px `stamp-empty` 선, 모서리 18, 14 라벨과 12 뜻 풀이. 오른쪽에 가는 가름줄로 나뉜 저장 칸.
- **State:** 저장한 표현은 선이 `added` 초록. 칩은 높이 40 이상.

### Cards / Containers
- **Panel:** 크림 판, 2px 진갈색 선, 모서리 20, 안쪽 14/16, 묶음 사이 8. 도장 카드는 `raised`(그림자).
- **Sunken group:** `sunken` 바탕, 선 없음, 모서리 18, 안쪽 12/16. 지난 답 인용, 교정 하나, 고친 문장, 완료 화면의 답.
- **Mascot bubble:** 라룹이 얼굴(52 원) + 흰 말풍선(2px 선, 모서리 18, 왼쪽 꼬리). 지금 할 미션이나 안내를 건넨다. 미션 제목은 이 안에.

### Inputs / Fields
- **Style:** `inputFrame`(흰 바탕, 1px `stamp-empty` 선, 모서리 18). 글자는 `body`. 한 줄 입력 칸은 `inputLineFrame`(모서리 10).
- **Date field:** 날짜는 'yyyy-mm-dd' 글자 칸으로 고치게 하지 않는다. '12월 1일 (화)' 글자를 보이는 한 줄 칸을 누르면 한 달 달력 창에서 고르고, 오늘 뒤는 막는다(`diary-entry/diary-date-field.tsx`).
- **Active writing field:** 지금 할 미션의 쓰기 칸만 2.5px 주황 선, 흰 바탕, 최소 높이 132. 잠기면 선이 `stamp-empty`로 바뀐다.
- **Placeholder:** `ink-mute`, 앱 글꼴(`AppTextInput`).
- **Error:** 칸 아래 `removed` 14 글자.

### Navigation
- **Top pill bar:** 왼쪽 48 둥근 버튼(닫기는 흐름을 닫고 로비로, 뒤로는 앞 화면으로), 화면 이름 알약(16/700), 오른쪽 끝 룹 잔액 알약(같은 크림·진갈색 선·잉크, 주황 아님. 로비 알약과 같은 동전 `LoopCoin` + 잔액, 화면 읽기 이름 'N룹 있어요'). 게스트나 불러오는 중이면 잔액을 숨긴다. 잔액은 룹을 받는 화면에만 둔다: 질문 답하기(처음부터), 지금 생각나는 대로(처음 받은 뒤), 질문 완료 화면(받는 순간). 질문 목록·기록·내정보·안내 문서에는 두지 않는다.
- **Sheet header:** 창(시트·모달)도 위 알약 줄과 같이 왼쪽 위 48 둥근 × 버튼(화면 읽기 이름 '닫기', `SheetCloseButton`)을 먼저 두고 그 오른쪽에 제목을 둔다. 오른쪽 '닫기' 알약은 쓰지 않는다.
- **Tabs:** 알약 안에 나눈 칸. 고른 칸은 진갈색(`ink`) 채움에 크림(`panel`) 700 글자, 나머지는 `ink-soft` 글자. 질문 판 난이도, 지금 생각나는 대로 보기, 기록 탭이 같다.
- **Bottom bar:** 크림 바탕, 위에 `sunken` 가는 가름줄, 보조 버튼 왼쪽, 주 버튼 오른쪽에 길게.
- 하단 탭은 없다. 기록·내정보는 왼쪽 위 '뒤로 가기'로 로비에 돌아온다.

### Stamp Row (signature)
도장 카드의 진척 줄. 도장 하나가 차수 하나다.
- **찍힘(done):** `stamp` 빨강으로 채운 40 원, -12도 기울임, 크림 글자 '1차'. 다시 볼 기록이 있으면 눌러서 그 차수의 답과 피드백을 본다.
- **지금(now):** 2.5px 주황 점선 원, `accent-ink` 글자.
- **남음 / 완료 칸:** 2px `stamp-empty` 빈 원, 갈색 글자. 완료 칸이 찍히면 찍힘과 같은 잉크.
- **보상 안내:** 칸 줄 아래 한 줄 caption(예: '완료하면 룹을 받아요', '+30룹').
- **찍는 움직임:** 방금 찍힌 칸에서 한 번만. 크기 1.6 → 0.92 → 1로 눌리며 자리 잡기(320ms, 지수 감속), 찍히는 순간 Medium 진동 한 번. 동작 줄이기면 크기 변화 없이 180ms 페이드만 하고 진동은 그대로 준다.

### Lobby HUD (로비 위 2D 층)
3D 로비 위에 겹치는 HUD는 같은 세계를 나무 재질로 옮긴다. 판·선·잉크는 같은 값(`#3D1B0F`, `#2B1810`, 크림)을 쓰고, 재질은 그림 자산이다.
- **연속 칩:** 라룹이 얼굴(칩 밖으로 살짝 큼), -10도 기운 빨간 숫자 도장, 'N일 연속 이어가는 중', 이번 주 요일 도장 줄. 칩 뒤로 손그림 불꽃이 타고 라룹이 얼굴이 넘기기 그림으로 움직인다. 화면이 안 보이거나 동작 줄이기면 멈춘다.
- **잔액 알약:** 동전과 '1,234룹'. 크림 알약, 2px 선. 누르면 홈쇼핑.
- **걸린 나무 팻말:** 화면 아래 나무 들보에 못과 밧줄로 걸린 팻말(질문에 답하기는 주황 팻말, 영어일기·지금 생각나는 대로는 나무 팻말). 천천히 흔들리고 누르면 눌린 그림으로 바뀐다. 글자와 아이콘은 앱이 위에 그린다.
- **둥근 나무 버튼:** 오른쪽 세로줄, 아이콘만(이름은 화면 읽기로). 누르면 면이 3pt 내려가고 메뉴가 열린 동안 active 그림.
- **HUD 메뉴:** 버튼 옆 크림 판(진갈색 선, 버튼 쪽 꼬리), 바깥 어두운 막.
- **그림 자산 출처:** 나무 팻말·들보·못·둥근 버튼·메뉴 칸 그림은 Codex가 만든 것(`C:\WriteLoop-asset\로비-나무버튼\`, 앱에는 `assets/images/lobby-hud/`, 목록 `src/components/lobby-hud/hud-art.ts`). 손그림 불꽃과 라룹이 넘기기 그림도 Codex가 만든 것(`C:\WriteLoop-asset\연속칩-애니메이션\output-v2\app`, 앱에는 `assets/images/streak/`, 목록 `streak-art.ts`). 그림을 바꿀 때는 같은 크기·축의 파일로 바꿔 끼운다. 이 그림은 만든 자산이라 코드 값으로 다시 그리지 않는다.
- HUD는 지금 `loop-card.ts`를 가져오지 않고 같은 값을 파일마다 상수로 둔다(아래 Don'ts의 드리프트 참고).

### 열린 방향(아직 규칙 아님)
마무리 검토가 다음에 해 볼 것으로 남긴 것. 지금은 규칙이 아니고, 하려면 따로 정한다.
- 도장에 잉크 번짐 같은 질감 넣기
- 도장 카드를 쿠폰 카드 실루엣(절취선, 구멍)으로
- 완료 화면의 완료 도장을 더 크게
- 로비의 나무 재질을 연습 화면으로 가져오기

## Do's and Don'ts

### Do:
- **Do** 값은 `src/theme/loop-card.ts`의 토큰(`colors`, `lineWidth`, `radius`, `space`, `type`, `inputFrame`, `panelShadow`, `minTouch`)에서 가져온다.
- **Do** 주황은 지금 쓰는 쓰기 칸 테두리, 지금 차수 점선 도장, 주 버튼에만 쓴다.
- **Do** 도장 상태를 모양으로도 구별한다: 찍힘은 빨간 채운 원 -12도, 지금은 주황 점선 원, 남음은 갈색 빈 원.
- **Do** 도장 움직임은 방금 찍힌 칸 하나에 한 번, Medium 진동 한 번. 동작 줄이기면 페이드만 하고 진동은 남긴다.
- **Do** 큰 제목(Mission 24/32 800)은 화면에 하나만 둔다.
- **Do** 판은 2px 진갈색 선의 크림 판으로, 판 안 묶음은 테두리 없는 `sunken` 면으로 나눈다.
- **Do** 입력 칸은 `AppTextInput`과 `inputFrame`을 쓴다.
- **Do** 굵기는 `fontFamilyFor(굵기)`로 고른다.
- **Do** 룹 잔액은 `lobby-top-row.ts`의 규칙으로 로비와 같은 글을 보인다.
- **Do** 누르는 것은 48dp 이상으로 만든다.
- **Do** 이 기능의 이름은 '지금 생각나는 대로'로 쓴다. 남긴 것의 개수는 'N줄'로 센다.
- **Do** 같은 것에는 같은 이름을 쓴다: 질문 연습은 '질문에 답하기'(로비 팻말, 위 줄 제목, 룹 안내), 일기 피드백의 표현 칩 묶음은 '써 볼 표현'(더 다듬어 보기의 '빈칸에 넣을 말'·'다른 표현'은 따로 정한 이름), 질문 답하기의 답 칸 아래 힌트 트레이 탭은 '표현'·'첫 문장'·'단어'(다시 쓰기는 '미션 표현'·'질문 힌트')와 저장 표현이 있을 때의 '내 표현', 쓰기 칸 아래 글자 수는 'N단어'(한도가 있는 칸은 한도에 가까울 때만 'N자 남음'을 붙인다).

### Don't:
- **Don't** 잔액 알약, 링크, 보조 버튼, 라벨, 칩에 주황을 쓰지 않는다.
- **Don't** 판 안에 판을 넣지 않는다. 1px 선 흰 카드로 교정을 늘어놓지 않는다.
- **Don't** 입력 칸을 알약 모양으로 만들지 않는다.
- **Don't** 제목 위에 머리 줄(kicker, eyebrow, '1/3 오늘의 질문' 같은 것)을 두지 않는다. 진행은 점이나 도장으로 보인다.
- **Don't** 큰 숫자를 띠로 늘어놓는 지표 묶음을 두지 않는다.
- **Don't** 앱 글꼴에 `fontWeight`를 함께 주지 않는다.
- **Don't** 어두운 모양을 만들지 않는다. 밝은 모양 하나다.
- **Don't** OS마다 디자인 언어를 바꾸지 않는다.
- **Don't** 이 문서를 근거로 지금 드리프트를 규칙으로 삼지 않는다: 관리자 화면(`admin-feedback-metrics-card.tsx`)의 eyebrow 머리 줄은 이 시스템 밖의 결함이고, 로비 HUD의 2.5px 선·`#FFF3DC` 칩 크림·파일마다 둔 색 상수는 토큰으로 옮기지 않은 드리프트다. 새 화면은 따르지 않는다.
