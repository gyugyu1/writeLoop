import { setStatusBarStyle } from "expo-status-bar";
import { darkenStatusBarBeforeSheet, lobbyStatusBarStyle, type LobbyCoverState } from "@/lib/lobby-status-bar";

jest.mock("expo-status-bar", () => ({ setStatusBarStyle: jest.fn() }));

const clear: LobbyCoverState = {
  focused: true,
  shop: false,
  closet: false,
  mirror: false,
  sheet: false,
  npc: false,
  postcard: false,
  calendar: false
};

describe("로비 상태 막대", () => {
  it("어두운 3D 로비만 보일 때 밝은 글자다", () => {
    expect(lobbyStatusBarStyle(clear)).toBe("light");
  });

  it("다른 화면이 위에 있으면 밝게 하지 않는다", () => {
    expect(lobbyStatusBarStyle({ ...clear, focused: false })).toBeNull();
  });

  it.each(["shop", "closet", "mirror", "sheet", "npc", "postcard", "calendar"] as const)(
    "크림 창(%s)이 열려 있는 동안은 앱 기본(어두운 글자)으로 돌아간다",
    (cover) => {
      expect(lobbyStatusBarStyle({ ...clear, [cover]: true })).toBeNull();
    }
  );

  it("창을 열기 전에 어둡게 먼저 바꾼다(안드로이드 Modal은 열릴 때의 색을 복사한다)", () => {
    darkenStatusBarBeforeSheet();
    expect(setStatusBarStyle).toHaveBeenCalledWith("dark", false);
  });
});
