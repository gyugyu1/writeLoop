// 이웃 대화창(NpcMissionSheet)의 창·스크롤 칸 크기 규칙. 화면별 서브컴포넌트와 시트가 함께 쓴다.

export const MAX_LENGTH = 400;
/** 키보드가 떠 있을 땐 글자 수 줄을 아끼고, 한도에 가까워졌을 때만 보인다 */
export const COUNT_SHOWN_FROM = 300;
/**
 * 답장 쓰기·대화 내역 창의 높이 한도(화면 높이 비율). 대화(40%)보다 넉넉히 늘려 답장 쓰는 칸과 '표현 힌트'가 한눈에 보이게 한다.
 * 퍼센트 maxHeight는 안드로이드 Yoga가 안쪽 ScrollView를 납작하게 줄여 칩이 잘리고 스크롤도 안 돼 픽셀로 준다.
 */
export const TALL_DOCK_RATIO = 0.65;
/**
 * 대화(최신 대사) 창의 높이 한도(화면 비율)와, 그 안에서 본문 스크롤 칸이 쓰는 비율.
 * 나 답장 말풍선 + 2줄 대사 + 번역 보기 칩 + 추천 표현이 한꺼번에 붙어도 번역 보기 칩이 잘리지 않을 만큼 두되(40%→48%),
 * 스크롤 칸 비율은 항상 판 한도보다 작아야 판이 스크롤 칸을 줄여 자르지 않는다
 */
export const TALK_DOCK_MAX = "48%";
export const TALK_SCROLL_RATIO = 0.44;
/**
 * 답장 쓰기 창에서 가운데 스크롤 칸 밖 고정 부분(이름표 걸침·판 여백·테두리·[돌아가기] 머리·도우미 툴바 줄·입력 바·간격)의 높이.
 * 글자 수는 툴바 줄 오른쪽 끝에 들어가 따로 줄을 쓰지 않고, '표현 힌트'·'라룹이 찬스' 칩도 같은 툴바 줄(30)에 있다
 */
const COMPOSE_CHROME = 222;
/** 선물 고르기 창에서 가운데 스크롤 칸 밖 고정 부분(이름표 걸침·판 여백·테두리·[돌아가기] 머리)의 높이 */
export const GIFT_CHROME = 130;
/** 대화 내역 창에서 스크롤 칸 밖 고정 부분(바깥 칸 위 걸침·이름표 걸침·판 여백·테두리·아래 여백)의 높이 */
const HISTORY_CHROME = 100;
/** 답장 쓰기 가운데 스크롤 칸 최소 높이(대사 한 줄과 번역 보기 칩) */
export const COMPOSE_SCROLL_MIN = 96;

/** 답장 쓰기·대화 내역 창의 픽셀 높이 한도 */
export function tallDockMaxHeight(windowHeight: number): number {
  return Math.round(windowHeight * TALL_DOCK_RATIO);
}

/** 답장 쓰기 가운데 스크롤 칸의 픽셀 높이 한도. 창 한도에서 고정 부분과 아래 안전 영역을 뺀다 */
export function composeScrollMaxHeight(windowHeight: number, bottomInset: number): number {
  return Math.max(COMPOSE_SCROLL_MIN, tallDockMaxHeight(windowHeight) - COMPOSE_CHROME - bottomInset);
}

/** 대화 내역 스크롤 칸의 픽셀 높이 한도. 확정 높이가 없으면 안드로이드에서 내용 높이와 같아져 스크롤이 안 된다 */
export function historyScrollMaxHeight(windowHeight: number, bottomInset: number): number {
  return Math.max(COMPOSE_SCROLL_MIN, tallDockMaxHeight(windowHeight) - HISTORY_CHROME - bottomInset);
}

/** 선물 고르기 스크롤 칸의 픽셀 높이 한도 */
export function giftScrollMaxHeight(windowHeight: number, bottomInset: number): number {
  return Math.max(COMPOSE_SCROLL_MIN, tallDockMaxHeight(windowHeight) - GIFT_CHROME - bottomInset);
}

/** 대화창의 '나' 말풍선이 차지하는 최대 줄 수: 이웃의 영어 답장이 첫 화면에 바로 보이게 내 말은 짧게 접어 둔다(전문은 대화 내역에 있다) */
export const MINE_MAX_LINES = 2;
/** 답장 쓰기 이웃 대사 칸의 최소 높이: 번역 보기 칩 줄을 빼도 영어 세 줄이 잘리지 않는다 */
const COMPOSE_QUOTE_MIN = 124;
/**
 * 대사 칸 아래 오른쪽에 고정한 번역 보기 칩 줄(칩 30 + 아래 여백 8). 이름은 대화창 이름표에 이미 있어 칸 안에 다시 두지 않고,
 * 번역이 없으면 칩 줄도 없어 스크롤 칸이 칸 전체를 쓴다
 */
export const COMPOSE_QUOTE_CHIP_ROW = 30 + 8;
/** 키보드와 라룹이 귀띔 카드가 함께 있을 때의 이웃 대사 칸: 본문 두 줄 + 위아래 여백 + 번역 보기 칩 줄 */
export const COMPOSE_QUOTE_COMPACT = 24 * 2 + 8 * 2 + COMPOSE_QUOTE_CHIP_ROW;
/** 대화창 위 라룹이 귀띔 카드가 줄어들 수 있는 최소 높이(얼굴 걸침·머리 줄·본문 두 줄 남짓·아래 간격) */
export const LAROOP_CARD_MIN = 128;

/**
 * 답장 쓰기에서 이웃의 질문 칸(질문·번역 스크롤 + 아래 고정한 번역 칩 줄)이 차지할 수 있는 높이. 긴 질문은 칸 안에서 스크롤해 읽고,
 * 번역 보기 칩과 그 아래 표현 힌트는 늘 스크롤 밖에서 온전히 보인다. 키보드가 떠 있으면 남는 자리가 적어 더 작게 잡고,
 * 라룹이 귀띔 카드까지 위에 떠 있으면(laroopOpen) 대사 두 줄만 남겨 카드에 자리를 준다.
 */
export function composeQuoteMaxHeight(windowHeight: number, bottomInset: number, keyboardOpen: boolean, laroopOpen = false): number {
  if (keyboardOpen && laroopOpen) return COMPOSE_QUOTE_COMPACT;
  if (keyboardOpen) return Math.max(COMPOSE_QUOTE_MIN, Math.round(windowHeight * 0.16));
  return Math.max(COMPOSE_QUOTE_MIN, Math.round(composeScrollMaxHeight(windowHeight, bottomInset) * 0.5));
}
