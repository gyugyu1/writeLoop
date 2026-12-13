import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, Keyboard, ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { NPC_REUNION_LINES, resetNpcRevisitCounters } from "@/lib/npc-revisit-lines";
import NpcMissionSheet, { DEFAULT_MAX_USER_TURNS, TALL_DOCK_RATIO, isNpcConversationFinished, composeQuoteMaxHeight, composeScrollMaxHeight, COMPOSE_QUOTE_CHIP_ROW, historyScrollMaxHeight, tallDockMaxHeight } from "@/components/home/npc-mission-sheet";
import { TYPE_HIDDEN_COLOR } from "@/components/dialogue/typewriter";
import { ApiError, getSavedExpressions, getTodayNpcMission, replyNpcMission, requestNpcLaroopChance, saveExpression } from "@/lib/api";
import type { NpcMissionReplyResponse, NpcMissionSession } from "@/lib/types";
import { clearToast, showToast } from "@/components/toast";
import { colors, minTouch, space } from "@/theme/loop-card";
import { cleared as baseCleared, episodeDay, firstClear, friendshipOf, keepInTouch, mission as baseMission, personalized, personalizedDoubleReward } from "../__fixtures__/npc-mission";

// 선물 건네기는 우정 Lv.2부터 선택지에 나온다. 이 파일의 기본 이웃은 Lv.2(인사하는 사이)다(Lv.1·정보 없음은 '선물 건네기 선택지' 테스트에서 따로 본다)
const lv2 = friendshipOf(2, "인사하는 사이", 4, 8);
const mission: NpcMissionSession = { ...baseMission, friendship: lv2 };
const cleared: NpcMissionSession = { ...baseCleared, friendship: baseCleared.friendship ?? lv2 };

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  ApiError: jest.requireActual("@/lib/api/http").ApiError, getTodayNpcMission: jest.fn(), replyNpcMission: jest.fn(), requestNpcLaroopChance: jest.fn(),
  getSavedExpressions: jest.fn(), saveExpression: jest.fn()
}));

const props = { npcId: "oliver" as const, onBalance: jest.fn(), onReaction: jest.fn(), onClose: jest.fn() };
const sheet = (userId: number | null = 7) => <NpcMissionSheet {...props} userId={userId} />;
const nightSheet = () => <NpcMissionSheet {...props} userId={7} visit={{ timeOfDay: "NIGHT" }} />;
const input = () => screen.getByLabelText("영어 답장");
const send = () => fireEvent.press(screen.getByRole("button", { name: "답장 보내기" }));
/** NPC 대사가 한 글자씩 나오는 중이면 눌러 바로 다 보이고, 다음 페이지가 남았으면 마지막 페이지까지 넘긴다(선택지 말풍선이 뜬다) */
async function skipTyping() {
  for (let i = 0; i < 20; i += 1) {
    const panel = screen.queryByRole("button", { name: "대사 모두 보기" }) ?? screen.queryByRole("button", { name: "다음 대사" });
    if (!panel) return;
    await fireEvent.press(panel);
  }
}
/** 오른쪽 위 선택지 말풍선의 '답장 쓰기'로 답장 쓰기를 연다(이미 열려 있으면 그대로) */
async function openComposer() {
  await skipTyping();
  if (!screen.queryByLabelText("영어 답장")) await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
  await expandComposeHints();
}
/** 답장 쓰기의 타깃·추천 표현은 기본으로 접혀 있다(2026-12-11 M2-b-A). 칩을 보는 테스트는 펼친 뒤 본다 */
async function expandComposeHints() {
  const toggle = screen.queryByTestId("npc-compose-hints");
  const head = toggle ? within(toggle).queryByRole("button", { name: "표현 힌트 펼치기" }) : null;
  if (head) await fireEvent.press(head);
}
const typeReply = async (text: string) => {
  await openComposer();
  await fireEvent.changeText(input(), text);
};
const keyboard = (shown: boolean) => act(() => {
  if (shown) DeviceEventEmitter.emit("keyboardDidShow", { duration: 0, endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 } });
  else DeviceEventEmitter.emit("keyboardDidHide");
});
beforeEach(() => {
  clearToast();
  resetNpcRevisitCounters();
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.mocked(getTodayNpcMission).mockReset().mockResolvedValue(mission);
  jest.mocked(replyNpcMission).mockReset();
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(saveExpression).mockReset();
});
afterEach(() => jest.restoreAllMocks());

test("대화창은 하단 바 위로 8을 더 띄우고 키보드가 열리면 기본 여백(8)만 남긴다", async () => {
  await jest.mocked(useSafeAreaInsets).withImplementation(() => ({ top: 24, bottom: 48, left: 0, right: 0 }), async () => {
    await render(sheet());
    await openComposer();
    const dock = () => screen.getByTestId("npc-mission-dialog");
    expect(dock()).toHaveStyle({ paddingBottom: 56 });
    try {
      await keyboard(true);
      expect(dock()).toHaveStyle({ paddingBottom: 8 });
    } finally {
      await keyboard(false);
    }
    expect(dock()).toHaveStyle({ paddingBottom: 56 });
  });
});

test("토스트는 상단 안전 여백을 한 번만 적용하고 선택지 말풍선 위에 뜬다", async () => {
  const top = 36;
  await jest.mocked(useSafeAreaInsets).withImplementation(() => ({ top, bottom: 0, left: 0, right: 0 }), async () => {
    await render(sheet());
    await skipTyping();
    await act(() => { showToast("대화창 위 알림"); });
    const layer = screen.getByTestId("toast").parent!;
    const layerStyle = StyleSheet.flatten(layer.props.style);
    const choicesStyle = StyleSheet.flatten(screen.getByTestId("dialogue-choice-bubble").props.style);
    expect(layerStyle.top).toBe(top + space.md);
    for (let parent = layer.parent; parent; parent = parent.parent) {
      expect(StyleSheet.flatten(parent.props.style)?.paddingTop).not.toBe(top);
    }
    expect(layerStyle.zIndex).toBeGreaterThan(choicesStyle.zIndex);
    expect(layerStyle.elevation).toBeGreaterThan(choicesStyle.elevation);
    await act(() => { clearToast(); });
  });
});

test("답장 쓰기에서는 키보드가 열려도 닫혀도 미션 제목·설명 없이 NPC 말만 보인다", async () => {
  await render(sheet());
  await openComposer();
  expect(screen.queryByText(mission.missionGuideKo)).toBeNull();
  expect(screen.queryByText(mission.missionTitleKo)).toBeNull();
  try {
    await keyboard(true);
    expect(screen.queryByText(mission.missionGuideKo)).toBeNull();
    expect(screen.queryByText(mission.missionTitleKo)).toBeNull();
    expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
  } finally {
    await keyboard(false);
  }
  expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
});

test("키보드를 열고 닫아도 입력 칸과 가로 표현 레일은 한 자리에서 유지된다", async () => {
  const phrase = mission.suggestedPhrases[0];
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, suggestedPhraseHints: [{ phraseEn: phrase, meaningKo: "친구에게 주는 거예요" }] });
  await render(sheet());
  await openComposer();
  const rail = screen.getByTestId("npc-phrase-strip");
  const reply = input();
  expect(rail.props.horizontal).toBe(true);
  const quote = within(screen.getByTestId("npc-mission-compose"));
  expect(quote.getByText(mission.openingEn)).toBeOnTheScreen();
  expect(quote.queryByText(phrase)).toBeNull();
  expect(quote.queryByLabelText("영어 답장")).toBeNull();
  expect(screen.queryByRole("button", { name: "표현 힌트 펼치기" })).toBeNull();
  expect(screen.queryByText("꾹 누르면 한국어가 보여요")).toBeNull();
  await fireEvent.press(within(rail).getByRole("button", { name: phrase }));
  try {
    await keyboard(true);
    expect(screen.getByTestId("npc-phrase-strip")).toBe(rail);
    expect(input()).toBe(reply);
    expect(screen.getByText("친구에게 주는 거예요")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "보내기" })).toBeOnTheScreen();
    expect(screen.queryByText(/ \/ 400자$/)).toBeNull();
  } finally {
    await keyboard(false);
  }
  expect(screen.getByTestId("npc-phrase-strip")).toBe(rail);
  expect(input()).toBe(reply);
  expect(screen.getByText("친구에게 주는 거예요")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "답장 보내기" })).toBeOnTheScreen();
  expect(screen.getByText("0 / 400자")).toBeOnTheScreen();
});

test("뜻을 탭해도 영문 초안이 유지되고 입력 칸에 포커스하거나 다시 쓰기 시작하면 뜻이 닫힌다", async () => {
  const phrase = mission.suggestedPhrases[0];
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, suggestedPhraseHints: [{ phraseEn: phrase, meaningKo: "친구에게 주는 거예요" }] });
  await render(sheet());
  await typeReply("Hello!  ");
  const chip = () => screen.getByRole("button", { name: phrase });
  await fireEvent.press(chip());
  expect(screen.getByText("친구에게 주는 거예요")).toBeOnTheScreen();
  expect(input()).toHaveDisplayValue("Hello!  ");
  await fireEvent(input(), "focus");
  expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();

  await keyboard(true);
  try {
    await fireEvent.press(chip());
    expect(screen.getByText("친구에게 주는 거예요")).toBeOnTheScreen();
    expect(input()).toHaveDisplayValue("Hello!  ");
    await fireEvent.changeText(input(), "Hello!  See you.");
    expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
    expect(input()).toHaveDisplayValue("Hello!  See you.");
  } finally {
    await keyboard(false);
  }
});

test("라룹이 패널을 열거나 닫고, 한국어 입력 칸에 포커스하거나 질문 번역을 펼치면 표현 뜻이 닫힌다", async () => {
  const phrase = mission.suggestedPhrases[0];
  jest.mocked(getTodayNpcMission).mockResolvedValue({
    ...mission, suggestedPhraseHints: [{ phraseEn: phrase, meaningKo: "친구에게 주는 거예요" }]
  });
  await render(sheet());
  await openComposer();
  const showMeaning = async () => {
    await pressChoice(phrase);
    expect(screen.getByTestId("npc-hint-meaning")).toBeOnTheScreen();
  };

  await showMeaning();
  await pressChoice("라룹이 찬스");
  expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
  await showMeaning();
  await fireEvent(screen.getByLabelText("라룹이에게 말할 한국어"), "focus");
  expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
  await showMeaning();
  await pressChoice("라룹이 찬스");
  expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
  await showMeaning();
  await pressChoice("번역 보기");
  expect(screen.getByText(mission.openingKo)).toBeOnTheScreen();
  expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
});

test.each([{ sessionId: mission.sessionId + 1 }, { userTurnCount: 1 }])(
  "답장 쓰기에서 세션이나 턴이 바뀌면 같은 표현의 뜻도 닫힌다 (%j)", async (change) => {
    const phrase = mission.suggestedPhrases[0];
    const withMeaning = { ...mission, suggestedPhraseHints: [{ phraseEn: phrase, meaningKo: "친구에게 주는 거예요" }] };
    jest.mocked(getTodayNpcMission).mockResolvedValueOnce(withMeaning).mockResolvedValueOnce({ ...withMeaning, ...change });
    jest.mocked(requestNpcLaroopChance).mockResolvedValueOnce({ ...hint, turnIndex: 1 });
    await render(sheet());
    await openComposer();
    await pressChoice("라룹이 찬스");
    await pressChoice(phrase);
    expect(screen.getByTestId("npc-hint-meaning")).toBeOnTheScreen();

    // 서버가 다른 턴의 힌트를 돌려주면 답장 쓰기를 닫지 않고 세션을 다시 불러온다
    await pressChoice("귀띔 받기");
    expect(getTodayNpcMission).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: phrase })).toBeCollapsed();
    expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
  }
);

test("참고할 표현이 없으면 빈 레일을 그리지 않는다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, targetExpressions: [], suggestedPhrases: [] });
  await render(sheet());
  await openComposer();
  expect(screen.queryByTestId("npc-phrase-strip")).toBeNull();
  expect(input()).toBeOnTheScreen();
});

test("답장 쓰기의 '돌아가기'는 초안을 지키고 대화(최신 대사와 선택지)로 돌아간다", async () => {
  await render(sheet());
  await typeReply("Keep this");
  await fireEvent.press(screen.getByRole("button", { name: "돌아가기" }));
  expect(screen.queryByLabelText("영어 답장")).toBeNull();
  expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
  await openComposer();
  expect(input()).toHaveDisplayValue("Keep this");
});

test("답장 쓰기 머리는 가벼운 돌아가기(왼쪽)·버튼이 아닌 제목(가운데)뿐이고, 라룹이 찬스는 입력 칸 위 툴바의 얇은 칩이다", async () => {
  await render(sheet());
  await openComposer();
  const back = screen.getByRole("button", { name: "돌아가기" });
  const toolbar = within(screen.getByTestId("npc-compose-toolbar"));
  const helper = toolbar.getByRole("button", { name: "라룹이 찬스" });
  // 돌아가기는 테두리 없는 글 버튼, 라룹이 찬스는 옅은 주황 바탕의 얇은 알약(진갈색 2px 테두리 알약 아님)
  expect(StyleSheet.flatten(back.props.style).borderWidth).toBeUndefined();
  const helperStyle = StyleSheet.flatten(helper.props.style);
  expect(helperStyle.borderWidth).toBeUndefined();
  expect(helperStyle).toMatchObject({ minHeight: 30, backgroundColor: colors.highlight });
  // 칩은 30만 차지해도 위아래 hitSlop을 더해 눌림 영역 48을 지킨다
  expect(30 + helper.props.hitSlop.top + helper.props.hitSlop.bottom).toBe(minTouch);
  expect(helper.props.accessibilityState).toMatchObject({ expanded: false });
  // 표현 힌트 칩도 같은 툴바 줄에 같은 높이·1px 테두리로 있다
  const hintChip = within(screen.getByTestId("npc-compose-hints")).getByRole("button", { name: "표현 힌트 접기" });
  expect(StyleSheet.flatten(hintChip.props.style)).toMatchObject({ minHeight: 30, borderWidth: 1 });
  expect(toolbar.getByRole("button", { name: "표현 힌트 접기" })).toBe(hintChip);
  // 제목은 버튼이 아니라 머리글이다
  expect(screen.getByRole("header", { name: "답장 쓰기" })).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "답장 쓰기" })).toBeNull();
  // 도우미를 열면 열림 상태가 되고, 다시 누르면 닫힌다. 돌아가기는 도우미가 열려 있어도 동작한다
  await fireEvent.press(helper);
  expect(screen.getByRole("button", { name: "라룹이 찬스" }).props.accessibilityState).toMatchObject({ expanded: true });
  await fireEvent.press(screen.getByRole("button", { name: "돌아가기" }));
  expect(screen.queryByLabelText("영어 답장")).toBeNull();
});

test("답장 쓰기 대사 칸에는 이름을 다시 쓰지 않고 대사부터 보이며, 번역 보기 칩은 대사 스크롤 밖 얇은 칩이다", async () => {
  await render(sheet());
  await openComposer();
  const compose = within(screen.getByTestId("npc-mission-compose"));
  expect(compose.getByText(mission.openingEn)).toBeOnTheScreen();
  // 이름은 대화창 이름표에 있으므로 대사 칸 안에는 없다
  expect(compose.queryByText(mission.npcName)).toBeNull();
  const chip = compose.getByRole("button", { name: "번역 보기" });
  expect(within(screen.getByTestId("npc-mission-compose-quote")).queryByRole("button", { name: "번역 보기" })).toBeNull();
  expect(StyleSheet.flatten(chip.props.style)).toMatchObject({ minHeight: 30, borderWidth: 1 });
  expect(30 + chip.props.hitSlop.top + chip.props.hitSlop.bottom).toBe(minTouch);
});

test("글자 수는 따로 아래 줄이 아니라 툴바 줄 오른쪽 끝에 있고, 펼친 표현 힌트 레일은 툴바 밖(입력 칸 위)에 전체 너비로 놓인다", async () => {
  await render(sheet());
  await openComposer();
  const toolbar = within(screen.getByTestId("npc-compose-toolbar"));
  expect(toolbar.getByText("0 / 400자")).toBeOnTheScreen();
  expect(toolbar.queryByTestId("npc-phrase-strip")).toBeNull();
  expect(within(screen.getByTestId("npc-compose-hint-rail")).getByTestId("npc-phrase-strip")).toBeOnTheScreen();
  await fireEvent.press(toolbar.getByRole("button", { name: "표현 힌트 접기" }));
  expect(screen.queryByTestId("npc-compose-hint-rail")).toBeNull();
  expect(toolbar.getByRole("button", { name: "표현 힌트 펼치기" }).props.accessibilityState).toMatchObject({ expanded: false });
});

test("보내기 버튼은 비어 있으면 테두리 없이 가라앉은 바탕으로 가볍게 막히고, 쓰면 주황 바탕과 진갈색 선으로 뚜렷해진다", async () => {
  await render(sheet());
  await openComposer();
  const sendButton = () => screen.getByRole("button", { name: "답장 보내기" });
  expect(sendButton()).toBeDisabled();
  expect(StyleSheet.flatten(sendButton().props.style)).toMatchObject({ backgroundColor: colors.sunken, borderColor: "transparent" });
  await fireEvent.changeText(input(), "Hello!");
  expect(sendButton()).toBeEnabled();
  expect(StyleSheet.flatten(sendButton().props.style)).toMatchObject({ backgroundColor: colors.accent, borderColor: colors.line });
});

test("답장 쓰기 질문 칸은 스크롤 자리가 남아 있어도 칸 크기가 바뀌면 맨 위(첫 줄)로 되돌린다", async () => {
  const question = Array.from({ length: 6 }, (_, index) => `Sentence number ${index + 1} is part of a very long question.`).join(" ");
  jest.mocked(getTodayNpcMission).mockResolvedValue({
    ...mission, turns: mission.turns.map((turn) => ({ ...turn, messageEn: question }))
  });
  await render(sheet());
  await openComposer();
  const quote = screen.getByTestId("npc-mission-compose-quote");
  // 시험용 ScrollView는 scrollTo를 가짜 함수로 둔다
  const scrollTo = ScrollView.prototype.scrollTo as unknown as jest.Mock;
  scrollTo.mockClear();
  // 질문 칸 크기가 바뀌면(키보드 열림·닫힘 등) 이전 스크롤 자리를 버리고 첫 줄이 보이는 맨 위로 되돌린다
  await act(() => { quote.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 100 } } }); });
  expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
  scrollTo.mockClear();
  await act(() => { quote.props.onContentSizeChange(300, 400); });
  expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
  expect(within(quote).getByText(question)).toBeOnTheScreen();
});

test("손님은 대화 API를 부르지 않고 선택지 말풍선의 로그인하기로 로그인에 간다", async () => {
  await render(sheet(null));
  expect(screen.getByText("로그인하고 이웃과 대화해요")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "닫기" })).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "로그인하기" }));
  expect(router.push).toHaveBeenCalledWith("/login?redirectTo=%2F");
  expect(getTodayNpcMission).not.toHaveBeenCalled();
  expect(replyNpcMission).not.toHaveBeenCalled();
});

test("추천 표현으로 첫 미션을 마치면 잔액과 리액션을 전달하고 다음 답장은 대화만 이어간다", async () => {
  jest.mocked(getSavedExpressions).mockResolvedValue([{ ...savedItem, id: 72, expression: mission.suggestedPhrases[0] }]);
  jest.mocked(replyNpcMission).mockResolvedValueOnce(firstClear).mockResolvedValueOnce({ session: cleared, loopReward: null });
  await render(sheet());
  expect(getTodayNpcMission).toHaveBeenCalledWith("oliver", undefined);
  expect(screen.getByText("올리버")).toBeOnTheScreen();
  expect(screen.queryByText(mission.missionTitleKo)).toBeNull();
  expect(screen.queryByText(mission.openingKo)).toBeNull();
  await openComposer();
  // 표현 힌트는 눌러도 들어가지 않으니 보고 직접 쓴다
  await fireEvent.press(screen.getByText(mission.suggestedPhrases[0]));
  expect(input()).toHaveDisplayValue("");
  await fireEvent.changeText(input(), mission.suggestedPhrases[0]);
  await send();
  expect(replyNpcMission).toHaveBeenCalledWith("oliver", mission.suggestedPhrases[0], { sessionId: mission.sessionId, reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [72], revealedHintIds: [] }, requestId: expect.any(String) });
  // 보내면 대화로 돌아가 새 답장·은은한 답례 한 줄을 보인다(룹 알약·코인·점수 문구 없음)
  expect(screen.queryByLabelText("영어 답장")).toBeNull();
  expect(screen.getByText("이웃이 작은 룹을 건넸어요.")).toBeOnTheScreen();
  expect(screen.queryByLabelText(/룹 있어요/)).toBeNull();
  expect(screen.queryByText(/\+\d+룹|적립|우정/)).toBeNull();
  expect(screen.queryByTestId("loop-coin-flight", { includeHiddenElements: true })).toBeNull();
  // LLM 여운(clearReasonKo)은 이웃의 대사·번역에 이미 담겨 있어 대화창에도 토스트에도 싣지 않는다
  expect(screen.queryByText(cleared.clearReasonKo!)).toBeNull();
  // 답장 팁은 접힌 '표현 메모' 안에 있다
  expect(screen.queryByText(/for 뒤에 받는 사람/)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "표현 메모 펼치기" }));
  expect(screen.getByText(/for 뒤에 받는 사람/)).toBeOnTheScreen();
  expect(props.onBalance).toHaveBeenCalledWith(85);
  expect(props.onReaction).toHaveBeenLastCalledWith("Surprised");
  await typeReply("Thanks!");
  await send();
  expect(props.onBalance).toHaveBeenCalledTimes(1);
  expect(props.onReaction).toHaveBeenLastCalledWith("Talk");
  expect(screen.queryByText("이웃이 작은 룹을 건넸어요.")).toBeNull();
});

test("가구 버프(싱그러운 돌봄 버프)로 보너스 룹을 받으면 답례 토스트 아래 줄로 함께 알린다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue(personalized);
  jest.mocked(replyNpcMission).mockResolvedValue({ ...personalizedDoubleReward, loopReward: { ...personalizedDoubleReward.loopReward!, furnitureBuffBonus: 8 } });
  await render(sheet());
  await typeReply("I want to keep in touch with my friend.");
  await send();
  expect(within(screen.getByTestId("toast")).getByText(["이웃이 작은 룹을 건넸어요.", "(+8룹 싱그러운 돌봄 버프!)"].join(String.fromCharCode(10)))).toBeOnTheScreen();
});

test("409는 오늘 대화를 다시 받고 서버의 안내를 보이며 초안을 보존한다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValueOnce(mission).mockResolvedValueOnce(cleared);
  const message = "대화가 바뀌었어요. 대화를 다시 열어 주세요.";
  jest.mocked(replyNpcMission).mockRejectedValue(new ApiError(message, 409, undefined, { message }));
  await render(sheet());
  await typeReply("My draft");
  await send();
  expect(getTodayNpcMission).toHaveBeenCalledTimes(2);
  expect(screen.getByText(message)).toBeOnTheScreen();
  expect(screen.queryByText(/이미 처리 중/)).toBeNull();
  expect(screen.getByText(cleared.turns[2].messageEn)).toBeOnTheScreen();
  await openComposer();
  expect(input()).toHaveDisplayValue("My draft");
  expect(props.onBalance).not.toHaveBeenCalled();
});

test("답장이 오면 임시 말풍선을 서버 대화로 바꾸고 룹 알약·코인 없이 잔액만 조용히 전달한다", async () => {
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  let finish!: (value: NpcMissionReplyResponse) => void;
  jest.mocked(replyNpcMission).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  await render(sheet());
  const message = cleared.turns[1].messageEn;
  await typeReply(message);
  await send();
  expect(screen.getByText(message)).toBeOnTheScreen();
  expect(screen.getByText("…")).toBeOnTheScreen();
  await act(async () => finish({ session: cleared, loopReward: {
    activity: "npcMission", earned: 7, balance: 112, dailyLimitReached: false
  } }));
  expect(screen.getAllByText("나")).toHaveLength(1);
  expect(screen.getByText(cleared.turns[2].messageEn)).toBeOnTheScreen();
  expect(screen.queryByText("…")).toBeNull();
  expect(screen.queryByLabelText(/룹 있어요/)).toBeNull();
  expect(screen.queryByText(/\+7룹|적립/)).toBeNull();
  expect(screen.getByText("이웃이 작은 룹을 건넸어요.")).toBeOnTheScreen();
  expect(props.onBalance).toHaveBeenCalledWith(112);
});

test("기본과 보너스를 함께 받아도 숫자·보너스 문구 없이 답례 한 줄이고 잔액은 한 번만 전달한다", async () => {
  let finish!: (value: NpcMissionReplyResponse) => void;
  jest.mocked(getTodayNpcMission).mockResolvedValue(personalized);
  jest.mocked(replyNpcMission).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  await render(sheet());
  await typeReply("I want to keep in touch with my friend.");
  await send();
  expect(screen.getByText("…")).toBeOnTheScreen();
  await act(async () => finish(personalizedDoubleReward));
  expect(screen.queryByText("…")).toBeNull();
  expect(screen.queryByLabelText(/룹 있어요/)).toBeNull();
  expect(screen.queryByText(/\d\s*룹|보너스|실전 활용/)).toBeNull();
  expect(screen.getByText("이웃이 작은 룹을 건넸어요.")).toBeOnTheScreen();
  expect(props.onBalance).toHaveBeenCalledTimes(1);
  expect(props.onBalance).toHaveBeenCalledWith(105);
});

/** 오늘 3턴을 다 나누고 NPC가 작별 인사로 마무리한 대화(서버 필드는 patch로 덧붙인다) */
const FAREWELL_EN = "It was so nice talking with you. See you tomorrow!";
function talkedTurns(userTurns: number, farewell = true) {
  const turns: NpcMissionSession["turns"] = [mission.turns[0]];
  for (let i = 0; i < userTurns; i += 1) {
    turns.push({ turnNo: turns.length + 1, speaker: "USER", messageEn: `Reply ${i + 1}`, translationKo: null, tipKo: null,
      suggestedExpression: null, practicedExpression: null });
    const last = i === userTurns - 1;
    turns.push({ turnNo: turns.length + 1, speaker: "NPC", messageEn: last && farewell ? FAREWELL_EN : `Tell me more ${i + 1}?`,
      translationKo: last && farewell ? "이야기 즐거웠어. 내일 또 보자!" : "더 말해 줘?", tipKo: null,
      suggestedExpression: null, practicedExpression: null });
  }
  return turns;
}
const choiceNames = () => within(screen.getByTestId("dialogue-choice-bubble")).getAllByRole("button")
  .map((button) => button.props.accessibilityLabel);

test("하루 3턴 기본값: 서버 필드가 없어도 USER 3턴이면 마치고, 2턴이면 답장을 더 쓸 수 있다", () => {
  expect(DEFAULT_MAX_USER_TURNS).toBe(3);
  expect(isNpcConversationFinished(null)).toBe(false);
  expect(isNpcConversationFinished({ ...mission, turns: talkedTurns(2, false) })).toBe(false);
  expect(isNpcConversationFinished({ ...mission, turns: talkedTurns(3) })).toBe(true);
  // 서버가 준 값이 먼저다
  expect(isNpcConversationFinished({ ...mission, turns: talkedTurns(3), maxUserTurns: 5 })).toBe(false);
  expect(isNpcConversationFinished({ ...mission, turns: talkedTurns(1, false), userTurnCount: 3, maxUserTurns: 3 })).toBe(true);
});

test.each([
  ["USER 3턴(옛 응답)", {}],
  ["서버 필드 userTurnCount·maxUserTurns", { userTurnCount: 3, maxUserTurns: 3 }]
])("그날 3턴을 마치고 선물까지 건넨 뒤 다시 말을 걸면(%s) 한도 문구 없이 짧은 재회 한마디와 대화 내역 · 잘 가!만 보인다", async (_name, patch) => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...cleared, turns: talkedTurns(3), giftGivenToday: true, ...patch });
  await render(nightSheet());
  await skipTyping();
  expect(screen.getByText(NPC_REUNION_LINES.oliver.night[0].en)).toBeOnTheScreen();
  expect(screen.queryByText(FAREWELL_EN)).toBeNull();
  expect(screen.queryByText(/한도|오늘 대화를 마쳤어요/)).toBeNull();
  expect(choiceNames()).toEqual(["대화 내역", "잘 가!"]);
  expect(screen.queryByRole("button", { name: "답장 쓰기" })).toBeNull();
  expect(screen.queryByLabelText("영어 답장")).toBeNull();
  // 대화 내역은 볼 수 있고, 내역에서도 답장 쓰기는 없다
  await fireEvent.press(screen.getByRole("button", { name: "대화 내역" }));
  expect(screen.getByTestId("npc-mission-history")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "답장 쓰기" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "돌아가기" }));
  await fireEvent.press(screen.getByRole("button", { name: "잘 가!" }));
  expect(props.onClose).toHaveBeenCalledTimes(1);
});

test("3턴을 마치고 재방문하면 재회 한마디를 말하고 답장·수다 없이 오늘 건네지 않은 선물과 대화 내역 · 잘 가!만 둔다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...cleared, turns: talkedTurns(3), friendship: lv2, giftGivenToday: false });
  await render(nightSheet());
  await skipTyping();
  expect(screen.getByText(NPC_REUNION_LINES.oliver.night[0].en)).toBeOnTheScreen();
  expect(screen.queryByText(FAREWELL_EN)).toBeNull();
  expect(screen.queryByText(/한도|오늘 대화를 마쳤어요/)).toBeNull();
  expect(choiceNames()).toEqual(["선물 건네기", "대화 내역", "잘 가!"]);
  for (const name of ["답장 쓰기", "가볍게 수다 떨기"]) expect(screen.queryByRole("button", { name })).toBeNull();
  expect(screen.queryByLabelText("영어 답장")).toBeNull();
});

test("3번째 답장을 보내면 NPC 작별 인사가 타자기로 나온 뒤 선택지가 (선물 건네기 ·) 대화 내역 · 잘 가!로 바뀐다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, turns: talkedTurns(2, false) });
  jest.mocked(replyNpcMission).mockResolvedValue({ session: { ...cleared, turns: talkedTurns(3) }, loopReward: null, bonusReward: null });
  await render(sheet());
  await typeReply("Bye for now!");
  await send();
  // 작별 대사가 한 글자씩 나오는 동안에는 선택지가 없다
  expect(screen.queryByTestId("dialogue-choice-bubble")).toBeNull();
  await skipTyping();
  expect(screen.getByText(FAREWELL_EN)).toBeOnTheScreen();
  // 작별한 뒤에는 답장 쓰기 없이 오늘 건네지 않은 선물과 대화 내역 · 잘 가!만 보인다(2026-12-11 M3-a-B)
  expect(choiceNames()).toEqual(["선물 건네기", "대화 내역", "잘 가!"]);
  expect(screen.queryByText(/한도|오늘 대화를 마쳤어요/)).toBeNull();
});

test("서버가 maxUserTurns를 더 크게 주면 3턴 뒤에도 답장 쓰기가 남는다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, turns: talkedTurns(3, false), userTurnCount: 3, maxUserTurns: 5 });
  await render(sheet());
  await skipTyping();
  expect(choiceNames()).toEqual(["답장 쓰기", "선물 건네기", "대화 내역", "그만 말하기"]);
});

test("429가 와도 오류 문구 없이 대화 마무리(대화 내역 · 잘 가!)로 부드럽게 넘어간다", async () => {
  jest.mocked(replyNpcMission).mockRejectedValue(new ApiError("오늘 이 이웃과 나눌 수 있는 대화를 모두 마쳤어요.", 429));
  await render(sheet());
  await typeReply("Hello");
  await send();
  await skipTyping();
  expect(screen.queryByLabelText("영어 답장")).toBeNull();
  expect(screen.queryByText(/한도|마쳤어요|받지 못했어요/)).toBeNull();
  expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
  expect(choiceNames()).toEqual(["선물 건네기", "대화 내역", "잘 가!"]);
});

test("409 재조회까지 실패하면 답장을 다시 보내기 전에 최신 대화를 복구한다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValueOnce(mission).mockRejectedValueOnce(new Error("조회 연결 끊김"));
  jest.mocked(replyNpcMission).mockRejectedValue(new ApiError("처리 중", 409));
  await render(sheet());
  await typeReply("Hello!");
  await send();
  expect(screen.getByText("대화를 불러오지 못했어요.")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "답장 보내기" })).toBeNull();
  expect(screen.queryByRole("button", { name: "답장 쓰기" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "다시 불러오기" }));
  await openComposer();
  expect(input()).toHaveDisplayValue("Hello!");
  expect(replyNpcMission).toHaveBeenCalledTimes(1);
});

test("네트워크 오류는 턴을 추가하지 않고 답장 쓰기로 돌아와 같은 초안으로 다시 보낸다", async () => {
  jest.mocked(replyNpcMission).mockRejectedValueOnce(new Error("네트워크 오류")).mockResolvedValueOnce(firstClear);
  await render(sheet());
  await typeReply("a".repeat(401));
  expect(screen.getByText("400 / 400자")).toBeOnTheScreen();
  await typeReply("Hello!");
  await send();
  expect(screen.getByText("답장을 받지 못했어요. 다시 보내 주세요.")).toBeOnTheScreen();
  expect(screen.queryByText("나")).toBeNull();
  expect(input()).toHaveDisplayValue("Hello!");
  await fireEvent.press(screen.getByRole("button", { name: "다시 보내기" }));
  expect(replyNpcMission).toHaveBeenNthCalledWith(2, "oliver", "Hello!", { sessionId: mission.sessionId, reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [], revealedHintIds: [] }, requestId: expect.any(String) });
  await openComposer();
  expect(input()).toHaveDisplayValue("");
});

test("전송 중 중복을 막고 계정이 바뀐 뒤의 응답은 폐기한다", async () => {
  let finish!: (value: NpcMissionReplyResponse) => void;
  jest.mocked(replyNpcMission).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  await render(sheet());
  await typeReply("Only for this account");
  await send();
  expect(screen.getByText("Only for this account")).toBeOnTheScreen();
  expect(screen.getByText("…")).toBeOnTheScreen();
  expect(screen.getByLabelText("올리버 답장 기다리는 중")).toBeOnTheScreen();
  // 답을 기다리는 동안에는 다시 쓸 길(입력 칸·답장 쓰기 선택지)이 없다
  expect(screen.queryByLabelText("영어 답장")).toBeNull();
  expect(screen.queryByRole("button", { name: "답장 쓰기" })).toBeNull();
  expect(replyNpcMission).toHaveBeenCalledTimes(1);
  await screen.rerender(sheet(8));
  await act(async () => finish(firstClear));
  expect(screen.queryByText("Only for this account")).toBeNull();
  expect(screen.queryByText("…")).toBeNull();
  expect(screen.queryByText("+20룹 적립!")).toBeNull();
  await openComposer();
  expect(input()).toHaveDisplayValue("");
  expect(props.onBalance).not.toHaveBeenCalled();
  expect(props.onReaction).not.toHaveBeenCalled();
  await screen.rerender(sheet(null));
  expect(screen.queryByText(mission.openingEn)).toBeNull();
  expect(getTodayNpcMission).toHaveBeenCalledTimes(2);
});

test("답장을 기다리다 시트를 닫아도 같은 계정 잔액은 갱신하고 리액션은 재생하지 않는다", async () => {
  let finish!: (value: NpcMissionReplyResponse) => void;
  jest.mocked(replyNpcMission).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  await render(sheet());
  await typeReply("Hello!");
  await send();
  await screen.rerender(<NpcMissionSheet {...props} userId={7} npcId={null} />);
  await act(async () => finish(firstClear));
  expect(props.onBalance).toHaveBeenCalledWith(85);
  expect(props.onReaction).not.toHaveBeenCalled();
});

const savedItem = { id: 5, expression: "Keep  in Touch", saveCount: 1, sourceType: "NPC_MISSION" as const, lastSavedAt: "", createdAt: "" };

test("맞춤 미션도 맞춤 표시·타깃 표현 제목·보너스 문구 없이 표현 힌트 하나로 모으고 겹치는 표현은 한 번만 둔다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue(personalized);
  await render(sheet());
  await openComposer();
  expect(screen.queryByText(/맞춤 미션|오늘의 타깃 표현|보너스|✨/)).toBeNull();
  expect(screen.queryByText(/맞춤 미션|오늘의 타깃 표현|보너스|✨/)).toBeNull();
  await fireEvent.press(screen.getByText("look forward to"));
  expect(input()).toHaveDisplayValue("");
  expect(screen.getAllByText("keep in touch")).toHaveLength(1);
  expect(screen.getByText("It is for my friend.")).toBeOnTheScreen();
});

test("타깃 표현을 써서 답례를 받아도 실전 활용 성공 배지·체크 없이 다음 힌트에도 점수 표시가 없다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue(personalized);
  jest.mocked(replyNpcMission).mockResolvedValueOnce(personalizedDoubleReward)
    .mockResolvedValueOnce({ session: personalizedDoubleReward.session, loopReward: null, bonusReward: null });
  await render(sheet());
  await typeReply("I want to keep in touch with my friend.");
  await send();
  expect(screen.getByText("이웃이 작은 룹을 건넸어요.")).toBeOnTheScreen();
  expect(screen.queryByText(/실전 활용|\d\s*룹|보너스/)).toBeNull();
  expect(props.onBalance).toHaveBeenCalledTimes(1);
  expect(props.onBalance).toHaveBeenCalledWith(105);
  expect(props.onReaction).toHaveBeenLastCalledWith("Surprised");
  await openComposer();
  const rail = within(screen.getByTestId("npc-phrase-strip"));
  expect(rail.queryByText("keep in touch")).toBeNull();
  expect(rail.getByText("look forward to")).toBeOnTheScreen();
  expect(screen.queryByText(/✓|실전 활용 성공/)).toBeNull();
  await typeReply("Thanks!");
  await send();
  expect(screen.queryByText("이웃이 작은 룹을 건넸어요.")).toBeNull();
  expect(props.onBalance).toHaveBeenCalledTimes(1);
  expect(props.onReaction).toHaveBeenLastCalledWith("Talk");
});

test("이미 미션을 끝낸 뒤 보너스만 받아도 같은 답례 한 줄이고 보너스 잔액은 조용히 전달한다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...cleared, personalized: true, targetExpressions: ["keep in touch"] });
  jest.mocked(replyNpcMission).mockResolvedValue({
    session: { ...personalizedDoubleReward.session, rewardPoints: 20 }, loopReward: null,
    bonusReward: { activity: "npcPractice", earned: 10, balance: 130, dailyLimitReached: false }
  });
  await render(sheet());
  await typeReply("Let's keep in touch.");
  await send();
  expect(screen.getByText("이웃이 작은 룹을 건넸어요.")).toBeOnTheScreen();
  expect(screen.queryByText(/보너스|\d\s*룹|실전 활용/)).toBeNull();
  expect(props.onBalance).toHaveBeenCalledWith(130);
  expect(props.onReaction).toHaveBeenLastCalledWith("Surprised");
});

test("보너스 earned가 0이면 축하 연출과 잔액 갱신을 하지 않는다", async () => {
  jest.mocked(replyNpcMission).mockResolvedValue({ session: cleared, loopReward: null,
    bonusReward: { activity: "npcPractice", earned: 0, balance: 90, dailyLimitReached: true } });
  await render(sheet());
  await typeReply("Hello!");
  await send();
  expect(screen.queryByText(/보너스/)).toBeNull();
  expect(props.onBalance).not.toHaveBeenCalled();
  expect(props.onReaction).toHaveBeenLastCalledWith("Talk");
});

/** 맞춤 미션을 열고 첫 답장을 보내 NPC의 새 답장(추천 표현 카드 포함)을 다 말하게 한다 */
async function sendFirstPersonalizedReply() {
  jest.mocked(getTodayNpcMission).mockResolvedValue(personalized);
  jest.mocked(replyNpcMission).mockResolvedValue(personalizedDoubleReward);
  await render(sheet());
  await typeReply("I want to keep in touch with my friend.");
  await send();
  await skipTyping();
}

test("NPC 최신 답장의 추천 표현 카드를 대화창에서 원탭으로 저장하고 중복 탭을 막으며 저장됨으로 바꾼다", async () => {
  let finish!: (value: typeof savedItem) => void;
  jest.mocked(saveExpression).mockReturnValue(new Promise((resolve) => { finish = resolve; }) as never);
  await sendFirstPersonalizedReply();
  expect(screen.getByText("추천 표현")).toBeOnTheScreen();
  expect(screen.getByText("Let's keep in touch.")).toBeOnTheScreen();
  expect(screen.getByText("연락을 이어가다")).toBeOnTheScreen();
  expect(screen.queryByText(/뜻 [▾▴]/)).toBeNull();
  const actions = screen.getAllByRole("button", { name: /번역 보기|keep in touch 표현 저장/ });
  expect(actions).toEqual([
    within(screen.getByTestId("npc-mission-speech")).getByRole("button", { name: "번역 보기" }),
    within(screen.getByTestId("npc-suggestion-slot")).getByRole("button", { name: "keep in touch 표현 저장" })
  ]);
  const button = () => screen.getByRole("button", { name: "keep in touch 표현 저장" });
  await fireEvent.press(button());
  await fireEvent.press(screen.getByRole("button", { name: "keep in touch 표현 저장" }));
  expect(saveExpression).toHaveBeenCalledTimes(1);
  expect(saveExpression).toHaveBeenCalledWith({ ...keepInTouch, sourceType: "NPC_MISSION" });
  expect(screen.getByText("저장 중…")).toBeOnTheScreen();
  await act(async () => finish(savedItem));
  expect(screen.getByText("✓ 저장됨")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "keep in touch 표현 저장" })).toBeNull();
});

test("표현 저장이 실패하면 안내를 띄우고 다시 저장할 수 있다", async () => {
  jest.mocked(saveExpression).mockRejectedValueOnce(new Error("네트워크 오류")).mockResolvedValueOnce(savedItem as never);
  await sendFirstPersonalizedReply();
  await fireEvent.press(screen.getByRole("button", { name: "keep in touch 표현 저장" }));
  expect(screen.getByText("표현을 저장하지 못했어요. 네트워크 오류")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "keep in touch 표현 저장" }));
  expect(screen.getByText("✓ 저장됨")).toBeOnTheScreen();
  expect(screen.queryByText(/저장하지 못했어요/)).toBeNull();
});

test("추천 표현을 대화 내역에서 다시 저장할 수 있고, 저장하면 대화창 안 토스트로 알린다(2026-12-11 M2-c)", async () => {
  jest.mocked(saveExpression).mockResolvedValue(savedItem as never);
  await sendFirstPersonalizedReply();
  await fireEvent.press(screen.getByRole("button", { name: "대화 내역" }));
  const history = within(screen.getByTestId("npc-mission-history"));
  expect(history.getByText("Let's keep in touch.")).toBeOnTheScreen();
  await fireEvent.press(history.getByRole("button", { name: "keep in touch 표현 저장" }));
  expect(saveExpression).toHaveBeenCalledWith({ ...keepInTouch, sourceType: "NPC_MISSION" });
  expect(await screen.findByText("표현을 저장했어요")).toBeOnTheScreen();
  expect(history.getByText("✓ 저장됨")).toBeOnTheScreen();
  // 대화로 돌아와도 같은 표현은 저장됨으로 남는다
  await fireEvent.press(screen.getByRole("button", { name: "돌아가기" }));
  await skipTyping();
  expect(within(screen.getByTestId("npc-suggestion-slot")).getByText("✓ 저장됨")).toBeOnTheScreen();
});

test("답장의 표현 메모(tipKo)는 대화 내역에서도 접힌 '표현 메모'로 다시 펼쳐 본다(2026-12-11 M2-c)", async () => {
  jest.mocked(replyNpcMission).mockResolvedValue({ session: cleared, loopReward: null });
  await render(sheet());
  await typeReply(cleared.turns[1].messageEn);
  await send();
  await skipTyping();
  await fireEvent.press(screen.getByRole("button", { name: "대화 내역" }));
  const history = within(screen.getByTestId("npc-mission-history"));
  expect(history.queryByText(/for 뒤에 받는 사람/)).toBeNull();
  await fireEvent.press(history.getByRole("button", { name: "표현 메모 펼치기" }));
  expect(history.getByText(/for 뒤에 받는 사람/)).toBeOnTheScreen();
});

test("내 표현함에 이미 있는 표현은 새 답장의 추천 표현 카드에서 저장됨으로 정규화해 보인다", async () => {
  jest.mocked(getSavedExpressions).mockResolvedValue([savedItem]);
  await sendFirstPersonalizedReply();
  expect(screen.getByText("✓ 저장됨")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "keep in touch 표현 저장" })).toBeNull();
  expect(saveExpression).not.toHaveBeenCalled();
});

test("오늘 미션이 클리어 상태로 확인되면(불러오기·답장) 한 번씩 알려 가게 이웃의 응원 말에 쓴다", async () => {
  const onCleared = jest.fn();
  jest.mocked(getTodayNpcMission).mockResolvedValue(cleared);
  await render(<NpcMissionSheet {...props} userId={7} onCleared={onCleared} />);
  expect(onCleared).toHaveBeenCalledTimes(1);
});

test("아직 클리어하지 않은 미션은 알리지 않다가 답장으로 클리어하면 알린다", async () => {
  const onCleared = jest.fn();
  jest.mocked(replyNpcMission).mockResolvedValueOnce(firstClear);
  await render(<NpcMissionSheet {...props} userId={7} onCleared={onCleared} />);
  expect(onCleared).not.toHaveBeenCalled();
  await openComposer();
  await fireEvent.changeText(input(), mission.suggestedPhrases[0]);
  await send();
  expect(onCleared).toHaveBeenCalledTimes(1);
});

test("NPC 대사의 한국어 번역은 처음엔 숨기고, 대화창의 최신 대사와 대화 내역의 말풍선마다 번역 보기·숨기기로 토글한다", async () => {
  // 오늘 처음 연 대화에서 답장을 보내 NPC의 새 답장을 받는다(이미 나눈 대화로 다시 열면 재방문 인사로 시작하므로)
  jest.mocked(replyNpcMission).mockResolvedValue({ session: cleared, loopReward: null });
  await render(sheet());
  await typeReply(cleared.turns[1].messageEn);
  await send();
  await skipTyping();
  const opening = cleared.turns[0].translationKo!;
  const reply = cleared.turns[2].translationKo!;
  // 대화창은 최신 대사(NPC 답장) 하나와 그 번역 칩만 둔다
  expect(screen.getByText(cleared.turns[2].messageEn)).toBeOnTheScreen();
  expect(screen.queryByText(cleared.turns[0].messageEn)).toBeNull();
  expect(screen.getAllByRole("button", { name: "번역 보기" })).toHaveLength(1);
  await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
  expect(screen.getByText(reply)).toBeOnTheScreen();
  // 대화 내역에는 모든 말풍선이 있고 번역은 다시 숨김으로 시작한다
  await fireEvent.press(screen.getByRole("button", { name: "대화 내역" }));
  expect(screen.queryByText(opening)).toBeNull();
  expect(screen.queryByText(reply)).toBeNull();
  const toggles = screen.getAllByRole("button", { name: "번역 보기" });
  expect(toggles).toHaveLength(2);
  expect(toggles[0]).toBeCollapsed();
  await fireEvent.press(toggles[0]);
  expect(screen.getByText(opening)).toBeOnTheScreen();
  expect(screen.queryByText(reply)).toBeNull();
  expect(screen.getByRole("button", { name: "번역 숨기기" })).toBeExpanded();
  await fireEvent.press(screen.getByRole("button", { name: "번역 숨기기" }));
  expect(screen.queryByText(opening)).toBeNull();
  // 미션 제목·안내는 대화창에 두지 않고, 표현 팁은 접힌 '표현 힌트'를 열 때만 보인다
  expect(screen.queryByText(cleared.missionGuideKo)).toBeNull();
  expect(screen.queryByText(/for 뒤에 받는 사람/)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "표현 메모 펼치기" }));
  expect(screen.getByText(/for 뒤에 받는 사람/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "돌아가기" }));
  expect(screen.queryByTestId("npc-mission-history")).toBeNull();
});

test("답장 쓰기의 NPC 대사 전문 카드에도 번역 보기 토글이 있고 처음엔 숨김이다", async () => {
  await render(sheet());
  await openComposer();
  const compose = within(screen.getByTestId("npc-mission-compose"));
  expect(compose.getByText(mission.openingEn)).toBeOnTheScreen();
  expect(compose.queryByText(mission.openingKo)).toBeNull();
  const toggle = compose.getByRole("button", { name: "번역 보기" });
  expect(toggle).toBeCollapsed();
  await fireEvent.press(toggle);
  expect(compose.getByText(mission.openingKo)).toBeOnTheScreen();
  expect(compose.getByRole("button", { name: "번역 숨기기" })).toBeExpanded();
  await fireEvent.press(compose.getByRole("button", { name: "번역 숨기기" }));
  expect(compose.queryByText(mission.openingKo)).toBeNull();
});

test("픽셀 높이 한도: 쓰기·내역 창은 화면의 65%, 가운데 스크롤 칸은 고정 부분과 아래 안전 영역을 뺀 값(최소 96)", () => {
  expect(tallDockMaxHeight(844)).toBe(Math.round(844 * 0.65));
  expect(composeScrollMaxHeight(844, 34)).toBeGreaterThan(250);
  expect(composeScrollMaxHeight(844, 34)).toBeLessThan(tallDockMaxHeight(844));
  expect(composeScrollMaxHeight(300, 0)).toBe(96);
});

test("번역이 비어 있는 NPC 대사에는 번역 토글을 그리지 않는다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({
    ...mission, turns: mission.turns.map((turn) => ({ ...turn, translationKo: "  " }))
  });
  await render(sheet());
  expect(screen.queryByRole("button", { name: "번역 보기" })).toBeNull();
});

test("새 NPC 답장은 이미 번역을 펼친 대사와 상관없이 숨김으로 시작한다", async () => {
  jest.mocked(replyNpcMission).mockResolvedValueOnce(firstClear);
  await render(sheet());
  await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
  expect(screen.getByText(mission.openingKo)).toBeOnTheScreen();
  await openComposer();
  await fireEvent.changeText(input(), mission.suggestedPhrases[0]);
  await send();
  const newReply = firstClear.session.turns.filter((turn) => turn.speaker === "NPC").at(-1)!.translationKo!;
  expect(screen.queryByText(newReply)).toBeNull();
  expect(screen.getByRole("button", { name: "번역 보기" })).toBeCollapsed();
});

describe("동물의 숲 대화창과 오른쪽 위 선택지 말풍선", () => {
  const { NPC_DIALOGUE_COLORS } = jest.requireActual<typeof import("@/lib/npc-dialogue")>("@/lib/npc-dialogue");

  test("위쪽을 어둡게 덮지 않고, 대화창은 화면 아래 48%(쓰기·내역은 화면 높이 65% 픽셀, 쓰기는 키보드가 뜨면 늘어난다)까지만 차지한다", async () => {
    await render(sheet());
    expect(screen.getByLabelText("대화 닫기", { includeHiddenElements: true })).toHaveStyle({ backgroundColor: "transparent" });
    const dock = () => screen.getByTestId("npc-mission-dialog");
    const tall = Math.round(Dimensions.get("window").height * TALL_DOCK_RATIO);
    expect(dock()).toHaveStyle({ maxHeight: "48%" });
    await openComposer();
    expect(dock()).toHaveStyle({ maxHeight: tall });
    try {
      await keyboard(true);
      expect(dock()).toHaveStyle({ maxHeight: "100%" });
    } finally {
      await keyboard(false);
    }
    await fireEvent.press(screen.getByRole("button", { name: "돌아가기" }));
    await fireEvent.press(screen.getByRole("button", { name: "대화 내역" }));
    expect(dock()).toHaveStyle({ maxHeight: tall });
  });

  test("왼쪽 위 이름표는 이웃 색 알약이고, 선택지 말풍선의 '그만 말하기'로 닫는다", async () => {
    await render(sheet());
    await skipTyping();
    expect(screen.getByTestId("npc-dialogue-name-tag")).toHaveStyle({ backgroundColor: NPC_DIALOGUE_COLORS.oliver });
    expect(screen.getByRole("header", { name: "올리버" })).toBeOnTheScreen();
    // 이름표에는 직업을 적지 않고 이름만 띄운다
    expect(screen.queryByText(/구름 우체부|·/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "그만 말하기" }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  test("대화창에는 우정·에피소드·보상·미션 제목을 두지 않고(오직 대화), 선택지 말풍선은 대화창 밖(위)에 답장 쓰기·선물 건네기·대화 내역·그만 말하기를 세로로 쌓는다", async () => {
    jest.mocked(getTodayNpcMission).mockResolvedValue(episodeDay(1));
    await render(sheet());
    await skipTyping();
    expect(screen.queryByTestId("npc-friendship-gauge")).toBeNull();
    expect(screen.queryByLabelText("3일 중 1일째")).toBeNull();
    expect(screen.queryByText("클리어 시 +20룹 (일 1회)")).toBeNull();
    expect(screen.queryByText(/Lv\.\d|Day \d\/3|📖/)).toBeNull();
    expect(screen.queryByText(mission.missionTitleKo)).toBeNull();
    expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
    const bubble = screen.getByTestId("dialogue-choice-bubble");
    expect(within(screen.getByTestId("npc-mission-dialog")).queryByTestId("dialogue-choice-bubble")).toBeNull();
    const names = within(bubble).getAllByRole("button").map((button) => button.props.accessibilityLabel);
    expect(names).toEqual(["답장 쓰기", "선물 건네기", "대화 내역", "그만 말하기"]);
    // 주 선택지(답장 쓰기)에만 하이라이트가 있고 화살표 포인터는 없다
    expect(within(bubble).queryByTestId("dialogue-choice-pointer")).toBeNull();
    // 답장 쓰기는 입력 칸 옆에 보내기 버튼을 붙인 한 줄 전송 바다
    await openComposer();
    expect(screen.queryByTestId("dialogue-choice-bubble")).toBeNull();
    const send = screen.getByRole("button", { name: "답장 보내기" });
    const row = input().parent;
    expect(row).toHaveStyle({ flexDirection: "row" });
    expect(within(row!).getByRole("button", { name: "답장 보내기" })).toBe(send);
  });
});

describe("보내기 아이콘 버튼", () => {
  test("글자 알약이 아니라 48×48 둥근 화살표 아이콘 버튼이고, 내용이 없으면 막혀 있다", async () => {
    await render(sheet());
    await openComposer();
    const send = screen.getByRole("button", { name: "답장 보내기" });
    expect(send).toHaveStyle({ width: 48, height: 48, borderRadius: 999 });
    expect(within(send).queryByText(/보내기/)).toBeNull();
    expect(send.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(input(), "I like it.");
    expect(screen.getByRole("button", { name: "답장 보내기" }).props.accessibilityState).toMatchObject({ disabled: false });
  });
});

describe("대화창 본문 스크롤(잘림 방지)", () => {
  test("짧은 대사의 번역 보기 칩은 본문 안에 있고 빈 푸터는 없다", async () => {
    await render(sheet());
    const scroll = screen.getByTestId("npc-dialogue-scroll");
    expect(scroll.props.showsVerticalScrollIndicator).toBe(true);
    expect(scroll.props.nestedScrollEnabled).toBe(true);
    expect(within(scroll).getByText(mission.openingEn)).toBeOnTheScreen();
    expect(within(scroll).getByRole("button", { name: "번역 보기" })).toBeOnTheScreen();
    expect(screen.queryByTestId("npc-dialogue-footer")).toBeNull();
    expect(within(scroll).queryByTestId("npc-dialogue-next")).toBeNull();
    // 판 높이 한도는 화면 아래 48%
    expect(screen.getByTestId("npc-mission-dialog")).toHaveStyle({ maxHeight: "48%" });
  });

  test("펼친 번역도 스크롤 칸 안에 있다", async () => {
    await render(sheet());
    await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
    expect(within(screen.getByTestId("npc-dialogue-scroll")).getByText(mission.openingKo)).toBeOnTheScreen();
  });

  test("다음 페이지 화살표로 넘기면 새 대사의 번역은 다시 접힌다", async () => {
    const first = "The book I found yesterday belongs to my friend.";
    const second = "I hope to give it back to her later this week.";
    jest.mocked(getTodayNpcMission).mockResolvedValue({
      ...mission,
      turns: [{ ...mission.turns[0], messageEn: `${first} ${second}`, translationKo: "어제 찾은 책은 친구 거야. 이번 주에 돌려주고 싶어." }]
    });
    await render(sheet());
    const skip = screen.queryByRole("button", { name: "대사 모두 보기" });
    if (skip) await fireEvent.press(skip);
    const speech = () => within(screen.getByTestId("npc-mission-speech"));
    expect(speech().getByText(first)).toBeOnTheScreen();
    await fireEvent.press(speech().getByRole("button", { name: "번역 보기" }));
    expect(speech().getByText("어제 찾은 책은 친구 거야.")).toBeOnTheScreen();
    await fireEvent.press(within(screen.getByTestId("npc-dialogue-footer")).getByTestId("npc-dialogue-next"));
    expect(speech().getByText(second)).toBeOnTheScreen();
    expect(speech().getByRole("button", { name: "번역 보기" })).toBeCollapsed();
    expect(speech().queryByText("어제 찾은 책은 친구 거야.")).toBeNull();
    await fireEvent.press(speech().getByRole("button", { name: "번역 보기" }));
    expect(speech().getByText("이번 주에 돌려주고 싶어.")).toBeOnTheScreen();
  });

  test("새 페이지의 번역은 그 페이지의 대사와 번역을 잰 뒤에만 스크롤한다", async () => {
    const en = "The book I found yesterday belongs to my friend. I hope to give it back to her later this week.";
    const firstKo = "어제 찾은 책은 친구 거야.";
    const secondKo = "이번 주에 돌려주고 싶어.";
    jest.mocked(getTodayNpcMission).mockResolvedValue({
      ...mission, turns: [{ ...mission.turns[0], messageEn: en, translationKo: `${firstKo} ${secondKo}` }]
    });
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined);
    const layout = (y: number, height: number) => ({ nativeEvent: { layout: { x: 0, y, width: 280, height } } });
    const speech = () => screen.getByTestId("npc-mission-speech");
    await render(sheet());
    await pressChoice("대사 모두 보기");
    await fireEvent(screen.getByTestId("npc-dialogue-scroll"), "contentSizeChange", 280, 160);
    await pressChoice("번역 보기");
    await fireEvent(speech(), "layout", layout(20, 380));
    await fireEvent(screen.getByText(firstKo), "layout", layout(100, 280));
    expect(scrollTo).toHaveBeenCalledWith({ y: 120, animated: true });

    await fireEvent.press(screen.getByTestId("npc-dialogue-next"));
    scrollTo.mockClear();
    await pressChoice("번역 보기");
    expect(scrollTo).not.toHaveBeenCalledWith(expect.objectContaining({ animated: true }));
    await fireEvent(screen.getByText(secondKo), "layout", layout(80, 250));
    expect(scrollTo).not.toHaveBeenCalledWith(expect.objectContaining({ animated: true }));
    await fireEvent(speech(), "layout", layout(15, 330));
    expect(scrollTo).toHaveBeenCalledWith({ y: 95, animated: true });
  });

  test("대화 내역·답장 쓰기는 자체 스크롤 칸을 쓰고 본문 스크롤 칸을 겹쳐 쓰지 않는다", async () => {
    await render(sheet());
    await openComposer();
    expect(screen.queryByTestId("npc-dialogue-scroll")).toBeNull();
    expect(screen.getByTestId("npc-mission-compose")).toBeOnTheScreen();
  });
});

const slowBeat = { expression: "a slow beat", meaningKo: "느린 박자", exampleEn: "The rain has a slow beat." };

test("표현 힌트: 직전 NPC 턴의 추천 표현이 추천 표현 맨 앞에 오고, 이미 쓴 표현(practicedExpression)은 힌트에서 뺀다", async () => {
  // 지난 대사의 칩은 답장을 막 받은 대화에서 보인다(다시 열면 재방문 인사라 거둔다)
  jest.mocked(replyNpcMission).mockResolvedValue({ loopReward: null, session: {
    ...mission, suggestedPhrases: ["It is for my friend.", "keep in touch"], targetExpressions: [" Keep  in TOUCH ", "right away"],
    turns: [
      ...mission.turns,
      { turnNo: 2, speaker: "USER", messageEn: "I keep in touch.", translationKo: null, tipKo: null, suggestedExpression: null, practicedExpression: "keep in touch" },
      { turnNo: 3, speaker: "NPC", messageEn: "What kind of beat do you hear?", translationKo: null, tipKo: null, suggestedExpression: slowBeat, practicedExpression: null }]
  } });
  await render(sheet());
  await openComposer();
  await fireEvent.changeText(screen.getByLabelText("영어 답장"), "I keep in touch.");
  await fireEvent.press(screen.getByRole("button", { name: "답장 보내기" }));
  await openComposer();
  const strip = within(screen.getByTestId("npc-phrase-strip"));
  const texts = strip.getAllByText(/.+/).map((node) => node.props.children);
  expect(strip.getByText("a slow beat")).toBeOnTheScreen();
  expect(strip.getByText("It is for my friend.")).toBeOnTheScreen();
  expect(strip.queryByText("keep in touch")).toBeNull();
  expect(texts).toEqual(["a slow beat", "It is for my friend.", "right away"]);
});

test("대화 내역 스크롤 칸은 픽셀 maxHeight·flexShrink 0·nestedScrollEnabled이고 바깥 Pressable이 감싸지 않는다", async () => {
  await jest.mocked(useSafeAreaInsets).withImplementation(() => ({ top: 24, bottom: 48, left: 0, right: 0 }), async () => {
    await render(sheet());
    await skipTyping();
    await fireEvent.press(screen.getByRole("button", { name: "대화 내역" }));
    const history = screen.getByTestId("npc-mission-history");
    const style = StyleSheet.flatten(history.props.style);
    const height = Dimensions.get("window").height;
    expect(style.maxHeight).toBe(historyScrollMaxHeight(height, 48));
    expect(style.maxHeight).toBeLessThan(tallDockMaxHeight(height));
    expect(style).toMatchObject({ flexShrink: 0, flexGrow: 0 });
    expect(history.props.nestedScrollEnabled).toBe(true);
    // 대화 내역 본문 칸은 Pressable이 아닌 View다(Pressable이 ScrollView의 끌기를 가로채지 않는다)
    expect(screen.getByTestId("npc-dialogue-panel").props.onClick).toBeUndefined();
    expect(screen.getByTestId("npc-dialogue-panel").props.accessibilityRole).toBeUndefined();
  });
  expect(historyScrollMaxHeight(300, 0)).toBe(96);
});

describe("대화 내역을 보고 돌아와도 이미 다 친 대사를 다시 치지 않는다(N-6)", () => {
  /** 아직 안 나온 글자를 투명하게 깔아 둔 칸(타자 중)이 화면에 없다: 처음부터 다시 치는 중이 아니다 */
  const noHiddenChars = () => expect(JSON.stringify(screen.toJSON())).not.toContain(TYPE_HIDDEN_COLOR);
  const backFromHistory = async () => {
    await fireEvent.press(screen.getByRole("button", { name: "대화 내역" }));
    expect(screen.getByTestId("npc-mission-history")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "돌아가기" }));
  };

  test("눌러서 다 보인 대사: 내역에서 돌아오면 바로 다 보이고 선택지도 그대로다(대사 모두 보기 버튼 없음)", async () => {
    await render(sheet());
    await skipTyping();
    expect(screen.getByRole("button", { name: "대화 내역" })).toBeOnTheScreen();
    await backFromHistory();
    expect(screen.queryByRole("button", { name: "대사 모두 보기" })).toBeNull();
    expect(screen.queryByRole("button", { name: "다음 대사" })).toBeNull();
    expect(screen.getByRole("button", { name: "대화 내역" })).toBeOnTheScreen();
    expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
    noHiddenChars();
  });

  test("한 글자씩 끝까지 친 대사도 내역을 다녀오면 처음부터 다시 치지 않는다", async () => {
    await render(sheet());
    // 타자기가 저절로 끝까지 칠 때까지 기다린다(누르지 않는다)
    await screen.findByRole("button", { name: "대화 내역" }, { timeout: 8000 });
    noHiddenChars();
    await backFromHistory();
    expect(screen.queryByRole("button", { name: "대사 모두 보기" })).toBeNull();
    expect(screen.getByRole("button", { name: "대화 내역" })).toBeOnTheScreen();
    noHiddenChars();
  });

  test("새 대사(답장 뒤 NPC의 새 말)는 여전히 처음부터 한 글자씩 친다", async () => {
    jest.mocked(replyNpcMission).mockResolvedValue(firstClear);
    await render(sheet());
    await skipTyping();
    await backFromHistory();
    await typeReply(mission.suggestedPhrases[0]);
    await send();
    // 새 NPC 대사는 key가 달라 타자기를 다시 시작한다(바로 다 보이지 않는다)
    expect(screen.getByRole("button", { name: "대사 모두 보기" })).toBeOnTheScreen();
    await skipTyping();
    expect(screen.getByRole("button", { name: "대화 내역" })).toBeOnTheScreen();
  });
});

describe("답장 직후 첫 화면과 긴 질문(2026-12-07 3차 QA)", () => {
  test("답장 직후 대화창은 '나' 말풍선을 두 줄로 접고 이웃의 영어 답장을 위에 두며, 답례 안내는 대화창 밖 토스트로만 알린다", async () => {
    const long = "It is for my friend who lives across the river and loves to read long letters every single morning before breakfast.";
    jest.mocked(replyNpcMission).mockResolvedValueOnce({
      ...firstClear, session: { ...cleared, turns: cleared.turns.map((turn) => (turn.turnNo === 2 ? { ...turn, messageEn: long } : turn)) }
    });
    await render(sheet());
    await typeReply(long);
    await send();
    await skipTyping();
    // 내 말은 두 줄까지만(전문은 대화 내역에 있다)
    expect(screen.getByText(long).props.numberOfLines).toBe(2);
    // 순서: 나 → 이웃의 영어 답장. 베이지 답례 박스는 없고 LLM 여운(clearReasonKo)도 대화창에 두지 않는다
    const tree = JSON.stringify(screen.toJSON());
    const mine = tree.indexOf(long);
    const neighbor = tree.indexOf(cleared.turns[2].messageEn);
    expect(mine).toBeGreaterThan(-1);
    expect(neighbor).toBeGreaterThan(mine);
    expect(screen.queryByTestId("npc-celebration")).toBeNull();
    expect(screen.queryByText(firstClear.session.clearReasonKo!)).toBeNull();
    expect(within(screen.getByTestId("toast")).getByText("이웃이 작은 룹을 건넸어요.")).toBeOnTheScreen();
  });

  test("긴 질문은 자기 칸 안에서 스크롤하고(픽셀 maxHeight), 표현 힌트 칩은 그 칸 밖에 온전히 있다", async () => {
    const question = Array.from({ length: 6 }, (_, index) => `Sentence number ${index + 1} is part of a very long question.`).join(" ");
    jest.mocked(getTodayNpcMission).mockResolvedValue({
      ...mission, turns: mission.turns.map((turn) => ({ ...turn, messageEn: question })), suggestedPhrases: ["It is for my friend."]
    });
    await jest.mocked(useSafeAreaInsets).withImplementation(() => ({ top: 24, bottom: 48, left: 0, right: 0 }), async () => {
      await render(sheet());
      await openComposer();
      const quote = screen.getByTestId("npc-mission-compose-quote");
      const style = StyleSheet.flatten(quote.props.style);
      const height = Dimensions.get("window").height;
      expect(style.maxHeight).toBe(composeQuoteMaxHeight(height, 48, false) - COMPOSE_QUOTE_CHIP_ROW);
      expect(style.maxHeight).toBeLessThan(composeScrollMaxHeight(height, 48));
      expect(style.flexShrink).toBe(0);
      expect(quote.props.nestedScrollEnabled).toBe(true);
      expect(within(quote).getByText(question)).toBeOnTheScreen();
      const phrase = "It is for my friend.";
      expect(within(screen.getByTestId("npc-mission-compose")).queryByText(phrase)).toBeNull();
      expect(within(screen.getByTestId("npc-phrase-strip")).getByText(phrase)).toBeOnTheScreen();
    });
  });

  test("질문 칸 높이: 키보드가 떠 있으면 더 작고, 화면이 아주 작아도 세 줄 자리(124)를 지킨다", () => {
    expect(composeQuoteMaxHeight(844, 34, true)).toBeLessThan(composeQuoteMaxHeight(844, 34, false));
    // 키보드와 라룹이 귀띔 카드가 함께면 두 줄만 남기고, 키보드가 없으면 카드가 있어도 그대로다
    expect(composeQuoteMaxHeight(844, 34, true, true)).toBeLessThan(composeQuoteMaxHeight(844, 34, true));
    expect(composeQuoteMaxHeight(844, 34, false, true)).toBe(composeQuoteMaxHeight(844, 34, false));
    expect(composeQuoteMaxHeight(300, 0, true)).toBe(124);
    expect(composeQuoteMaxHeight(300, 0, false)).toBe(124);
    // 번역 칩 줄을 뺀 스크롤 칸에 영어 세 줄(24×3)이 들어간다
    expect(composeQuoteMaxHeight(300, 0, true) - COMPOSE_QUOTE_CHIP_ROW).toBeGreaterThanOrEqual(24 * 3 + 12);
  });
});

describe("부자연스러움 감사 묶음 3(2026-12-07)", () => {
  const backdrop = () => screen.getByLabelText("대화 닫기", { includeHiddenElements: true });

  test("답장 직후에도 번역 칩과 번역문은 NPC 대사 블록 안에 있다", async () => {
    jest.mocked(replyNpcMission).mockResolvedValueOnce(firstClear);
    await render(sheet());
    await typeReply("It is for my friend.");
    await send();
    await skipTyping();
    const speech = within(screen.getByTestId("npc-mission-speech"));
    expect(speech.getByText(cleared.turns[2].messageEn)).toBeOnTheScreen();
    await fireEvent.press(speech.getByRole("button", { name: "번역 보기" }));
    expect(speech.getByRole("button", { name: "번역 숨기기" })).toBeExpanded();
    expect(speech.getByText(cleared.turns[2].translationKo!)).toBeOnTheScreen();
    // 답장 쓰기를 다녀오면 다시 닫혀 있다
    await openComposer();
    await fireEvent.press(screen.getByRole("button", { name: "돌아가기" }));
    expect(screen.getByRole("button", { name: "번역 보기" })).toBeCollapsed();
  });

  test.each([false, true])("답장 쓰기의 긴 질문에서도 '번역 보기'는 질문 스크롤 밖에 고정된다(키보드 %s)", async (shown) => {
    const question = Array.from({ length: 8 }, (_, index) => `Sentence number ${index + 1} is part of a very long question.`).join(" ");
    jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, turns: mission.turns.map((turn) => ({ ...turn, messageEn: question })) });
    await render(sheet());
    await openComposer();
    try {
      if (shown) await keyboard(true);
      const quote = within(screen.getByTestId("npc-mission-compose-quote"));
      expect(quote.queryByRole("button", { name: "번역 보기" })).toBeNull();
      await fireEvent.press(within(screen.getByTestId("npc-mission-compose")).getByRole("button", { name: "번역 보기" }));
      expect(quote.getByText(mission.turns[0].translationKo!)).toBeOnTheScreen();
    } finally {
      if (shown) await keyboard(false);
    }
  });

  test("추천 표현 카드가 첫 화면에 몇 픽셀만 걸리면 그 앞에서 끊고 '아래 더 보기'를 알린다", async () => {
    await sendFirstPersonalizedReply();
    const scroll = () => screen.getByTestId("npc-dialogue-scroll");
    const maxWithoutFooter = StyleSheet.flatten(scroll().props.style).maxHeight as number;
    expect(screen.queryByRole("button", { name: "아래 더 보기" })).toBeNull();
    await fireEvent(scroll(), "contentSizeChange", 300, maxWithoutFooter + 100);
    const max = StyleSheet.flatten(scroll().props.style).maxHeight as number;
    await fireEvent(screen.getByTestId("npc-suggestion-slot"), "layout", { nativeEvent: { layout: { y: max - 10 } } });
    expect(StyleSheet.flatten(scroll().props.style).height).toBe(max - 10);
    await fireEvent.press(screen.getByRole("button", { name: "아래 더 보기" }));
    expect(screen.queryByRole("button", { name: "아래 더 보기" })).toBeNull();
    // 끝까지 본 뒤 추천 표현이 추가되면 다시 발견할 수 있어야 한다.
    await fireEvent(scroll(), "contentSizeChange", 300, max + 220);
    expect(screen.getByRole("button", { name: "아래 더 보기" })).toBeOnTheScreen();
  });

  test("쓰던 답장이 있는 답장 쓰기에서는 빈 곳을 눌러도 닫히지 않는다(빈 초안이면 닫힌다)", async () => {
    await render(sheet());
    await openComposer();
    await fireEvent.press(backdrop());
    expect(props.onClose).toHaveBeenCalledTimes(1);
    await fireEvent.changeText(input(), "My friend is");
    await fireEvent.press(backdrop());
    expect(props.onClose).toHaveBeenCalledTimes(1);
    await fireEvent.changeText(input(), "   ");
    await fireEvent.press(backdrop());
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  const toggled = (npcId: "oliver" | "hazel" | null, userId = 7) => <NpcMissionSheet {...props} npcId={npcId} userId={userId} />;

  test("닫았다 다시 열면 같은 이웃의 초안을 이어 쓰고, 다른 이웃·다른 계정에는 넘어가지 않는다", async () => {
    const view = await render(toggled("oliver"));
    await typeReply("My friend is");
    await view.rerender(toggled(null));
    await view.rerender(toggled("hazel"));
    await openComposer();
    expect(input().props.value).toBe("");
    await view.rerender(toggled(null));
    await view.rerender(toggled("oliver"));
    await openComposer();
    expect(input().props.value).toBe("My friend is");
    await view.rerender(toggled("oliver", 8));
    await openComposer();
    expect(input().props.value).toBe("");
    // 원래 계정으로 돌아와도 계정이 바뀔 때 지워졌다
    await view.rerender(toggled("oliver", 7));
    await openComposer();
    expect(input().props.value).toBe("");
  });

  test.each([false, true])("답장을 보내는 데 성공하면 초안을 지운다(기다리는 동안 닫음 %s)", async (closed) => {
    let finish!: (value: NpcMissionReplyResponse) => void;
    jest.mocked(replyNpcMission).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const view = await render(toggled("oliver"));
    await typeReply("It is for my friend.");
    await send();
    if (closed) await view.rerender(toggled(null));
    await act(async () => finish(firstClear));
    await view.rerender(toggled(null));
    await view.rerender(toggled("oliver"));
    await openComposer();
    expect(input().props.value).toBe("");
  });

  test.each(["", "A new thought."])("전송 중 같은 이웃의 작성창을 다시 열어도 성공 응답은 보낸 초안만 지운다 (%s)", async (nextDraft) => {
    let finish!: (value: NpcMissionReplyResponse) => void;
    jest.mocked(replyNpcMission).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const view = await render(toggled("oliver"));
    await typeReply("It is for my friend.");
    await send();
    await view.rerender(toggled(null));
    await view.rerender(toggled("oliver"));
    await openComposer();
    if (nextDraft) await fireEvent.changeText(input(), nextDraft);
    await act(async () => finish(firstClear));
    expect(input().props.value).toBe(nextDraft);
  });

  test("내 말풍선 아래는 '표현 메모', 답장 쓰기는 '표현 힌트'로 이름이 다르다", async () => {
    jest.mocked(replyNpcMission).mockResolvedValueOnce(firstClear);
    await render(sheet());
    await typeReply("It is for my friend.");
    await send();
    await skipTyping();
    expect(screen.getByRole("button", { name: "표현 메모 펼치기" })).toBeOnTheScreen();
    expect(screen.queryByText("표현 힌트")).toBeNull();
    await openComposer();
    expect(screen.getByTestId("npc-phrase-strip")).toHaveProp("accessibilityLabel", "표현 힌트");
    expect(screen.queryByText("표현 메모")).toBeNull();
    expect(screen.queryByText("꾹 누르면 한국어가 보여요")).toBeNull();
  });

  test.each([
    ["VILLAGE", "Ah, there you are. Fancy a chat?"],
    ["HOME", "Come in, then. Fancy a chat?"]
  ] as const)("재방문 인사는 말을 건 장소(%s)에 맞춘다", async (location, line) => {
    jest.mocked(getTodayNpcMission).mockResolvedValue({ ...cleared, friendship: friendshipOf(3, "단골", 8, 15) });
    await render(<NpcMissionSheet {...props} userId={7} visit={{ location }} />);
    await skipTyping();
    expect(screen.getByText(line)).toBeOnTheScreen();
  });

  test("3턴 뒤 아침에 다시 말을 걸면 쉬라는 말 대신 하루 인사를 한다", async () => {
    jest.mocked(getTodayNpcMission).mockResolvedValue({ ...cleared, turns: talkedTurns(3) });
    await render(<NpcMissionSheet {...props} userId={7} visit={{ timeOfDay: "MORNING" }} />);
    await skipTyping();
    expect(screen.getByText(NPC_REUNION_LINES.oliver.day[0].en)).toBeOnTheScreen();
  });
});

const hint = { turnIndex: 0, coachLineKo: "이 틀로 말해 봐!", frames: [{ phrase: "I enjoy ___", meaningKo: "나는 ___을 즐겨" }],
  phrases: [{ phrase: "warm coffee", meaningKo: "따뜻한 커피" }] };
const pressChoice = (name: string) => fireEvent.press(screen.getByRole("button", { name }));

test.each(["", "커피 마시기"])("라룹이 찬스는 한국어 의도(%s)로 한 번 요청하고 다음 턴에 초기화된다", async idea => {
  jest.mocked(requestNpcLaroopChance).mockResolvedValue(hint);
  jest.mocked(replyNpcMission).mockResolvedValue(firstClear);
  await render(sheet());
  await openComposer();
  await pressChoice("라룹이 찬스");
  await fireEvent.changeText(screen.getByLabelText("라룹이에게 말할 한국어"), idea);
  await pressChoice("귀띔 받기");
  expect(requestNpcLaroopChance).toHaveBeenCalledWith("oliver", idea);
  expect(screen.getByText(hint.coachLineKo)).toBeOnTheScreen();
  expect(screen.getByText("I enjoy ___")).toBeOnTheScreen();
  expect(screen.getByText("따뜻한 커피")).toBeOnTheScreen();
  expect(input().props.value).toBe("");
  await pressChoice("라룹이 힌트");
  await pressChoice("라룹이 힌트");
  expect(screen.queryByText("귀띔 받기")).toBeNull();
  expect(requestNpcLaroopChance).toHaveBeenCalledTimes(1);
  await fireEvent.changeText(input(), "I enjoy warm coffee.");
  await send();
  await openComposer();
  await pressChoice("라룹이 찬스");
  expect(screen.getByLabelText("라룹이에게 말할 한국어").props.value).toBe("");
});

test("다시 불러온 같은 턴의 힌트를 즉시 열 수 있다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, laroopChance: hint });
  await render(sheet());
  await openComposer();
  await pressChoice("라룹이 힌트");
  expect(screen.getByText(hint.coachLineKo)).toBeOnTheScreen();
  expect(requestNpcLaroopChance).not.toHaveBeenCalled();
});

test.each([1, 2, 3, 4])("%i턴 종료 시 답장·수다 없이 대화 내역과 작별(오늘 건네지 않은 선물은 유지)을 표시한다", async count => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...cleared, maxUserTurns: 4, userTurnCount: count, conversationEnded: count < 4 });
  await render(sheet());
  await skipTyping();
  expect(choiceNames()).toEqual(["선물 건네기", "대화 내역", "잘 가!"]);
  for (const label of ["답장 쓰기", "가볍게 수다 떨기"]) expect(screen.queryByText(label)).toBeNull();
});

test("대화를 마친 날 이미 선물을 건넸으면 대화 내역과 작별만 표시한다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValueOnce({ ...cleared, userTurnCount: 3, conversationEnded: true, giftGivenToday: true });
  await render(sheet());
  await skipTyping();
  expect(choiceNames()).toEqual(["대화 내역", "잘 가!"]);
});

// 답장 쓰기의 표현 힌트는 기본으로 접혀 있고, 펼치면 타깃 표현을 포함한 모든 칩을 눌러 뜻을 본다(2026-12-11 M2-b-A)
test("답장 쓰기의 표현 힌트는 접힌 '표현 힌트' 토글 안에 있고, 펼치면 타깃 표현 칩도 탭해서 뜻(없으면 안내)을 본다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, targetExpressions: ["look forward to", "right away"],
    targetExpressionMeanings: { "look forward to": "기대하다" } });
  await render(sheet());
  await skipTyping();
  await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
  expect(screen.queryByTestId("npc-phrase-strip")).toBeNull();
  expect(screen.queryByText("look forward to")).toBeNull();
  const toggle = within(screen.getByTestId("npc-compose-hints"));
  await fireEvent.press(toggle.getByRole("button", { name: "표현 힌트 펼치기" }));
  const rail = within(screen.getByTestId("npc-phrase-strip"));
  expect(rail.getAllByText(/.+/).map((node) => node.props.children)).toEqual(["It is for my friend.", "look forward to", "right away"]);
  await fireEvent.press(rail.getByRole("button", { name: "look forward to" }));
  expect(within(screen.getByTestId("npc-hint-meaning")).getByText("저장한 표현")).toBeOnTheScreen();
  expect(within(screen.getByTestId("npc-hint-meaning")).getByText("기대하다")).toBeOnTheScreen();
  await fireEvent.press(rail.getByRole("button", { name: "right away" }));
  expect(within(screen.getByTestId("npc-hint-meaning")).getByText("저장한 표현")).toBeOnTheScreen();
  expect(within(screen.getByTestId("npc-hint-meaning")).getByText("아직 뜻 풀이가 없는 표현이에요")).toBeOnTheScreen();
  await fireEvent.press(rail.getByRole("button", { name: "It is for my friend." }));
  expect(screen.queryByText("저장한 표현")).toBeNull();
  expect(within(screen.getByTestId("npc-hint-meaning")).getByText("It is for my friend.")).toBeOnTheScreen();
  await fireEvent.press(toggle.getByRole("button", { name: "표현 힌트 접기" }));
  expect(screen.queryByTestId("npc-phrase-strip")).toBeNull();
  expect(input()).toBeOnTheScreen();
});

// 라룹이 귀띔은 대화창 위(3D 화면 자리)의 별도 카드에 띄우고, 대화창의 질문·번역·답장 칸은 그대로 둔다(2026-12-13)
test("라룹이 찬스를 열 때만 대화창 밖 위에 귀띔 카드가 뜨고 오른쪽 위에 라룹이 얼굴이 있다", async () => {
  await render(sheet());
  await openComposer();
  expect(screen.queryByTestId("npc-laroop-card")).toBeNull();
  await pressChoice("라룹이 찬스");
  const card = screen.getByTestId("npc-laroop-card");
  const dialog = within(screen.getByTestId("npc-mission-dialog"));
  expect(dialog.queryByTestId("npc-laroop-card")).toBeNull();
  expect(dialog.queryByLabelText("라룹이에게 말할 한국어")).toBeNull();
  expect(within(card).getByLabelText("라룹이에게 말할 한국어")).toBeOnTheScreen();
  expect(within(card).getByRole("header", { name: "라룹이" })).toBeOnTheScreen();
  const face = within(card).getByTestId("npc-laroop-card-face", { includeHiddenElements: true });
  expect(StyleSheet.flatten(face.props.style)).toMatchObject({ position: "absolute", right: 0, top: 0, width: 44, height: 44 });
  const scroll = within(card).getByTestId("npc-laroop-card-scroll");
  expect(scroll.props).toMatchObject({ keyboardShouldPersistTaps: "handled", nestedScrollEnabled: true, showsVerticalScrollIndicator: true });
  // 자리가 모자라면 대화창은 그대로 두고 카드가 줄어든다
  expect(screen.getByTestId("npc-mission-dialog")).toHaveStyle({ flexShrink: 0 });
});

test("귀띔 카드가 열려 있어도 이웃 질문 전문·번역 보기·답장 칸은 대화창에 남고, 키보드가 뜨면 질문 칸만 두 줄로 줄어든다", async () => {
  await render(sheet());
  await openComposer();
  await pressChoice("라룹이 찬스");
  const dialog = within(screen.getByTestId("npc-mission-dialog"));
  expect(within(dialog.getByTestId("npc-mission-compose-quote")).getByText(mission.openingEn).props.numberOfLines).toBeUndefined();
  await fireEvent.press(dialog.getByRole("button", { name: "번역 보기" }));
  expect(dialog.getByText(mission.openingKo)).toBeOnTheScreen();
  expect(dialog.getByLabelText("영어 답장")).toBeOnTheScreen();
  const quoteMax = () => StyleSheet.flatten(screen.getByTestId("npc-mission-compose-quote").props.style).maxHeight;
  try {
    await keyboard(true);
    expect(quoteMax()).toBe(composeQuoteMaxHeight(Dimensions.get("window").height, 0, true, true));
    expect(quoteMax()).toBe(24 * 2 + 8 * 2);
    // 번역 보기 칩 줄은 접어 카드에 자리를 주고, 대사(단어 누르기)는 남는다
    expect(dialog.queryByRole("button", { name: "번역 숨기기" })).toBeNull();
    expect(dialog.queryByRole("button", { name: "번역 보기" })).toBeNull();
    expect(dialog.getByTestId("npc-mission-compose-quote")).toBeOnTheScreen();
    expect(screen.getByTestId("npc-laroop-card")).toBeOnTheScreen();
    expect(input()).toBeOnTheScreen();
  } finally {
    await keyboard(false);
  }
  // 키보드가 내려가면 펼쳐 둔 번역과 칩이 돌아온다
  expect(dialog.getByText(mission.openingKo)).toBeOnTheScreen();
  expect(dialog.getByRole("button", { name: "번역 숨기기" })).toBeOnTheScreen();
});

test("라룹이 찬스를 열거나 귀띔이 도착하면 키보드를 내리고, 닫을 때는 건드리지 않는다", async () => {
  jest.mocked(requestNpcLaroopChance).mockResolvedValue({ turnIndex: 0, coachLineKo: "이렇게 말해 봐", frames: [], phrases: [] });
  const dismiss = jest.spyOn(Keyboard, "dismiss");
  await render(sheet());
  await openComposer();
  dismiss.mockClear();
  await pressChoice("라룹이 찬스");
  expect(dismiss).toHaveBeenCalledTimes(1);
  await pressChoice("라룹이 찬스");
  expect(dismiss).toHaveBeenCalledTimes(1);
  await pressChoice("라룹이 찬스");
  dismiss.mockClear();
  await pressChoice("귀띔 받기");
  expect(screen.getByText("이렇게 말해 봐")).toBeOnTheScreen();
  expect(dismiss).toHaveBeenCalledTimes(1);
});

test("귀띔을 묻는 한국어 칸과 '귀띔 받기'는 한 줄에 놓이고, 기다리는 동안 버튼은 막힌다", async () => {
  jest.mocked(requestNpcLaroopChance).mockReturnValue(new Promise(() => {}));
  await render(sheet());
  await openComposer();
  await pressChoice("라룹이 찬스");
  const row = within(screen.getByTestId("npc-laroop-ask-row"));
  expect(screen.getByTestId("npc-laroop-ask-row")).toHaveStyle({ flexDirection: "row" });
  expect(row.getByLabelText("라룹이에게 말할 한국어")).toBeOnTheScreen();
  await fireEvent.press(row.getByRole("button", { name: "귀띔 받기" }));
  expect(row.getByRole("button", { name: "귀띔을 생각하는 중…" })).toBeDisabled();
});

test("라룹이 카드가 열리면 상태바 아래에 여백을 더 두고, 닫히면 안전 영역만 남긴다", async () => {
  await jest.mocked(useSafeAreaInsets).withImplementation(() => ({ top: 24, bottom: 48, left: 0, right: 0 }), async () => {
    await render(sheet());
    await openComposer();
    const topPadding = () => {
      let node = screen.getByTestId("npc-mission-dialog").parent;
      while (node && StyleSheet.flatten(node.props.style)?.paddingTop === undefined) node = node.parent;
      return StyleSheet.flatten(node?.props.style)?.paddingTop;
    };
    expect(topPadding()).toBe(24);
    await pressChoice("라룹이 찬스");
    expect(topPadding()).toBe(24 + space.xs);
    await pressChoice("라룹이 귀띔 닫기");
    expect(topPadding()).toBe(24);
  });
});

test("귀띔 카드는 닫기 버튼이나 라룹이 찬스 칩으로 닫히고 적던 한국어는 남는다", async () => {
  await render(sheet());
  await openComposer();
  await pressChoice("라룹이 찬스");
  await fireEvent.changeText(screen.getByLabelText("라룹이에게 말할 한국어"), "커피");
  await pressChoice("라룹이 귀띔 닫기");
  expect(screen.queryByTestId("npc-laroop-card")).toBeNull();
  expect(screen.getByRole("button", { name: "라룹이 찬스" })).toBeCollapsed();
  expect(input()).toBeOnTheScreen();
  await pressChoice("라룹이 찬스");
  expect(screen.getByLabelText("라룹이에게 말할 한국어").props.value).toBe("커피");
  await pressChoice("라룹이 찬스");
  expect(screen.queryByTestId("npc-laroop-card")).toBeNull();
  // 답장 쓰기를 떠나면 카드도 닫힌다
  await pressChoice("라룹이 찬스");
  await pressChoice("돌아가기");
  expect(screen.queryByTestId("npc-laroop-card")).toBeNull();
});
