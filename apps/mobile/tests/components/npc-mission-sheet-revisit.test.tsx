import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import NpcMissionSheet from "@/components/home/npc-mission-sheet";
import { ApiError, getNpcGiftCandidates, getSavedExpressions, getTodayNpcMission, replyNpcMission, requestNpcLaroopChance, submitNpcGift, submitNpcSmalltalk } from "@/lib/api";
import { NPC_REUNION_LINES, NPC_REVISIT_LINES, resetNpcRevisitCounters } from "@/lib/npc-revisit-lines";
import type { NpcMissionSession } from "@/lib/types";
import { cleared, mission } from "../__fixtures__/npc-mission";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  ApiError: jest.requireActual("@/lib/api/http").ApiError, getTodayNpcMission: jest.fn(), replyNpcMission: jest.fn(),
  getSavedExpressions: jest.fn(), saveExpression: jest.fn(), requestNpcLaroopChance: jest.fn(),
  submitNpcSmalltalk: jest.fn(), getNpcGiftCandidates: jest.fn(), submitNpcGift: jest.fn()
}));

const props = { npcId: "oliver" as const, onBalance: jest.fn(), onReaction: jest.fn(), onClose: jest.fn() };
const sheet = () => <NpcMissionSheet {...props} userId={7} />;
const friend = (level: number) => ({ level, titleKo: "이웃", points: 0, nextLevelPoints: null, gainedPoints: 0, leveledUp: false });
const oliver = NPC_REVISIT_LINES.oliver;
/** 대사가 한 글자씩 나오는 중이면 눌러 다 보이게 하고, 다음 페이지가 있으면 끝까지 넘긴다 */
async function skipTyping() {
  for (let i = 0; i < 20; i += 1) {
    const panel = screen.queryByRole("button", { name: "대사 모두 보기" }) ?? screen.queryByRole("button", { name: "다음 대사" });
    if (!panel) return;
    await fireEvent.press(panel);
  }
}
const input = () => screen.getByLabelText("영어 답장");

beforeEach(() => {
  jest.clearAllMocks();
  resetNpcRevisitCounters();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.mocked(getTodayNpcMission).mockReset().mockResolvedValue(mission);
  jest.mocked(replyNpcMission).mockReset();
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
});
afterEach(() => jest.restoreAllMocks());

test("오늘 처음 말을 걸면 기존처럼 오늘의 오프닝 대사로 시작하고 재방문 인사는 하지 않는다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, friendship: friend(2) });
  await render(sheet());
  await skipTyping();
  expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
  for (const tier of Object.values(oliver)) for (const line of tier) expect(screen.queryByText(line.en)).toBeNull();
  expect(screen.getAllByRole("button").map((b) => b.props.accessibilityLabel)).toEqual(expect.arrayContaining(["답장 쓰기", "선물 건네기", "대화 내역", "그만 말하기"]));
});

test("오늘 이미 대화한 뒤 다시 열면 마지막 NPC 답장 대신 재방문 인사를 말하고, 번역은 처음엔 숨긴다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...cleared, friendship: friend(4) });
  await render(sheet());
  await skipTyping();
  const line = oliver.close[0];
  expect(screen.getByText(line.en)).toBeOnTheScreen();
  expect(screen.queryByText(cleared.turns[2].messageEn)).toBeNull();
  expect(screen.queryByText(cleared.turns[0].messageEn)).toBeNull();
  // 아까 내가 보낸 답장 말풍선과 지난 답장의 추천 표현도 끌어오지 않는다
  expect(screen.queryByText("나")).toBeNull();
  expect(screen.queryByText(line.ko)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
  expect(screen.getByText(line.ko)).toBeOnTheScreen();
  // 선택지는 그대로다
  const labels = screen.getAllByRole("button").map((b) => b.props.accessibilityLabel);
  expect(labels).toEqual(expect.arrayContaining(["답장 쓰기", "선물 건네기", "대화 내역", "그만 말하기"]));
});

test("재방문 인사는 우정 단계에 맞는 말투이고, 다시 열 때마다 다른 변주가 나온다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...cleared, friendship: friend(3) });
  const first = await render(sheet());
  await skipTyping();
  expect(screen.getByText(oliver.regular[0].en)).toBeOnTheScreen();
  await first.unmount();
  await render(sheet());
  await skipTyping();
  expect(screen.getByText(oliver.regular[1].en)).toBeOnTheScreen();
  expect(screen.queryByText(oliver.regular[0].en)).toBeNull();
});

test("재방문 인사를 거쳐 답장 쓰기를 열면 위에는 그 인사가 있고, 직전 대사의 추천 표현 칩은 숨기고 목표 표현만 남긴다", async () => {
  const keepInTouch = { expression: "keep in touch", meaningKo: "연락을 이어가다", exampleEn: "Let's keep in touch." };
  const session: NpcMissionSession = { ...cleared, targetExpressions: ["look forward to"], suggestedPhrases: ["I'd love to ___"],
    turns: cleared.turns.map((turn) => turn.turnNo === 3 ? { ...turn, suggestedExpression: keepInTouch } : turn) };
  jest.mocked(getTodayNpcMission).mockResolvedValue(session);
  await render(sheet());
  await skipTyping();
  await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
  const compose = within(screen.getByTestId("npc-mission-compose"));
  expect(compose.getByText(oliver.new[0].en)).toBeOnTheScreen();
  expect(compose.queryByText(cleared.turns[2].messageEn)).toBeNull();
  await fireEvent.press(compose.getByRole("button", { name: "번역 보기" }));
  expect(compose.getByText(oliver.new[0].ko)).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "표현 힌트 펼치기" }));
  const rail = within(screen.getByTestId("npc-phrase-strip"));
  expect(rail.getByLabelText("look forward to")).toBeOnTheScreen();
  expect(rail.queryByLabelText("keep in touch")).toBeNull();
  expect(rail.queryByLabelText("I'd love to ___")).toBeNull();
});

test("재방문 인사에서 라룹이 찬스를 부르면 인사를 함께 보내고, 지난 대사로 받아 둔 귀띔은 보이지 않는다", async () => {
  const stale = { turnIndex: 1, coachLineKo: "지난 대사용 귀띔", frames: [{ phrase: "I like ___", meaningKo: "___이 좋아" }],
    phrases: [{ phrase: "so much", meaningKo: "아주" }] };
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...cleared, laroopChance: stale });
  jest.mocked(requestNpcLaroopChance).mockResolvedValue({ ...stale, coachLineKo: "인사에 맞는 귀띔", revisit: true });
  await render(sheet());
  await skipTyping();
  await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
  await fireEvent.press(screen.getByRole("button", { name: "라룹이 찬스" }));
  expect(screen.queryByText("지난 대사용 귀띔")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "귀띔 받기" }));
  expect(requestNpcLaroopChance).toHaveBeenCalledWith("oliver", "", { en: oliver.new[0].en, ko: oliver.new[0].ko });
  expect(screen.getByText("인사에 맞는 귀띔")).toBeOnTheScreen();
});

test("재방문 인사 뒤 새 영작 답장을 보내면 그 새 NPC 답장을 말하고 인사는 거둔다", async () => {
  const next: NpcMissionSession = { ...cleared, turns: [...cleared.turns,
    { turnNo: 4, speaker: "USER", messageEn: "I wrote another letter.", translationKo: null, tipKo: null, suggestedExpression: null, practicedExpression: null },
    { turnNo: 5, speaker: "NPC", messageEn: "Wow, another one? Lovely!", translationKo: "우와, 또 썼어요? 멋져요!", tipKo: null, suggestedExpression: null, practicedExpression: null }] };
  jest.mocked(getTodayNpcMission).mockResolvedValue(cleared);
  jest.mocked(replyNpcMission).mockResolvedValue({ session: next, loopReward: null });
  await render(sheet());
  await skipTyping();
  await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
  await fireEvent.changeText(input(), "I wrote another letter.");
  await fireEvent.press(screen.getByRole("button", { name: "답장 보내기" }));
  await skipTyping();
  expect(replyNpcMission).toHaveBeenCalledWith("oliver", "I wrote another letter.", { sessionId: 12, reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [], revealedHintIds: [] }, requestId: expect.any(String), revisit: { en: oliver.new[0].en, ko: oliver.new[0].ko } });
  expect(screen.getByText("Wow, another one? Lovely!")).toBeOnTheScreen();
  expect(screen.queryByText(oliver.new[0].en)).toBeNull();
  // 답장 쓰기에서도 이제 새 답장이 참고 대사다
  await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
  expect(within(screen.getByTestId("npc-mission-compose")).getByText("Wow, another one? Lovely!")).toBeOnTheScreen();
});

test("재방문 인사 뒤에도 대화 내역에서는 지난 대화 전체를 그대로 볼 수 있다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue(cleared);
  await render(sheet());
  await skipTyping();
  await fireEvent.press(screen.getByRole("button", { name: "대화 내역" }));
  const history = within(screen.getByTestId("npc-mission-history"));
  for (const turn of cleared.turns) expect(history.getByText(turn.messageEn)).toBeOnTheScreen();
  expect(history.queryByText(oliver.new[0].en)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "돌아가기" }));
  expect(screen.getByText(oliver.new[0].en)).toBeOnTheScreen();
});

/** 3번째 답장과 작별 답장까지 마친 오늘의 대화 */
const FAREWELL_EN = "It was so nice talking with you.";
const farewellSuggestion = { expression: "take care", meaningKo: "잘 지내", exampleEn: "Take care!" };
const turn = (turnNo: number, speaker: "USER" | "NPC", messageEn: string) =>
  ({ turnNo, speaker, messageEn, translationKo: speaker === "NPC" ? "번역이야." : null, tipKo: speaker === "USER" ? "이렇게도 말해." : null,
    suggestedExpression: null, practicedExpression: null });
const twoTurns: NpcMissionSession = { ...cleared, turns: [...cleared.turns, turn(4, "USER", "She likes clouds."), turn(5, "NPC", "What else does she like?")] };
const finished: NpcMissionSession = { ...cleared, turns: [...twoTurns.turns, turn(6, "USER", "She likes rain too."),
  { ...turn(7, "NPC", FAREWELL_EN), suggestedExpression: farewellSuggestion }] };
const choiceNames = () => within(screen.getByTestId("dialogue-choice-bubble")).getAllByRole("button").map((b) => b.props.accessibilityLabel);

test("3번째 답장 직후에는 방금 받은 작별 답장을 보여 주고, 닫았다가 다시 말을 걸면 나 말풍선 없이 재회 한마디와 대화 내역 · 잘 가!만 보인다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue(twoTurns);
  jest.mocked(replyNpcMission).mockResolvedValue({ session: finished, loopReward: null });
  const first = await render(sheet());
  await skipTyping();
  await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
  await fireEvent.changeText(input(), "She likes rain too.");
  await fireEvent.press(screen.getByRole("button", { name: "답장 보내기" }));
  await skipTyping();
  expect(screen.getByText(FAREWELL_EN)).toBeOnTheScreen();
  expect(screen.getByText("She likes rain too.")).toBeOnTheScreen();
  expect(choiceNames()).toEqual(["대화 내역", "잘 가!"]);
  await first.unmount();

  jest.mocked(getTodayNpcMission).mockResolvedValue(finished);
  await render(<NpcMissionSheet {...props} userId={7} visit={{ timeOfDay: "EVENING" }} />);
  await skipTyping();
  const line = NPC_REUNION_LINES.oliver.night[0];
  expect(screen.getByText(line.en)).toBeOnTheScreen();
  expect(screen.queryByText(FAREWELL_EN)).toBeNull();
  expect(screen.queryByText("나")).toBeNull();
  expect(screen.queryByText("She likes rain too.")).toBeNull();
  expect(screen.queryByText("take care")).toBeNull();
  expect(screen.queryByRole("button", { name: /표현 힌트/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "다음 대사" })).toBeNull();
  expect(choiceNames()).toEqual(["대화 내역", "잘 가!"]);
  await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
  expect(screen.getByText(line.ko)).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "대화 내역" }));
  expect(within(screen.getByTestId("npc-mission-history")).getByText(FAREWELL_EN)).toBeOnTheScreen();
});

test("1~2턴 진행 중에 다시 말을 걸면 지난 나 말풍선·답장 없이 재방문 인사만 보인다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue(twoTurns);
  await render(sheet());
  await skipTyping();
  expect(screen.getByText(oliver.new[0].en)).toBeOnTheScreen();
  expect(screen.queryByText("나")).toBeNull();
  expect(screen.queryByText("She likes clouds.")).toBeNull();
  expect(screen.queryByText("What else does she like?")).toBeNull();
  expect(screen.queryByRole("button", { name: /표현 힌트/ })).toBeNull();
});

test("말을 건 때의 상황(visit)을 오늘 대화를 불러올 때 함께 넘기고, 없으면 상황 없이 부른다", async () => {
  const visit = { weather: "RAIN", timeOfDay: "EVENING", location: "VILLAGE", activity: "FISH" } as const;
  const view = await render(<NpcMissionSheet {...props} userId={7} visit={visit} />);
  expect(getTodayNpcMission).toHaveBeenCalledWith("oliver", visit);
  await view.unmount();
  jest.mocked(getTodayNpcMission).mockClear();
  await render(sheet());
  expect(getTodayNpcMission).toHaveBeenCalledWith("oliver", undefined);
});

test.each(["arthur", "chloe", "leo", "celine", "bruno"] as const)("%s의 재회에서는 해요체 인사와 작별 선택지를 보여준다", async npcId => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...cleared, npcId, conversationEnded: true });
  await render(<NpcMissionSheet {...props} userId={7} npcId={npcId} />);
  await skipTyping();
  expect(getTodayNpcMission).toHaveBeenCalledWith(npcId, undefined);
  await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
  expect(screen.getByText(/요\.$/)).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "잘 가!" })).toBeOnTheScreen();
});

// 재방문 인사 뒤 수다·선물을 마치면 답장 쓰기·돌아가기에서 옛 인사로 되감지 않는다(2026-12-11 S6)
describe("재방문 인사 뒤 수다·선물", () => {
  const close = oliver.close[0];
  const visited: NpcMissionSession = { ...cleared, friendship: friend(4) };
  const reviewContext = { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [], revealedHintIds: [] };
  const replied: NpcMissionSession = { ...visited, turns: [...visited.turns,
    { turnNo: 4, speaker: "USER", messageEn: "You are welcome!", translationKo: null, tipKo: null, suggestedExpression: null, practicedExpression: null },
    { turnNo: 5, speaker: "NPC", messageEn: "See you around!", translationKo: "또 봐!", tipKo: null, suggestedExpression: null, practicedExpression: null }] };

  test("선물을 건넨 뒤 답장 쓰기·돌아가기에서는 감사 대사를 보이고, 답장에는 띄웠던 인사만 맥락으로 보낸다", async () => {
    const thanks = { en: "Oh, a cap! I will wear it on every walk.", ko: "와, 모자구나! 산책할 때마다 쓸게." };
    jest.mocked(getTodayNpcMission).mockResolvedValue(visited);
    jest.mocked(getNpcGiftCandidates).mockResolvedValue({ giftGivenToday: false,
      candidates: [{ kind: "wearable", itemType: "capOrange", itemId: "capOrange", nameKo: "주황 야구모자" }] });
    jest.mocked(submitNpcGift).mockResolvedValue({ replyEn: thanks.en, replyKo: thanks.ko, reactionTier: "NORMAL",
      session: { ...visited, giftGivenToday: true }, balance: 130, leveledUp: false, grantedKeepsake: null, wardrobe: null, layout: null });
    jest.mocked(replyNpcMission).mockResolvedValue({ session: replied, loopReward: null });
    await render(sheet());
    await skipTyping();
    expect(screen.getByText(close.en)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "선물 건네기" }));
    await fireEvent.press(await screen.findByRole("button", { name: "주황 야구모자" }));
    await fireEvent.press(screen.getByRole("button", { name: "건네기" }));
    await skipTyping();
    expect(screen.getByText(thanks.en)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
    const compose = within(screen.getByTestId("npc-mission-compose"));
    expect(compose.getByText(thanks.en)).toBeOnTheScreen();
    expect(compose.queryByText(close.en)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "돌아가기" }));
    await skipTyping();
    expect(screen.getByText(thanks.en)).toBeOnTheScreen();
    expect(screen.queryByText(close.en)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
    await fireEvent.changeText(input(), "You are welcome!");
    await fireEvent.press(screen.getByRole("button", { name: "답장 보내기" }));
    expect(replyNpcMission).toHaveBeenCalledWith("oliver", "You are welcome!", expect.objectContaining({
      reviewContext, revisit: { en: close.en, ko: close.ko } }));
    await skipTyping();
    expect(screen.getByText("See you around!")).toBeOnTheScreen();
    expect(screen.queryByText(thanks.en)).toBeNull();
  });

  test("수다를 마치고 돌아가면 옛 인사 대신 수다 반응을 보인다", async () => {
    const chat = { key: "oliver_morning_drink", promptEn: "Coffee or tea to start the day?", promptKo: "커피야, 차야?", completed: false,
      options: [{ key: "coffee", labelKo: "따뜻한 커피", labelEn: "Warm coffee" }, { key: "tea", labelKo: "향긋한 차", labelEn: "Fragrant tea" }] };
    const replyEn = "Coffee it is! Fresh beans make morning walks better.";
    jest.mocked(getTodayNpcMission).mockResolvedValue({ ...visited, smalltalk: chat });
    jest.mocked(submitNpcSmalltalk).mockResolvedValue({ replyEn, replyKo: "커피구나!", session: { ...visited, smalltalk: { ...chat, completed: true } },
      balance: 125, rewarded: true, leveledUp: false });
    await render(sheet());
    await skipTyping();
    await fireEvent.press(screen.getByRole("button", { name: "가볍게 수다 떨기" }));
    await skipTyping();
    await fireEvent.press(screen.getByRole("button", { name: "따뜻한 커피" }));
    await skipTyping();
    expect(screen.getByText(replyEn)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
    expect(within(screen.getByTestId("npc-mission-compose")).getByText(replyEn)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "돌아가기" }));
    await skipTyping();
    expect(screen.getByText(replyEn)).toBeOnTheScreen();
    expect(screen.queryByText(close.en)).toBeNull();
  });
});

// 409 뒤 다시 불러오기와 자정 날짜 전환(2026-12-11 S6)
describe("409 새로고침과 날짜 전환", () => {
  const close = oliver.close[0];
  const visited: NpcMissionSession = { ...cleared, friendship: friend(4) };
  const conflict = (message: string) => new ApiError(message, 409, undefined, { message });

  test("같은 세션을 다시 불러와도 답장 수가 그대로면 띄운 인사를 지키고 서버의 안내를 보인다", async () => {
    jest.mocked(getTodayNpcMission).mockResolvedValue(visited);
    jest.mocked(replyNpcMission).mockRejectedValue(conflict("이웃의 기분이 바뀌었어요. 다시 말을 걸어 주세요."));
    await render(sheet());
    await skipTyping();
    await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
    await fireEvent.changeText(input(), "Hello again!");
    await fireEvent.press(screen.getByRole("button", { name: "답장 보내기" }));
    await skipTyping();
    expect(getTodayNpcMission).toHaveBeenCalledTimes(2);
    expect(screen.getByText("이웃의 기분이 바뀌었어요. 다시 말을 걸어 주세요.")).toBeOnTheScreen();
    expect(screen.getByText(close.en)).toBeOnTheScreen();
    expect(screen.queryByText(cleared.turns[2].messageEn)).toBeNull();
  });

  test("답장 수는 그대로인데 기분만 바뀐 채 다시 불러오면 옛 기분의 인사를 거두고 지금 기분의 오프닝으로 다시 인사한다", async () => {
    const cooled: NpcMissionSession = {
      ...visited, relationshipTone: "reserved",
      reconciliation: { only: false, openingEn: "Hello. Please, go ahead.", openingKo: "안녕. 말해 봐.", hints: [] }
    };
    jest.mocked(getTodayNpcMission).mockResolvedValueOnce(visited).mockResolvedValue(cooled);
    jest.mocked(replyNpcMission).mockRejectedValue(conflict("이웃의 기분이 바뀌었어요. 다시 말을 걸어 주세요."));
    await render(sheet());
    await skipTyping();
    expect(screen.getByText(close.en)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
    await fireEvent.changeText(input(), "Hello again!");
    await fireEvent.press(screen.getByRole("button", { name: "답장 보내기" }));
    await skipTyping();
    expect(getTodayNpcMission).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(close.en)).toBeNull();
    expect(screen.getByText("Hello. Please, go ahead.")).toBeOnTheScreen();
  });

  test("라룹이 찬스가 409면 서버의 안내를 보이고, 날짜가 바뀐 새 세션은 인사 없이 그날 오프닝으로 시작한다", async () => {
    const tomorrow: NpcMissionSession = { ...mission, sessionId: mission.sessionId + 100, friendship: friend(4) };
    jest.mocked(getTodayNpcMission).mockResolvedValueOnce(visited).mockResolvedValueOnce(visited).mockResolvedValue(tomorrow);
    jest.mocked(requestNpcLaroopChance).mockRejectedValueOnce(conflict("대화가 바뀌었어요. 대화를 다시 열어 주세요."));
    jest.mocked(replyNpcMission).mockResolvedValue({ session: replied(tomorrow), loopReward: null });
    await render(sheet());
    await skipTyping();
    await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
    await fireEvent.press(screen.getByRole("button", { name: "라룹이 찬스" }));
    await fireEvent.press(screen.getByRole("button", { name: "귀띔 받기" }));
    // 같은 세션이면 안내가 남고, 인사도 그대로다
    expect(screen.getByText("대화가 바뀌었어요. 대화를 다시 열어 주세요.")).toBeOnTheScreen();
    expect(within(screen.getByTestId("npc-mission-compose-brief")).getByText(close.en)).toBeOnTheScreen();
    // 자정을 넘겨 다음 409·새로고침이 새 세션을 받으면 그날의 첫 대화로 본다
    jest.mocked(requestNpcLaroopChance).mockRejectedValueOnce(conflict("오늘의 대화가 새로 시작됐어요."));
    await fireEvent.press(screen.getByRole("button", { name: "귀띔 받기" }));
    const compose = within(screen.getByTestId("npc-mission-compose"));
    expect(compose.getByText(mission.openingEn)).toBeOnTheScreen();
    expect(compose.queryByText(close.en)).toBeNull();
    await fireEvent.changeText(input(), "Good morning!");
    await fireEvent.press(screen.getByRole("button", { name: "답장 보내기" }));
    expect(jest.mocked(replyNpcMission).mock.calls[0][2]).not.toHaveProperty("revisit");
    expect(jest.mocked(replyNpcMission).mock.calls[0][2]).toMatchObject({ sessionId: tomorrow.sessionId });
  });
});

function replied(session: NpcMissionSession): NpcMissionSession {
  return { ...session, turns: [...session.turns,
    { turnNo: 2, speaker: "USER", messageEn: "Good morning!", translationKo: null, tipKo: null, suggestedExpression: null, practicedExpression: null },
    { turnNo: 3, speaker: "NPC", messageEn: "Morning! Sleep well?", translationKo: "잘 잤어?", tipKo: null, suggestedExpression: null, practicedExpression: null }] };
}
