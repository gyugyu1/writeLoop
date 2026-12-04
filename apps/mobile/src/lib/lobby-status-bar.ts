import { setStatusBarStyle } from "expo-status-bar";

/** 로비 위에 열려 크림색 바탕을 보이는 창들. 하나라도 열려 있으면 어두운 3D 로비가 가려진다. */
export type LobbyCoverState = {
  focused: boolean;
  shop: boolean;
  closet: boolean;
  mirror: boolean;
  sheet: boolean;
  npc: boolean;
  postcard: boolean;
  calendar: boolean;
};

/** 어두운 3D 로비가 실제로 보일 때만 상태 막대(시계·배터리)를 밝게 한다. 아니면 null(앱 기본 = 어두운 글자). */
export function lobbyStatusBarStyle(state: LobbyCoverState): "light" | null {
  const { focused, ...covers } = state;
  return focused && !Object.values(covers).some(Boolean) ? "light" : null;
}

/**
 * 안드로이드의 Modal은 열리는 순간의 상태 막대 색을 그대로 복사하고 이후 바뀌어도 따라가지 않는다.
 * 선언한 <StatusBar>는 그리기가 끝난 뒤에야 적용되어 Modal이 이전 색(밝음)으로 뜨므로, 창을 열기 전에 어둡게 먼저 돌린다.
 */
export function darkenStatusBarBeforeSheet() {
  setStatusBarStyle("dark", false);
}
