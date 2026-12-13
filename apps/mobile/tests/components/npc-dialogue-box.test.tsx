// 동물의 숲 스타일 NPC 대화창(공용 판), 오른쪽 위 선택지 말풍선, 타자기 대사, 가게 NPC 대화창, 번역 보기 칩, 말풍선 주 버튼 모양.
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { AccessibilityInfo, Animated, Dimensions, ScrollView, StyleSheet, Text, View, processColor } from "react-native";
import {
  CARD_PEEK_MIN, CHOICE_STABLE_ROOM, NpcDialogueBox, dialogueDockScrollRoom, dialogueScrollHeight, dialogueScrollMaxHeight, resolveDockMaxHeight
} from "@/components/npc-dialogue-box";
import {
  CHOICE_BUBBLE_COLOR, CHOICE_BUBBLE_OVERLAP, CHOICE_HIGHLIGHT_COLOR, DialogueChoiceBubble
} from "@/components/dialogue/dialogue-choice-bubble";
import {
  TYPE_CHAR_MS, TYPE_COMMA_PAUSE_MS, TYPE_SENTENCE_PAUSE_MS, TypewriterText, typewriterDelay
} from "@/components/dialogue/typewriter";
import { ShopNpcDialogue, type ShopTalk } from "@/components/lobby3d/screen/shop-npc-dialogue";
import { BubbleButton } from "@/components/lobby3d/screen/lobby-bubbles";
import { styles as lobbyStyles } from "@/components/lobby3d/screen/styles";
import { TranslationToggle } from "@/components/translation-toggle";
import { DIALOGUE_PAGE_MAX_CHARS, paginateDialogue, splitDialoguePages } from "@/lib/dialogue-pages";
import { NPC_DIALOGUE_COLORS, NPC_DIALOGUE_TITLES, type DialogueNpcId } from "@/lib/npc-dialogue";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, lineWidth, space } from "@/theme/loop-card";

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
  it.each(Object.keys(NPC_DIALOGUE_TITLES) as DialogueNpcId[])("%s: 이름표 알약은 NPC 색에 흰 글자이고, 판 안에 닫기 버튼을 두지 않는다", async (npc) => {
    await render(
      <NpcDialogueBox npc={npc} title={NPC_DIALOGUE_TITLES[npc]}>
        <Text>Hello!</Text>
      </NpcDialogueBox>
    );
    expect(screen.getByTestId("npc-dialogue-name-tag")).toHaveStyle({ backgroundColor: NPC_DIALOGUE_COLORS[npc], borderRadius: 999 });
    expect(screen.getByRole("header", { name: NPC_DIALOGUE_TITLES[npc] })).toBeTruthy();
    // 이름표 글은 캐릭터 이름만이다(직업·가운뎃점 없음)
    expect(NPC_DIALOGUE_TITLES[npc]).not.toContain("·");
    expect(screen.queryByRole("button")).toBeNull();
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

  it("판은 크림 바탕에 진갈색 2px 테두리의 둥근 사각형이다", async () => {
    await render(<NpcDialogueBox npc="oliver" title="올리버" testID="box"><View testID="child" /></NpcDialogueBox>);
    expect(screen.getByTestId("npc-dialogue-frame")).toHaveStyle({ backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 2 });
    const radius = StyleSheet.flatten(screen.getByTestId("npc-dialogue-frame").props.style).borderRadius as number;
    expect(radius).toBeGreaterThanOrEqual(16);
    expect(radius).toBeLessThan(999);
  });

  it("onPress·pressLabel을 주면 판 전체가 버튼 하나가 되고, indicator면 아래 가운데 다음 표시를 둔다", async () => {
    const onPress = jest.fn();
    const view = await render(
      <NpcDialogueBox npc="leo" title="레오" onPress={onPress} pressLabel="대사 모두 보기"><Text>Hi</Text></NpcDialogueBox>
    );
    expect(screen.queryByTestId("npc-dialogue-next")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "대사 모두 보기" }));
    expect(onPress).toHaveBeenCalledTimes(1);
    await view.rerender(<NpcDialogueBox npc="leo" title="레오" indicator><Text>Hi</Text></NpcDialogueBox>);
    expect(screen.queryByRole("button", { name: "대사 모두 보기" })).toBeNull();
    expect(screen.getByTestId("npc-dialogue-next")).toBeTruthy();
  });
});

describe("NPC 대화창 본문 스크롤(잘림 방지)", () => {
  it("본문은 세로 스크롤 칸 안에 있어 높이 한도를 넘는 긴 대사·번역·번역 보기 칩도 끝까지 스크롤해 읽는다", async () => {
    await render(
      <NpcDialogueBox npc="hazel" title="헤이즐" dockStyle={{ maxHeight: "40%" }}>
        <Text>{"Very long line. ".repeat(60)}</Text>
        <TranslationToggle translation="아주 긴 번역" />
      </NpcDialogueBox>
    );
    const scroll = screen.getByTestId("npc-dialogue-scroll");
    expect(scroll.props.showsVerticalScrollIndicator).toBe(true);
    expect(scroll.props.nestedScrollEnabled).toBe(true);
    expect(within(scroll).getByRole("button", { name: "번역 보기" })).toBeTruthy();
    // 고정 높이로 자르지 않는다: 판·스크롤 칸 모두 height 고정이 없고 높이 한도는 바깥 칸의 maxHeight뿐이다
    expect(StyleSheet.flatten(screen.getByTestId("npc-dialogue-frame").props.style).height).toBeUndefined();
    expect(StyleSheet.flatten(scroll.props.style).height).toBeUndefined();
  });

  it("스크롤 칸 안에서도 탭하면 onPress(타자 즉시 완성·다음 페이지)를 부르고, ▼는 스크롤 칸 밖 고정 줄에 있어 본문을 가리지 않는다", async () => {
    const onPress = jest.fn();
    await render(
      <NpcDialogueBox npc="hazel" title="헤이즐" onPress={onPress} pressLabel="다음 대사" indicator>
        <Text>Hello</Text>
        <TranslationToggle translation="안녕" />
      </NpcDialogueBox>
    );
    const scroll = screen.getByTestId("npc-dialogue-scroll");
    expect(within(scroll).getByRole("button", { name: "다음 대사" })).toBeTruthy();
    expect(within(scroll).queryByTestId("npc-dialogue-next")).toBeNull();
    expect(screen.getByTestId("npc-dialogue-next")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "다음 대사" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("scrollKey(페이지)가 바뀌면 본문 스크롤을 맨 위로 되돌린다", async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined);
    try {
      const view = await render(<NpcDialogueBox npc="leo" title="레오" scrollKey="a"><Text>Hi</Text></NpcDialogueBox>);
      scrollTo.mockClear();
      await view.rerender(<NpcDialogueBox npc="leo" title="레오" scrollKey="b"><Text>Hi</Text></NpcDialogueBox>);
      expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
    } finally {
      scrollTo.mockRestore();
    }
  });

  it("scrollable={false}면 본문 스크롤 칸을 두지 않는다(답장 쓰기·내역은 자체 스크롤 칸을 쓴다)", async () => {
    await render(<NpcDialogueBox npc="leo" title="레오" scrollable={false}><Text>Hi</Text></NpcDialogueBox>);
    expect(screen.queryByTestId("npc-dialogue-scroll")).toBeNull();
    expect(screen.getByText("Hi")).toBeTruthy();
  });
});

describe("선택지 말풍선(DialogueChoiceBubble)", () => {
  it("버터 크림 타원 판에 선택지를 세로로 쌓고, 주 선택지에만 노란 하이라이트 알약을 둔다", async () => {
    const write = jest.fn();
    const stop = jest.fn();
    await render(<DialogueChoiceBubble reduceMotion choices={[
      { label: "답장 쓰기", onPress: write, primary: true },
      { label: "그만 말하기", onPress: stop }
    ]} />);
    const bubble = screen.getByTestId("dialogue-choice-bubble");
    expect(bubble).toHaveStyle({ alignSelf: "flex-end", marginBottom: -CHOICE_BUBBLE_OVERLAP });
    expect(bubble.children[0]).toHaveStyle({ backgroundColor: CHOICE_BUBBLE_COLOR, borderColor: colors.line, borderWidth: 2 });
    expect(screen.queryByTestId("dialogue-choice-pointer")).toBeNull();
    expect(screen.getByText("답장 쓰기").parent).toHaveStyle({ backgroundColor: CHOICE_HIGHLIGHT_COLOR });
    expect(StyleSheet.flatten(screen.getByText("답장 쓰기").props.style)).toMatchObject({ fontFamily: fontFamilyFor("800") });
    expect(StyleSheet.flatten(screen.getByText("그만 말하기").props.style)).not.toHaveProperty("fontWeight");
    await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
    await fireEvent.press(screen.getByRole("button", { name: "그만 말하기" }));
    expect(write).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("동작 줄이기가 아니면 톡 튀어나오는 spring으로 나타난다", async () => {
    const spring = jest.spyOn(Animated, "spring");
    await render(<DialogueChoiceBubble reduceMotion={false} choices={[{ label: "닫기", onPress: () => {}, primary: true }]} />);
    expect(spring).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 1, useNativeDriver: true }));
    spring.mockClear();
    await render(<DialogueChoiceBubble reduceMotion choices={[{ label: "닫기", onPress: () => {}, primary: true }]} />);
    expect(spring).not.toHaveBeenCalled();
  });
});

describe("대화창 본문 스크롤 칸이 납작하게 찌부러지지 않는다(안드로이드 Yoga)", () => {
  it("스크롤 칸은 퍼센트가 아닌 픽셀 maxHeight(160~260)와 flexGrow 0·flexShrink 0, 판은 최소 높이 132를 가진다", async () => {
    await render(
      <NpcDialogueBox npc="leo" title={NPC_DIALOGUE_TITLES.leo} dockStyle={{ maxHeight: "42%" }}>
        <Text>Nice hair!</Text>
      </NpcDialogueBox>
    );
    const scroll = StyleSheet.flatten(screen.getByTestId("npc-dialogue-scroll").props.style);
    expect(typeof scroll.maxHeight).toBe("number");
    expect(scroll.maxHeight).toBeGreaterThanOrEqual(160);
    expect(scroll.maxHeight).toBeLessThanOrEqual(260);
    expect(scroll).toMatchObject({ flexGrow: 0, flexShrink: 0 });
    expect(scroll.minHeight).toBeGreaterThanOrEqual(84);
    expect(StyleSheet.flatten(screen.getByTestId("npc-dialogue-frame").props.style).minHeight).toBeGreaterThanOrEqual(132);
  });

  it("maxHeight는 화면 높이에 맞춰 160~260 안에서 정한다(▼가 있으면 그 줄만큼 줄인다)", () => {
    expect(dialogueScrollMaxHeight(400, false)).toBe(160);
    expect(dialogueScrollMaxHeight(2000, false)).toBe(260);
    const mid = dialogueScrollMaxHeight(780, false);
    expect(mid).toBeGreaterThan(160);
    expect(mid).toBeLessThan(260);
    expect(dialogueScrollMaxHeight(780, true)).toBeLessThan(mid);
  });

  it("아래 여백(reserveBottom)만큼 스크롤 칸 한도를 줄이고, 판은 안쪽을 잘라 본문이 테두리 밖으로 새지 않는다", async () => {
    expect(dialogueScrollMaxHeight(844, false, 40)).toBeLessThan(dialogueScrollMaxHeight(844, false, 0));
    await render(
      <NpcDialogueBox npc="leo" title="레오" scrollKey="k" reserveBottom={40}>
        <Text>Nice hair!</Text>
      </NpcDialogueBox>
    );
    expect(StyleSheet.flatten(screen.getByTestId("npc-dialogue-frame").props.style).overflow).toBe("hidden");
    expect(StyleSheet.flatten(screen.getByTestId("npc-dialogue-scroll").props.style).maxHeight)
      .toBe(dialogueScrollMaxHeight(Dimensions.get("window").height, false, 40));
  });

  it("본문이 자라면(번역 보기·답장 말풍선) 스크롤 칸 높이를 본문 높이로 다시 맞춰 번역 보기 칩이 잘리지 않는다", async () => {
    await render(
      <NpcDialogueBox npc="bruno" title="브루노">
        <TranslationToggle translation="방이 멋지게 채워지고 있어요! 곧 공간이 더 필요하겠어요." />
      </NpcDialogueBox>
    );
    const heightOf = () => StyleSheet.flatten(screen.getByTestId("npc-dialogue-scroll").props.style).height;
    // 아직 재지 못했으면 자동 높이
    expect(heightOf()).toBeUndefined();
    await fireEvent(screen.getByTestId("npc-dialogue-scroll"), "contentSizeChange", 300, 100);
    expect(heightOf()).toBe(100);
    // 번역을 펼쳐 본문이 자라면 스크롤 칸도 따라 자란다(예전 높이에 머물러 아래 칩이 잘리던 문제)
    await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
    await fireEvent(screen.getByTestId("npc-dialogue-scroll"), "contentSizeChange", 300, 140);
    expect(heightOf()).toBe(140);
    expect(screen.getByRole("button", { name: "번역 숨기기" })).toBeOnTheScreen();
    // 접으면 다시 줄어든다
    await fireEvent(screen.getByTestId("npc-dialogue-scroll"), "contentSizeChange", 300, 100);
    expect(heightOf()).toBe(100);
  });

  it("본문이 한도보다 길면 한도에서 멈추고, 아주 짧으면 최소 높이 84를 지킨다", async () => {
    expect(dialogueScrollHeight(null, 200)).toBeUndefined();
    expect(dialogueScrollHeight(50, 200)).toBe(84);
    expect(dialogueScrollHeight(150.2, 200)).toBe(151);
    expect(dialogueScrollHeight(999, 200)).toBe(200);
  });

  it("scrollHeightRatio를 올리면 스크롤 칸 한도가 비례해 늘어난다(기본 비율의 결과는 그대로)", () => {
    expect(dialogueScrollMaxHeight(800, true, 40)).toBe(dialogueScrollMaxHeight(800, true, 40, 0.36));
    expect(dialogueScrollMaxHeight(800, true, 40, 0.44)).toBeGreaterThan(dialogueScrollMaxHeight(800, true, 40));
    expect(dialogueScrollMaxHeight(4000, false, 0, 0.44)).toBeGreaterThan(260);
  });

  it("scrollable=false면 본문을 Pressable이 아닌 View로 둬 안쪽 ScrollView 끌기를 가로채지 않는다", async () => {
    await render(
      <NpcDialogueBox npc="leo" title="레오" scrollable={false} onPress={jest.fn()} pressLabel="누르기">
        <Text>내용</Text>
      </NpcDialogueBox>
    );
    expect(screen.queryByRole("button", { name: "누르기" })).toBeNull();
    expect(screen.getByText("내용")).toBeOnTheScreen();
  });

  it.each(["leo", "celine", "arthur", "chloe", "oliver", "hazel"] as DialogueNpcId[])("%s 대화창: 짧은 대사도 대사와 번역 보기 칩이 스크롤 칸 안에 그대로 있다", async (npc) => {
    await render(
      <NpcDialogueBox npc={npc} title={NPC_DIALOGUE_TITLES[npc]} scrollKey="k">
        <Text>Nice hair!</Text>
        <TranslationToggle translation="머리 멋지다!" />
      </NpcDialogueBox>
    );
    const scroll = within(screen.getByTestId("npc-dialogue-scroll"));
    expect(scroll.getByText("Nice hair!")).toBeTruthy();
    expect(scroll.getByRole("button", { name: "번역 보기" })).toBeTruthy();
  });

  it("scrollable=false(답장 쓰기·내역)는 부르는 쪽이 칸을 나누므로 스크롤 칸을 두지 않는다", async () => {
    await render(
      <NpcDialogueBox npc="leo" title={NPC_DIALOGUE_TITLES.leo} scrollable={false}>
        <Text>Hi</Text>
      </NpcDialogueBox>
    );
    expect(screen.queryByTestId("npc-dialogue-scroll")).toBeNull();
  });
});

/** 바깥 칸 위 걸침 17 + 판 위 17·여백 + 판 아래 여백·테두리: 스크롤 칸 밖 고정 부분의 높이(▼ 줄 제외) */
const FRAME_CHROME = 17 + 17 + space.sm + space.md + lineWidth * 2;

describe("번역을 펼쳐도 판이 잘리지 않는다(상점·수다 대화창: 아래 안전 영역이 판 몫을 먹지 않는다)", () => {
  const windowHeight = () => Dimensions.get("window").height;

  it("퍼센트 높이 한도는 화면 비율에 아래 여백을 더한 픽셀로 풀고, 100% 이상이거나 한도가 없으면 손대지 않는다", () => {
    expect(resolveDockMaxHeight("42%", 800, 100)).toBe(436);
    expect(resolveDockMaxHeight(500, 800, 100)).toBe(500);
    expect(resolveDockMaxHeight("100%", 800, 100)).toBeUndefined();
    expect(resolveDockMaxHeight(undefined, 800, 100)).toBeUndefined();
    // 스크롤 칸이 쓸 수 있는 높이는 한도에서 아래 여백과 판 위·아래 고정 부분을 뺀 값이다(최소 84)
    expect(dialogueDockScrollRoom(436, false, 100)).toBe(436 - 100 - FRAME_CHROME);
    expect(dialogueDockScrollRoom(436, true, 100)).toBe(436 - 100 - FRAME_CHROME - 28);
    expect(dialogueDockScrollRoom(100, false, 100)).toBe(84);
  });

  it("reserveBottom을 안 주고 아래 여백(paddingBottom)만 준 상점식 호출도 바깥 칸 한도가 아래 여백만큼 늘어 판 몫이 줄지 않는다", async () => {
    await render(
      <NpcDialogueBox npc="bruno" title="브루노" scrollKey="k" dockStyle={{ paddingBottom: 100, maxHeight: "42%" }}>
        <Text>Your room is filling up nicely!</Text>
      </NpcDialogueBox>
    );
    const dockMax = Math.round(windowHeight() * 0.42 + 100);
    const dock = screen.getByTestId("npc-dialogue-frame").parent?.parent;
    expect(StyleSheet.flatten(dock?.props.style).maxHeight).toBe(dockMax);
    // 스크롤 칸 한도는 판 안에 다 들어간다: 한도 + 판 고정 부분 + 아래 여백 <= 바깥 칸 한도
    const scrollMax = StyleSheet.flatten(screen.getByTestId("npc-dialogue-scroll").props.style).maxHeight as number;
    expect(scrollMax + FRAME_CHROME + 100).toBeLessThanOrEqual(dockMax);
  });

  it("이웃 대화창처럼 reserveBottom을 직접 주면 퍼센트 한도를 그대로 둔다", async () => {
    await render(
      <NpcDialogueBox npc="oliver" title="올리버" scrollKey="k" reserveBottom={56} dockStyle={{ paddingBottom: 56, maxHeight: "48%" }}>
        <Text>Hi!</Text>
      </NpcDialogueBox>
    );
    const dock = screen.getByTestId("npc-dialogue-frame").parent?.parent;
    expect(StyleSheet.flatten(dock?.props.style).maxHeight).toBe("48%");
  });

  it("번역 펼침(본문이 자람)에도 번역 숨기기 칩 아래까지 스크롤 칸이 자라고, 한도를 넘으면 스크롤해서 끝까지 본다", async () => {
    await render(
      <NpcDialogueBox npc="bruno" title="브루노" scrollKey="k" dockStyle={{ paddingBottom: 100, maxHeight: "42%" }}>
        <TranslationToggle translation="방이 멋지게 채워지고 있어요! 곧 공간이 더 필요하겠어요." />
      </NpcDialogueBox>
    );
    const scrollNode = () => screen.getByTestId("npc-dialogue-scroll");
    const style = () => StyleSheet.flatten(scrollNode().props.style);
    await fireEvent(scrollNode(), "contentSizeChange", 300, 100);
    await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
    await fireEvent(scrollNode(), "contentSizeChange", 300, 140);
    expect(style().height).toBe(140);
    expect(style().height as number).toBeLessThanOrEqual(style().maxHeight as number);
    await fireEvent(scrollNode(), "contentSizeChange", 300, 5000);
    expect(style().height).toBe(style().maxHeight);
  });
});

describe("선택지 말풍선 자리가 번역 펼침·접힘에 흔들리지 않는다(바깥 칸 최소 높이, N-5)", () => {
  const dockOf = () => screen.getByTestId("npc-dialogue-frame").parent?.parent;
  const dockStyle = () => StyleSheet.flatten(dockOf()?.props.style);
  const grow = (height: number) => fireEvent(screen.getByTestId("npc-dialogue-scroll"), "contentSizeChange", 300, height);
  const box = (scrollKey: string) => (
    <NpcDialogueBox npc="kyle" title="카일" scrollKey={scrollKey} dockStyle={{ paddingBottom: 40, maxHeight: "42%" }}>
      <TranslationToggle translation="번역" />
    </NpcDialogueBox>
  );

  it("본문을 처음 잰 높이 + 번역 몇 줄 몫으로 바깥 칸 최소 높이를 고정하고, 판은 그 아래에 붙으며 이름표는 판과 함께 있다", async () => {
    await render(box("page-1"));
    // 아직 못 쟀으면 최소 높이 없음
    expect(dockStyle().minHeight).toBeUndefined();
    await grow(100);
    const min = dockStyle().minHeight as number;
    // 판 고정 부분 + 본문 100 + 아래 여백 40 + 번역 몫
    expect(min).toBe(FRAME_CHROME + 100 + 40 + CHOICE_STABLE_ROOM);
    expect(dockStyle().justifyContent).toBe("flex-end");
    // 이름표는 판과 같은 칸 안에 있어 빈 투명 칸이 위에 남아도 판 위 테두리에 붙어 있다
    expect(screen.getByTestId("npc-dialogue-name-tag").parent).toBe(screen.getByTestId("npc-dialogue-frame").parent);
    // 번역을 펼쳐 본문이 1~3줄(약 25~75) 자라도 바깥 칸 높이 기준(=선택지 말풍선 위치)은 그대로다
    await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
    for (const height of [125, 150, 175]) {
      await grow(height);
      expect(dockStyle().minHeight).toBe(min);
    }
    // 번역을 접어도 그대로
    await grow(100);
    expect(dockStyle().minHeight).toBe(min);
  });

  it("새 페이지(scrollKey)가 되면 그 페이지의 처음 본문 높이로 기준을 다시 잡는다", async () => {
    const view = await render(box("page-1"));
    await grow(100);
    const first = dockStyle().minHeight as number;
    await view.rerender(box("page-2"));
    expect(dockStyle().minHeight).toBeUndefined();
    await grow(140);
    expect(dockStyle().minHeight).toBe(first + 40);
  });

  it("번역을 펼쳐 아래 더 보기 줄이 생겨도 바깥 칸 최소 높이는 그대로다", async () => {
    await render(
      <NpcDialogueBox npc="kyle" title="카일" scrollKey="page-1" dockStyle={{ maxHeight: 320 }} showMoreBelow>
        <TranslationToggle translation="번역" />
      </NpcDialogueBox>
    );
    await grow(100);
    const min = dockStyle().minHeight;
    expect(screen.queryByTestId("npc-dialogue-footer")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
    await grow(360);
    expect(screen.getByTestId("npc-dialogue-footer")).toBeOnTheScreen();
    expect(dockStyle().minHeight).toBe(min);
  });

  it("빈 투명 칸은 터치를 가로채지 않는다(box-none)", async () => {
    await render(box("page-1"));
    await grow(100);
    expect(dockOf()?.props.pointerEvents).toBe("box-none");
    expect(screen.getByTestId("npc-dialogue-frame").parent?.props.pointerEvents).toBe("box-none");
  });

  it("스크롤 칸 없는 답장 쓰기·내역(scrollable=false)에는 최소 높이를 두지 않는다", async () => {
    await render(
      <NpcDialogueBox npc="kyle" title="카일" scrollable={false} scrollKey="k" dockStyle={{ maxHeight: 400 }}>
        <Text>write</Text>
      </NpcDialogueBox>
    );
    expect(dockStyle().minHeight).toBeUndefined();
  });
});

describe("타자기 대사(TypewriterText)", () => {
  const typed = () => {
    const children = screen.getByTestId("line").props.children as string | (string | ReactElement | null)[];
    return (Array.isArray(children) ? children[0] : children) as string;
  };

  it("쉼표·문장 끝에서 더 쉰다", () => {
    // 실기기에서 타닥타닥 한 글자씩 느껴지는 속도: 글자 40ms, 쉼표 100ms, 문장 끝 180ms
    expect(TYPE_CHAR_MS).toBe(40);
    expect(typewriterDelay(",")).toBe(100);
    expect(typewriterDelay(".")).toBe(180);
    expect(typewriterDelay("a")).toBe(TYPE_CHAR_MS);
    expect(typewriterDelay(",")).toBe(TYPE_CHAR_MS + TYPE_COMMA_PAUSE_MS);
    for (const end of [".", "?", "!"]) expect(typewriterDelay(end)).toBe(TYPE_CHAR_MS + TYPE_SENTENCE_PAUSE_MS);
  });

  it("한 글자씩 나오고(안 나온 글자는 투명하게 깔고 화면 읽기는 전체), 다 나오면 onDone을 한 번 부른다", async () => {
    jest.useFakeTimers();
    try {
      const onDone = jest.fn();
      const text = "Hi, you!";
      await render(<TypewriterText testID="line" text={text} onDone={onDone} />);
      const start = typed().length;
      expect(start).toBeLessThan(text.length);
      expect(screen.getByTestId("line").props.accessibilityLabel).toBe(text);
      expect(screen.getByText(text)).toBeTruthy();
      await act(async () => { jest.advanceTimersByTime(TYPE_CHAR_MS); });
      expect(typed().length).toBe(start + 1);
      // 쉼표 뒤에는 한 글자 간격으로는 다음 글자가 나오지 않는다
      while (!typed().endsWith(",")) await act(async () => { jest.advanceTimersByTime(TYPE_CHAR_MS); });
      const atComma = typed().length;
      await act(async () => { jest.advanceTimersByTime(TYPE_CHAR_MS); });
      expect(typed().length).toBe(atComma);
      await act(async () => { jest.advanceTimersByTime(TYPE_COMMA_PAUSE_MS); });
      expect(typed().length).toBe(atComma + 1);
      expect(onDone).not.toHaveBeenCalled();
      // 글자마다 다음 타이머를 다시 걸므로 조금씩 넘긴다
      for (let i = 0; i < 20; i += 1) await act(async () => { jest.advanceTimersByTime(250); });
      expect(typed()).toBe(text);
      expect(onDone).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("아직 안 나온 글자는 안드로이드 Fabric에서도 정말 투명하다(색 0=transparent는 '색 지정 없음'으로 처리돼 부모 글자색을 물려받는다)", async () => {
    // 실기기 원인: RN 0.83 안드로이드 Fabric은 HostPlatformColor::UndefinedColor가 0이고, processColor("transparent")도 0이다.
    // 그래서 TextAttributes::apply가 숨긴 글자의 색을 '지정 안 됨'으로 보고 부모 색(진갈색)을 물려받아 첫 프레임부터 문장이 다 보였다
    jest.useFakeTimers();
    try {
      await render(<TypewriterText testID="line" text="Hello there." style={{ color: colors.ink }} />);
      const children = screen.getByTestId("line").props.children as (string | ReactElement<{ style: unknown }> | null)[];
      const hidden = children[1] as ReactElement<{ style: unknown; children: string }>;
      expect(hidden.props.children).toBe("Hello there.");
      const color = StyleSheet.flatten(hidden.props.style as never as object) as { color?: string };
      const native = processColor(color.color) as number;
      expect(native).not.toBe(0);
      expect(native).not.toBeNull();
      // 알파(ARGB의 맨 위 바이트)는 0이라 보이지 않는다
      expect((native >>> 24) & 0xff).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it("처음엔 한 글자도 없이 시작해 40ms마다 한 글자씩 늘고, skip이면 바로 다 보이며, instant가 명시적으로 true일 때만 기다리지 않는다", async () => {
    jest.useFakeTimers();
    try {
      const onDone = jest.fn();
      const view = await render(<TypewriterText testID="line" text="Hello there." onDone={onDone} />);
      expect(typed()).toBe("");
      expect(onDone).not.toHaveBeenCalled();
      for (let n = 1; n <= 3; n += 1) {
        await act(async () => { jest.advanceTimersByTime(TYPE_CHAR_MS); });
        expect(typed()).toBe("Hello there.".slice(0, n));
      }
      expect(onDone).not.toHaveBeenCalled();
      await view.rerender(<TypewriterText testID="line" text="Hello there." skip onDone={onDone} />);
      expect(typed()).toBe("Hello there.");
      expect(onDone).toHaveBeenCalledTimes(1);
      await view.rerender(<TypewriterText testID="line" text="New line!" instant onDone={onDone} />);
      expect(typed()).toBe("New line!");
      expect(onDone).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});

/** 타자 중인 대사를 탭해 바로 다 보이게 한다 */
const skipTyping = () => fireEvent.press(screen.getByRole("button", { name: "대사 모두 보기" }));

describe("가게 NPC 대화창(ShopNpcDialogue)", () => {
  const talk = (over: Partial<ShopTalk> = {}): ShopTalk => ({
    npc: "arthur", line: { en: "Welcome! Take your time.", ko: "어서 와! 천천히 둘러봐." }, actionLabel: "계산하기", key: 1, ...over
  });
  const renderTalk = (value: ShopTalk | null, onAction = jest.fn(), onClose = jest.fn(), reduceMotion = true) =>
    render(<ShopNpcDialogue talk={value} bottomInset={20} reduceMotion={reduceMotion} onAction={onAction} onClose={onClose} />);

  it.each(["arthur", "chloe", "leo", "celine", "bruno"] as const)("%s 상점 이용 중 해당 이웃과 이야기를 나눈다", async npc => {
    const open = jest.fn();
    await render(<ShopNpcDialogue talk={talk({ npc })} bottomInset={20} reduceMotion onAction={jest.fn()} onClose={jest.fn()} onConversation={open} />);
    await skipTyping();
    expect(screen.getByText(NPC_DIALOGUE_TITLES[npc])).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "계산하기" })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "이야기 나누기" }));
    expect(open).toHaveBeenCalledWith(npc);
  });

  it("대화가 없으면 그리지 않는다", async () => {
    await renderTalk(null);
    expect(screen.queryByTestId("shop-npc-dialogue")).toBeNull();
  });

  it("대화창에는 영어 한마디와 처음엔 숨긴 번역만, 오른쪽 위 선택지 말풍선에는 주 선택지와 '지금은 안 할래'를 둔다", async () => {
    const onAction = jest.fn();
    const onClose = jest.fn();
    await renderTalk(talk(), onAction, onClose);
    expect(screen.getByText("아서")).toBeTruthy();
    expect(screen.queryByText(/가구점 주인/)).toBeNull();
    // 기기의 동작 줄이기가 켜져 있어도(renderTalk 기본) 한 글자씩 치는 중이라 선택지는 아직 없다. 탭하면 바로 다 나온다
    expect(screen.queryByTestId("dialogue-choice-bubble")).toBeNull();
    await skipTyping();
    expect(screen.getByText("Welcome! Take your time.")).toBeTruthy();
    expect(screen.queryByText("어서 와! 천천히 둘러봐.")).toBeNull();
    // 선택지는 대화창(판) 안이 아니라 판 위에 따로 뜬다
    const panel = within(screen.getByTestId("npc-dialogue-panel"));
    expect(panel.queryByRole("button", { name: "계산하기" })).toBeNull();
    const bubble = within(screen.getByTestId("dialogue-choice-bubble"));
    expect(bubble.getAllByRole("button").map((button) => button.props.accessibilityLabel)).toEqual(["계산하기", "대화 닫기"]);
    expect(screen.getByText("지금은 안 할래")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
    expect(screen.getByText("어서 와! 천천히 둘러봐.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "계산하기" }));
    expect(onAction).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole("button", { name: "대화 닫기" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    // 아래 안전 영역만큼 더 띄운다
    expect(screen.getByTestId("npc-dialogue-frame").parent?.parent).toHaveStyle({ paddingBottom: 28 });
  });

  it("주 버튼이 없으면(손님 인사) '닫기'만 두고, 새 말(key)이면 번역을 다시 숨긴다", async () => {
    const view = await renderTalk(talk({ actionLabel: null }));
    await skipTyping();
    expect(screen.queryByTestId("shop-npc-action")).toBeNull();
    expect(screen.getByText("닫기")).toBeTruthy();
    expect(screen.getByRole("button", { name: "대화 닫기" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
    expect(screen.getByText("어서 와! 천천히 둘러봐.")).toBeTruthy();
    await view.rerender(<ShopNpcDialogue talk={talk({ npc: "leo", actionLabel: "머리 바꾸기", key: 2, line: { en: "Take a seat.", ko: "앉아 봐." } })}
      bottomInset={20} reduceMotion onAction={() => {}} onClose={() => {}} />);
    await skipTyping();
    expect(screen.getByText("레오")).toBeTruthy();
    expect(screen.queryByText(/미용사/)).toBeNull();
    expect(screen.queryByText("앉아 봐.")).toBeNull();
    expect(screen.getByRole("button", { name: "머리 바꾸기" })).toBeTruthy();
  });

  it("대사가 다 나오기 전에는 선택지가 없고, 대화창을 누르면 바로 다 나오며 선택지 말풍선이 뜬다(마지막 페이지라 ▼는 없다)", async () => {
    jest.useFakeTimers();
    try {
      const view = await renderTalk(null, jest.fn(), jest.fn(), false);
      await view.rerender(<ShopNpcDialogue talk={talk()} bottomInset={20} reduceMotion={false} onAction={() => {}} onClose={() => {}} />);
      expect(screen.queryByTestId("dialogue-choice-bubble")).toBeNull();
      expect(screen.queryByTestId("npc-dialogue-next")).toBeNull();
      await fireEvent.press(screen.getByRole("button", { name: "대사 모두 보기" }));
      expect(screen.getByTestId("dialogue-choice-bubble")).toBeTruthy();
      expect(screen.queryByTestId("npc-dialogue-next")).toBeNull();
      expect(screen.getByTestId("shop-npc-action")).toBeTruthy();
      // 가만히 두어도 타자가 끝나면 선택지가 뜬다(다음 말은 처음부터 다시 친다)
      await view.rerender(<ShopNpcDialogue talk={talk({ key: 2, line: { en: "Bye!", ko: "잘 가!" } })} bottomInset={20} reduceMotion={false}
        onAction={() => {}} onClose={() => {}} />);
      expect(screen.queryByTestId("dialogue-choice-bubble")).toBeNull();
      for (let i = 0; i < 20; i += 1) await act(async () => { jest.advanceTimersByTime(250); });
      expect(screen.getByTestId("dialogue-choice-bubble")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("긴 대사 페이지 넘기기(동물의 숲)", () => {
  const LONG_EN = "Hello, neighbor! I'm Hazel, and I'm glad to meet you. This little seed glows in the dark. Where shall we plant it first?";
  const LONG_KO = "안녕, 이웃! 난 헤이즐이야, 만나서 반가워. 이 작은 씨앗은 어둠 속에서 빛나. 어디에 먼저 심을까?";
  const longTalk = (): ShopTalk => ({ npc: "arthur", line: { en: LONG_EN, ko: LONG_KO }, actionLabel: "계산하기", key: 7 });
  const dialogue = (reduceMotion: boolean) => (
    <ShopNpcDialogue talk={longTalk()} bottomInset={20} reduceMotion={reduceMotion} onAction={() => {}} onClose={() => {}} />
  );
  const pages = splitDialoguePages(LONG_EN);
  const finishTyping = async () => { for (let i = 0; i < 40; i += 1) await act(async () => { jest.advanceTimersByTime(250); }); };

  it("긴 대사는 여러 페이지다(한 페이지는 잘리지 않는 분량)", () => {
    expect(pages.length).toBeGreaterThanOrEqual(2);
    for (const page of pages) expect(page.length).toBeLessThanOrEqual(DIALOGUE_PAGE_MAX_CHARS);
  });

  it("타자 중 탭 → 이 페이지 즉시 전체 / 다 나오면 ▼(선택지는 아직 숨김) → 탭하면 다음 페이지를 새로 치고 / 마지막 페이지가 다 나오면 ▼를 숨기고 선택지를 띄운다", async () => {
    jest.useFakeTimers();
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await render(dialogue(false));
      // 첫 페이지는 한 글자씩 나오는 중: 탭하면 이 페이지만 바로 다 나온다
      expect(screen.queryByTestId("npc-dialogue-next")).toBeNull();
      await fireEvent.press(screen.getByRole("button", { name: "대사 모두 보기" }));
      expect(screen.getByText(pages[0])).toBeTruthy();
      expect(screen.queryByText(pages[1])).toBeNull();
      expect(screen.getByTestId("npc-dialogue-next")).toBeTruthy();
      expect(screen.queryByTestId("dialogue-choice-bubble")).toBeNull();
      // 다음 페이지로: 새 페이지는 처음부터 타자기로 친다
      await fireEvent.press(screen.getByRole("button", { name: "다음 대사" }));
      expect(screen.queryByText(pages[0])).toBeNull();
      expect(screen.getByRole("button", { name: "대사 모두 보기" })).toBeTruthy();
      expect(screen.queryByTestId("npc-dialogue-next")).toBeNull();
      // 가만히 두어도 이 페이지가 다 나오면 ▼가 뜬다(마지막이 아니면)
      await finishTyping();
      expect(screen.getByText(pages[1])).toBeTruthy();
      if (pages.length > 2) {
        expect(screen.getByTestId("npc-dialogue-next")).toBeTruthy();
        expect(screen.queryByTestId("dialogue-choice-bubble")).toBeNull();
        for (let i = 2; i < pages.length; i += 1) {
          await fireEvent.press(screen.getByRole("button", { name: "다음 대사" }));
          await finishTyping();
        }
      }
      // 마지막 페이지까지 다 나오면 ▼는 없고 선택지가 뜬다
      expect(screen.getByText(pages[pages.length - 1])).toBeTruthy();
      expect(screen.queryByTestId("npc-dialogue-next")).toBeNull();
      expect(screen.getByTestId("dialogue-choice-bubble")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "다음 대사" })).toBeNull();
      // 글과 번역 칩의 key가 겹쳐 생기는 React 경고가 한 번도 없었다
      expect(errors.mock.calls.filter((call) => String(call[0]).includes("same key"))).toHaveLength(0);
    } finally {
      errors.mockRestore();
      jest.useRealTimers();
    }
  });

  it("기기의 동작 줄이기가 켜져 있어도(안드로이드 애니메이션 끄기 포함) 타자기는 꺼지지 않고 한 글자씩 친다. 탭하면 바로 다 나오고 선택지는 마지막 페이지에서 뜬다", async () => {
    jest.useFakeTimers();
    try {
      const view = await render(dialogue(true));
      // 치는 중에는 '대사 모두 보기' 탭만 있고 ▼·선택지는 없다(동작 줄이기 true여도 즉시 완성되지 않는다)
      expect(screen.getByRole("button", { name: "대사 모두 보기" })).toBeTruthy();
      expect(screen.queryByTestId("npc-dialogue-next")).toBeNull();
      expect(screen.queryByTestId("dialogue-choice-bubble")).toBeNull();
      await act(async () => { jest.advanceTimersByTime(TYPE_CHAR_MS * 3); });
      expect(screen.getByRole("button", { name: "대사 모두 보기" })).toBeTruthy();
      expect(screen.queryByTestId("dialogue-choice-bubble")).toBeNull();
      await skipTyping();
      expect(screen.getByText(pages[0])).toBeTruthy();
      expect(screen.getByTestId("npc-dialogue-next")).toBeTruthy();
      for (let i = 1; i < pages.length; i += 1) {
        await fireEvent.press(screen.getByRole("button", { name: "다음 대사" }));
        await skipTyping();
        expect(screen.getByText(pages[i])).toBeTruthy();
      }
      expect(screen.queryByTestId("npc-dialogue-next")).toBeNull();
      expect(screen.getByTestId("dialogue-choice-bubble")).toBeTruthy();
      view.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it("번역은 페이지에 맞춰 나뉘어 잘리지 않고, 다음 페이지로 넘기면 다시 닫혀 버튼을 눌러야 보인다", async () => {
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await render(dialogue(true));
      await skipTyping();
      const koPages = paginateDialogue(LONG_EN, LONG_KO).map((page) => page.ko!);
      expect(koPages.join(" ")).toBe(LONG_KO);
      await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
      expect(screen.getByText(koPages[0])).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "다음 대사" }));
      await skipTyping();
      // 다음 페이지에서는 번역이 닫혀 있다
      expect(screen.getByRole("button", { name: "번역 보기" })).toBeCollapsed();
      expect(screen.queryByText(koPages[0])).toBeNull();
      expect(screen.queryByText(koPages[1])).toBeNull();
      // 다시 누르면 이 페이지의 번역이 보인다
      await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
      expect(screen.getByText(koPages[1])).toBeTruthy();
      expect(errors.mock.calls.filter((call) => String(call[0]).includes("same key"))).toHaveLength(0);
    } finally {
      errors.mockRestore();
    }
  });

  it("글과 번역 칩 key가 같아서 나는 'two children with the same key' 경고가 없다(짧은 대사도 마찬가지)", async () => {
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await render(dialogue(true));
      await render(<ShopNpcDialogue talk={{ npc: "leo", line: { en: "Hi!", ko: "안녕!" }, actionLabel: null, key: 3 }}
        bottomInset={0} reduceMotion onAction={() => {}} onClose={() => {}} />);
      expect(errors.mock.calls.filter((call) => String(call[0]).includes("same key"))).toHaveLength(0);
    } finally {
      errors.mockRestore();
    }
  });
});

describe("번역 보기 칩(TranslationToggle)", () => {
  it("밑줄 링크가 아닌 작은 알약 칩이고, 눌림 영역 48을 지키며 펼침 상태를 알린다", async () => {
    await render(<TranslationToggle translation="안녕" />);
    const chip = screen.getByRole("button", { name: "번역 보기" });
    // 보조 액션이라 높이 30·1px 선의 얇은 알약이고, 위아래 hitSlop 9로 눌림 영역 48을 지킨다
    expect(chip).toHaveStyle({ borderRadius: 999, minHeight: 30, borderWidth: 1 });
    expect(chip).toBeCollapsed();
    expect(chip.props.hitSlop).toMatchObject({ top: 9, bottom: 9 });
    expect(StyleSheet.flatten(screen.getByText("번역 보기").props.style)).not.toHaveProperty("textDecorationLine");
    await fireEvent.press(chip);
    expect(screen.getByText("안녕")).toBeTruthy();
    expect(screen.getByRole("button", { name: "번역 숨기기" })).toBeExpanded();
  });
});

describe("대화창 아래 더 보기와 카드 걸침", () => {
  it("내용이 넘칠 때만 스크롤 칸 밖에 아래 더 보기가 나타난다", async () => {
    await render(
      <NpcDialogueBox npc="oliver" title="올리버" showMoreBelow><Text>Hello!</Text></NpcDialogueBox>
    );
    const scroll = screen.getByTestId("npc-dialogue-scroll");
    await fireEvent(scroll, "contentSizeChange", 300, 100);
    expect(screen.queryByTestId("npc-dialogue-footer")).toBeNull();
    await fireEvent(scroll, "contentSizeChange", 300, 380);
    expect(within(scroll).queryByRole("button", { name: "아래 더 보기" })).toBeNull();
    await fireEvent.press(within(screen.getByTestId("npc-dialogue-footer")).getByRole("button", { name: "아래 더 보기" }));
    expect(screen.queryByTestId("npc-dialogue-footer")).toBeNull();
  });

  it(`카드가 ${CARD_PEEK_MIN}보다 적게 걸치면 그 앞에서 끊고, 넉넉히 보이거나 본문이 다 들어가면 그대로 둔다`, () => {
    expect(dialogueScrollHeight(400, 230, 44, [215])).toBe(215);
    expect(dialogueScrollHeight(400, 230, 44, [150])).toBe(230);
    expect(dialogueScrollHeight(220, 230, 44, [215])).toBe(220);
    expect(dialogueScrollHeight(400, 230, 44, [228, 190])).toBe(190);
  });
});

test("판이 누름 버튼이 아닐 때는 ▼가 '다음 대사' 버튼이다", async () => {
  const onPress = jest.fn();
  await render(<NpcDialogueBox npc="oliver" title="올리버" scrollable indicator onPress={onPress}><Text>대사</Text></NpcDialogueBox>);
  await fireEvent.press(screen.getByRole("button", { name: "다음 대사" }));
  expect(onPress).toHaveBeenCalledTimes(1);
});
