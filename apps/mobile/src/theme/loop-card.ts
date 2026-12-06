// 모바일 개편 디자인("루프 도장 카드")의 공통 값.
// 테두리와 주황은 3D 로비 위 버튼(lobby3d-screen.tsx의 LINE, ACCENT)과 같은 값을 써서 로비와 한 앱처럼 보이게 한다.
// 다크 모드는 지원하지 않는다(밝은 모양 하나로 고정).

import { fontFamilyFor } from "./fonts";

export const colors = {
  /** 화면 바탕 */
  ground: "#F4E7D0",
  /** 크림 판(카드, 위 알약 줄) */
  panel: "#FFF6E6",
  /** 말풍선, 입력 칸 */
  paper: "#FFFFFF",
  /** 지난 답 인용처럼 한 단계 가라앉은 면 */
  sunken: "#EAD8BB",
  /** 테두리. 로비 버튼과 같다 */
  line: "#3D1B0F",
  /** 본문 글자. 로비 버튼 글자와 같다 */
  ink: "#2B1810",
  /** 설명 글자 */
  inkSoft: "#6B4C36",
  /** 보조 글자(해석, 안내) */
  inkMute: "#76563E",
  /** 지금 할 미션 자리(쓰기 칸 테두리, 지금 차수 점선 도장, 주 버튼)에만 쓴다. 로비 주 버튼과 같다.
   * 룹 알약, 링크, 보조 버튼, 라벨처럼 지금 할 미션이 아닌 것은 진갈색 선(line)과 잉크(ink)로 그린다 */
  accent: "#E36A00",
  /** 크림 위에 쓰는 주황 글자(대비 4.5 이상). 지금 차수 도장 칸 글자처럼 지금 할 미션 자리에만 */
  accentInk: "#A84F00",
  /** 고칠 곳 표시 바탕 */
  highlight: "#FFE2C2",
  /** 찍힌 도장 잉크 */
  stamp: "#C8452F",
  /** 아직 남은 도장 칸 */
  stampEmpty: "#8A6A4F",
  /** 문법 교정에서 지운 부분 */
  removed: "#B3261E",
  /** 문법 교정에서 고친 부분 */
  added: "#2E6B30",
  /** 주 버튼 위 글자 */
  onAccent: "#FFFFFF",
  /** 막힌 버튼 */
  disabled: "#CDBBA3",
  scrim: "rgba(43, 24, 16, 0.45)"
} as const;

export const lineWidth = 2;

/**
 * 아이콘과 글이 함께 든 작은 버튼(AI 코치, 달력)·탭·위 알약 줄 글자가 따를 폰 글자 크기 배율의 끝. 1.3배에서 아이콘과 글자가 붙고
 * 탭이 한 글자씩 끊겼다(2026-12-01 2차 촬영). 본문 글자는 막지 않는다
 */
export const CONTROL_MAX_FONT_SCALE = 1.15;

export const radius = {
  pill: 999,
  panel: 20,
  field: 18,
  /** 한 줄 입력 칸(높이 48 안팎). 18이면 높이의 반에 가까워 알약처럼 보여 줄였다(2026-12-01 화면 점검) */
  fieldLine: 10,
  chip: 18
} as const;

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32
} as const;

/**
 * 입력 칸의 테두리(지금 할 미션의 주황 쓰기 칸은 빼고). 알약 버튼(2px 진갈색 선)과 헷갈리지 않게 흰 칸에 얇은 갈색 선,
 * 모서리는 알약이 아닌 radius.field다. 판 안에 2px 선을 겹겹이 쌓지 않는다
 */
export const inputFrame = {
  borderRadius: radius.field,
  borderWidth: 1,
  borderColor: colors.stampEmpty,
  backgroundColor: colors.paper
} as const;

/** 한 줄 입력 칸(제목, 날짜처럼 높이 48 안팎)의 테두리. inputFrame과 같고 모서리만 radius.fieldLine이라 알약으로 보이지 않는다 */
export const inputLineFrame = {
  ...inputFrame,
  borderRadius: radius.fieldLine
} as const;

/** 터치 영역 최소 크기. Android 48dp를 지키면 iOS 44pt도 넘는다 */
export const minTouch = 48;

// 글꼴은 앱에 넣은 WriteLoop Sans(Pretendard를 줄인 것, theme/fonts.ts)다. 굵기는 fontWeight가 아니라 굵기마다 다른
// 글꼴 이름(fontFamily)으로 고른다. 이 값을 펼쳐 쓰는 스타일에서 fontWeight를 더하지 말고 fontFamily: fontFamilyFor(굵기)로 바꾼다.
// 큰 제목은 화면에 하나(미션 제목)만 두고, 나머지는 굵기를 낮춰 위계를 만든다.
export const type = {
  /** 미션 제목. 화면에 하나 */
  mission: { fontSize: 24, lineHeight: 32, fontFamily: fontFamilyFor("800") },
  /**
   * 안내 제목. 라룹이 말풍선 제목은 미션(지금 할 일·화면의 큰 제목)이면 mission, 빈 화면·창 안의 안내면 이것 두 단계만 쓴다(2026-12-01 화면 점검)
   */
  guide: { fontSize: 18, lineHeight: 24, fontFamily: fontFamilyFor("700") },
  /** 영어 질문 */
  question: { fontSize: 17, lineHeight: 24, fontFamily: fontFamilyFor("700") },
  /** 화면 제목(알약 줄) */
  title: { fontSize: 16, lineHeight: 22, fontFamily: fontFamilyFor("700") },
  /** 본문, 입력 글자 */
  body: { fontSize: 16, lineHeight: 24, fontFamily: fontFamilyFor("500") },
  /** 버튼 글자 */
  button: { fontSize: 16, lineHeight: 22, fontFamily: fontFamilyFor("700") },
  /** 주 버튼 글자. 흰 글자가 주황 위에서 큰 글자 대비(3:1)를 넘게 크고 굵게 */
  buttonLarge: { fontSize: 19, lineHeight: 24, fontFamily: fontFamilyFor("800") },
  /** 라벨, 칩 */
  label: { fontSize: 14, lineHeight: 20, fontFamily: fontFamilyFor("600") },
  /** 해석, 작은 안내 */
  caption: { fontSize: 13, lineHeight: 18, fontFamily: fontFamilyFor("500") }
} as const;

/** 판이 바탕에서 살짝 떠 보이게 하는 그림자 */
export const panelShadow = {
  shadowColor: colors.line,
  shadowOpacity: 0.16,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 6 },
  elevation: 4
} as const;
