// 외모 고르기 판(components/appearance/appearance-picker): 탭 줄이 세로로 늘어나지 않고(눈·머리 같은 칸을 바꿔도 탭 높이가 그대로),
// 선택지는 색 말고 모양(체크)으로도 골랐음을 알리며, 칩과 색 칸의 터치 영역이 48 이상이다.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";
import AppearancePicker from "@/components/appearance/appearance-picker";
import { DEFAULT_APPEARANCE } from "@/lib/lobby3d/appearance";
import type { AppearanceOption } from "@/lib/lobby3d/appearance-options";
import { colors, minTouch, radius, space } from "@/theme/loop-card";

jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});

function option(slot: AppearanceOption["slot"], id: string, label: string, extra: Partial<AppearanceOption> = {}): AppearanceOption {
  return { slot, id, label, special: false, owned: true, price: null, color: undefined, ...extra } as AppearanceOption;
}

const options = {
  hair: [option("hair", "buzz-cut", "짧은 머리"), option("hair", "wolf-cut", "울프컷", { special: true, owned: false, price: 120 }), option("hair", "quiff", "올린 앞머리", { special: true, owned: true })],
  hairColor: [option("hairColor", "ink", "먹빛", { color: "#222222" }), option("hairColor", "mint", "민트", { color: "#88DDBB" })],
  eyes: [option("eyes", "button", "단추 눈")],
  nose: [option("nose", "triangle", "세모 코")],
  skin: [option("skin", "peach", "복숭아빛", { color: "#F5C9A8" })]
};

const FIVE = ["hair", "hairColor", "eyes", "nose", "skin"] as const;

function flat(node: { props: { style?: unknown } }): Record<string, unknown> {
  return (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
}

function renderPicker(slots: readonly (typeof FIVE)[number][] = FIVE, onSelect = jest.fn()) {
  return render(<AppearancePicker value={DEFAULT_APPEARANCE} slots={slots} options={options as never} onSelect={onSelect} reduceMotion hidePreview />);
}

describe("외모 고르기 판 탭 줄", () => {
  it("탭 줄은 세로로 늘어나지 않고 안의 탭을 가운데에 둔다(탭을 바꿔도 높이가 흔들리지 않게)", async () => {
    await renderPicker();
    const tablist = screen.getByTestId("appearance-tabs");
    expect(flat(tablist)).toMatchObject({ flexGrow: 0, flexShrink: 0 });
    // 안쪽 줄이 늘어난 높이를 탭에 채우지 않는다
    expect(StyleSheet.flatten(tablist.props.contentContainerStyle)).toMatchObject({ alignItems: "center" });
  });

  it("탭 터치 영역은 48 이상이고, 칸을 바꿔도 탭 높이가 같다", async () => {
    await renderPicker();
    const heights = () => screen.getAllByRole("tab").map((tab) => flat(tab).minHeight);
    const before = heights();
    expect(before.every((h) => (h as number) >= minTouch)).toBe(true);
    await fireEvent.press(screen.getByRole("tab", { name: "눈" }));
    expect(heights()).toEqual(before);
    expect(screen.getByRole("tab", { name: "눈" }).props.accessibilityState).toMatchObject({ selected: true });
  });

  it("알약 틀은 안쪽 선택 알약이 둥근 테두리를 넘지 않게 잘라 낸다", async () => {
    await renderPicker();
    expect(flat(screen.getByTestId("appearance-tabs-frame"))).toMatchObject({ overflow: "hidden", borderRadius: radius.pill, flexGrow: 0, flexShrink: 0 });
  });

  it("선택지 목록은 남는 높이를 차지한다", async () => {
    await renderPicker();
    const list = screen.getByTestId("appearance-options");
    expect(flat(list)).toMatchObject({ flex: 1 });
  });
});

describe("외모 고르기 판 선택지", () => {
  it("고른 칩은 잉크 바탕에 체크를 달고, 주황을 쓰지 않는다. 안 고른 칩은 체크가 없다", async () => {
    await renderPicker();
    const on = screen.getByRole("radio", { name: "머리 모양 짧은 머리" });
    const off = screen.getByRole("radio", { name: "머리 모양 올린 앞머리, 가진 모양" });
    expect(on.props.accessibilityState).toMatchObject({ checked: true });
    expect(flat(on).backgroundColor).toBe(colors.ink);
    expect(flat(off).backgroundColor).toBe(colors.panel);
    expect(JSON.stringify(flat(on))).not.toContain(colors.accent);
    expect(screen.getAllByTestId("appearance-check")).toHaveLength(1);
    // 터치 영역
    expect(flat(on).minHeight as number).toBeGreaterThanOrEqual(minTouch);
    expect(flat(off).minHeight).toBe(flat(on).minHeight);
  });

  it("칩은 홀수 개여도 늘어나지 않고 모두 같은 2열 너비다", async () => {
    await renderPicker();
    const styles = ["머리 모양 짧은 머리", "머리 모양 울프컷, 120룹", "머리 모양 올린 앞머리, 가진 모양"].map((name) => flat(screen.getByRole("radio", { name })));
    expect(new Set(styles.map((s) => s.width)).size).toBe(1);
    const { width: windowWidth } = Dimensions.get("window");
    expect(styles[0].width).toBe(Math.floor((windowWidth - space.lg * 2 - space.sm) / 2));
    expect(styles.every((s) => !s.flexGrow)).toBe(true);
  });

  it("가격 칩과 가진 모양 칩과 보통 칩의 높이 기준이 같다", async () => {
    await renderPicker();
    const heights = ["머리 모양 짧은 머리", "머리 모양 울프컷, 120룹", "머리 모양 올린 앞머리, 가진 모양"].map((name) => flat(screen.getByRole("radio", { name })).minHeight);
    expect(new Set(heights).size).toBe(1);
  });

  it("색 칸은 48 이상이고, 고른 색은 주황이 아닌 선 두 겹과 체크로 알린다", async () => {
    await renderPicker();
    await fireEvent.press(screen.getByRole("tab", { name: "머리색" }));
    const on = screen.getByRole("radio", { name: "머리색 먹빛" });
    const off = screen.getByRole("radio", { name: "머리색 민트" });
    expect(on.props.accessibilityState).toMatchObject({ checked: true });
    expect(flat(on).minHeight as number).toBeGreaterThanOrEqual(minTouch);
    expect(flat(on).width).toBe(flat(off).width);
    expect(screen.getAllByTestId("appearance-check")).toHaveLength(1);
    expect(screen.getByTestId("appearance-swatch-ring-ink")).toBeTruthy();
    expect(JSON.stringify(flat(screen.getByTestId("appearance-swatch-ring-ink")))).not.toContain(colors.accent);
  });
});
