import { setStatusBarStyle } from "expo-status-bar";

/**
 * 상태 막대 영역까지 크림색으로 채우는 전체 화면 창들. 하나라도 열려 있으면 어두운 3D 로비가 가려진다.
 * 이웃 대화·엽서·질문·일기·생각 시트는 위쪽이 어두운 반투명 스크림인 바텀 시트라 여기에 넣지 않는다(밝은 글자 유지).
 */
export type LobbyCoverState = {
  focused: boolean;
  shop: boolean;
  closet: boolean;
  mirror: boolean;
  calendar: boolean;
};

/** 어두운 3D 로비가 실제로 보일 때만 상태 막대(시계·배터리)를 밝게 한다. 아니면 null(앱 기본 = 어두운 글자). */
export function lobbyStatusBarStyle(state: LobbyCoverState): "light" | null {
  const { focused, ...covers } = state;
  return focused && !Object.values(covers).some(Boolean) ? "light" : null;
}

/**
 * 전체 화면 크림 창(홈쇼핑·옷장·거울)을 열기 전에 쓴다. 바텀 시트(이웃 대화 등)는 어두운 스크림 위라 부르지 않는다.
 * 안드로이드의 Modal은 열리는 순간의 상태 막대 색을 그대로 복사하고 이후 바뀌어도 따라가지 않는다.
 * 선언한 <StatusBar>는 그리기가 끝난 뒤에야 적용되어 Modal이 이전 색(밝음)으로 뜨므로, 창을 열기 전에 어둡게 먼저 돌린다.
 */
export function darkenStatusBarBeforeSheet() {
  setStatusBarStyle("dark", false);
}
