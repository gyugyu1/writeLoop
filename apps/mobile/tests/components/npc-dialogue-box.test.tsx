// 동물의 숲 스타일 NPC 대화창(공용 판), 가게 NPC 대화창, 번역 보기 칩, 말풍선 주 버튼 모양.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, StyleSheet, Text, View } from "react-native";
import { NpcDialogueBox } from "@/components/npc-dialogue-box";
import { ShopNpcDialogue, type ShopTalk } from "@/components/lobby3d/screen/shop-npc-dialogue";
import { BubbleButton } from "@/components/lobby3d/screen/lobby-bubbles";
import { styles as lobbyStyles } from "@/components/lobby3d/screen/styles";
import { TranslationToggle } from "@/components/translation-toggle";
import { NPC_DIALOGUE_COLORS, NPC_DIALOGUE_TITLES, type DialogueNpcId } from "@/lib/npc-dialogue";
import { fontFamilyFor } from "@/theme/fonts";
import { colors } from "@/theme/loop-card";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
});
afterEach(() => jest.restoreAllMocks());

describe("말풍선 주 버튼(장소·인사·펫 말풍선 공용)", () => {
  it("질문 화면 주 버튼(PillButton primary)과 같은 모양: 주황 바탕, 진갈색 2px 테두리, 완전 알약, 44~48 높이, 흰 800 글자", () => {
    const button = StyleSheet.flatten(lobbyStyles.bubbleButton);
    expect(button).toMatchObject({ backgroundColor: colors.accent, borderColor: colors.line, borderWidth: 2, borderRadius: 999 });
    expect(button.minHeight).toBeGreaterThanOrEqual(44);
    expect(button.minHeight).toBeLessThanOrEqual(48);
    const text = StyleSheet.flatten(lobbyStyles.bubbleButtonText);
    expect(text).toMatchObject({ color: colors.onAccent, fontFamily: fontFamilyFor("800") });
    expect(text).not.toHaveProperty("fontWeight");
    // 누르는 동안 살짝 작아지고 짙어진다
    expect(StyleSheet.flatten(lobbyStyles.bubbleButtonPressed)).toMatchObject({ backgroundColor: colors.accentInk });
  });

  it("BubbleButton은 글을 이름으로 가진 버튼이고 누르면 onPress를 부른다", async () => {
    const onPress = jest.fn();
    await render(<BubbleButton label="들어가기" onPress={onPress} />);
    const button = screen.getByRole("button", { name: "들어가기" });
    expect(button).toHaveStyle({ backgroundColor: colors.accent, borderRadius: 999 });
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("NPC 대화창(NpcDialogueBox)", () => {
  it.each(Object.keys(NPC_DIALOGUE_TITLES) as DialogueNpcId[])("%s: 이름표 알약은 NPC 색에 흰 글자이고, 닫기 버튼이 있다", async (npc) => {
    const onClose = jest.fn();
    await render(
      <NpcDialogueBox npc={npc} title={NPC_DIALOGUE_TITLES[npc]} onClose={onClose}>
        <Text>Hello!</Text>
      </NpcDialogueBox>
    );
    expect(screen.getByTestId("npc-dialogue-name-tag")).toHaveStyle({ backgroundColor: NPC_DIALOGUE_COLORS[npc], borderRadius: 999 });
    expect(screen.getByRole("header", { name: NPC_DIALOGUE_TITLES[npc] })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("NPC 색은 서로 다르고 흰 글자와 대비 4.5:1을 넘는다", () => {
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const values = Object.values(NPC_DIALOGUE_COLORS);
    expect(new Set(values).size).toBe(values.length);
    for (const hex of values) expect(1.05 / (luminance(hex) + 0.05)).toBeGreaterThan(4.5);
  });

  it("판은 크림 바탕에 진갈색 2px 테두리다", async () => {
    await render(<NpcDialogueBox npc="oliver" title="올리버 · 구름 우체부" onClose={() => {}} testID="box"><View testID="child" /></NpcDialogueBox>);
    const panel = screen.getByTestId("child").parent;
    expect(panel).toHaveStyle({ backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 2 });
  });
});

describe("가게 NPC 대화창(ShopNpcDialogue)", () => {
  const talk = (over: Partial<ShopTalk> = {}): ShopTalk => ({
    npc: "arthur", line: { en: "Welcome! Take your time.", ko: "어서 와! 천천히 둘러봐." }, actionLabel: "계산하기", key: 1, ...over
  });
  const renderTalk = (value: ShopTalk | null, onAction = jest.fn(), onClose = jest.fn()) =>
    render(<ShopNpcDialogue talk={value} bottomInset={20} reduceMotion onAction={onAction} onClose={onClose} />);

  it("대화가 없으면 그리지 않는다", async () => {
    await renderTalk(null);
    expect(screen.queryByTestId("shop-npc-dialogue")).toBeNull();
  });

  it("영어 한마디와 처음엔 숨긴 번역, 이름표, 주 버튼과 닫기 버튼을 보인다", async () => {
    const onAction = jest.fn();
    const onClose = jest.fn();
    await renderTalk(talk(), onAction, onClose);
    expect(screen.getByText("아서 · 가구점 주인")).toBeTruthy();
    expect(screen.getByText("Welcome! Take your time.")).toBeTruthy();
    expect(screen.queryByText("어서 와! 천천히 둘러봐.")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
    expect(screen.getByText("어서 와! 천천히 둘러봐.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "계산하기" }));
    expect(onAction).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));
    await fireEvent.press(screen.getByRole("button", { name: "대화 닫기" }));
    expect(onClose).toHaveBeenCalledTimes(2);
    // 아래 안전 영역만큼 더 띄운다
    expect(screen.getByText("Welcome! Take your time.").parent?.parent).toHaveStyle({ paddingBottom: 32 });
  });

  it("주 버튼이 없으면(손님 인사) 닫기만 두고, 새 말(key)이면 번역을 다시 숨긴다", async () => {
    const view = await renderTalk(talk({ actionLabel: null }));
    expect(screen.queryByTestId("shop-npc-action")).toBeNull();
    expect(screen.getByRole("button", { name: "닫기" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
    expect(screen.getByText("어서 와! 천천히 둘러봐.")).toBeTruthy();
    await view.rerender(<ShopNpcDialogue talk={talk({ npc: "leo", actionLabel: "머리 바꾸기", key: 2, line: { en: "Take a seat.", ko: "앉아 봐." } })}
      bottomInset={20} reduceMotion onAction={() => {}} onClose={() => {}} />);
    expect(screen.getByText("레오 · 미용사")).toBeTruthy();
    expect(screen.queryByText("앉아 봐.")).toBeNull();
    expect(screen.getByRole("button", { name: "머리 바꾸기" })).toBeTruthy();
  });
});

describe("번역 보기 칩(TranslationToggle)", () => {
  it("밑줄 링크가 아닌 작은 알약 칩이고, 눌림 영역 48을 지키며 펼침 상태를 알린다", async () => {
    await render(<TranslationToggle translation="안녕" />);
    const chip = screen.getByRole("button", { name: "번역 보기" });
    expect(chip).toHaveStyle({ borderRadius: 999, minHeight: 32 });
    expect(chip).toBeCollapsed();
    expect(chip.props.hitSlop).toMatchObject({ top: 8, bottom: 8 });
    expect(StyleSheet.flatten(screen.getByText("번역 보기").props.style)).not.toHaveProperty("textDecorationLine");
    await fireEvent.press(chip);
    expect(screen.getByText("안녕")).toBeTruthy();
    expect(screen.getByRole("button", { name: "번역 숨기기" })).toBeExpanded();
  });
});
