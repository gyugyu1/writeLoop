// 이웃의 서운함·냉랭함(마이너스 기분)과 화해 UX(2026-12-09, Phase 2): 사과 전용 재방문, 선물 거절, 서버 오프닝 우선, 밝은 반응 없음.
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import NpcMissionSheet from "@/components/home/npc-mission-sheet";
import { ApiError } from "@/lib/api/http";
import { getNpcGiftCandidates, getSavedExpressions, getTodayNpcMission, replyNpcMission, submitNpcGift } from "@/lib/api";
import { NPC_REUNION_LINES, NPC_REVISIT_LINES, resetNpcRevisitCounters } from "@/lib/npc-revisit-lines";
import type { NpcMissionReplyResponse, NpcMissionSession } from "@/lib/types";
import { friendshipOf, mission as baseMission } from "../__fixtures__/npc-mission";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  ApiError: jest.requireActual("@/lib/api/http").ApiError, getTodayNpcMission: jest.fn(), replyNpcMission: jest.fn(),
  getNpcGiftCandidates: jest.fn(), submitNpcGift: jest.fn(),
  getSavedExpressions: jest.fn(), saveExpression: jest.fn()
}));

jest.mock("@/lib/audio/npc-voice", () => ({
  playNpcCharBlip: jest.fn(), cancelNpcVoice: jest.fn(), preloadNpcVoice: jest.fn(), isEmphasizedChar: jest.fn(() => false)
}));

const props = {
  npcId: "oliver" as const, onBalance: jest.fn(), onReaction: jest.fn(), onClose: jest.fn(), onSession: jest.fn(), onGiftHandoff: jest.fn(),
  onWardrobeChange: jest.fn(), onLayoutChange: jest.fn()
};
const sheet = () => <NpcMissionSheet {...props} userId={7} />;
const button = (name: string) => screen.getByRole("button", { name });
const queryButton = (name: string) => screen.queryByRole("button", { name });
const input = () => screen.getByLabelText("영어 답장");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 마이너스 기분의 어느 화면에도 기분 수치·게이지·경고 배지·단계명·진행 표시가 없다
const META = /(^|\s)-[12](\s|$)|게이지|경고|서운함 단계|냉랭 단계|Day \d|남은 횟수|[+＋]\s*\d|룹|우정\s*\+/;

const hint = { phraseEn: "I'm sorry about ___", meaningKo: "___해서 미안해" };
const turns = [
  { turnNo: 1, speaker: "NPC" as const, messageEn: "Who is the letter for?", translationKo: "누구에게 보내는 편지인가요?", tipKo: null, suggestedExpression: null, practicedExpression: null },
  { turnNo: 2, speaker: "USER" as const, messageEn: "You are boring.", translationKo: null, tipKo: null, suggestedExpression: null, practicedExpression: null },
  { turnNo: 3, speaker: "NPC" as const, messageEn: "I'd rather stop here.", translationKo: "여기까지 할게.", tipKo: null, suggestedExpression: null, practicedExpression: null }
];
const upset = (patch: Partial<NpcMissionSession> = {}): NpcMissionSession => ({
  ...baseMission, friendship: friendshipOf(3, "친한 이웃", 10, 15), turns, userTurnCount: 1, maxUserTurns: 4, conversationEnded: true,
  relationshipTone: "distant", relationshipImpressionKo: "인사를 받아도 먼저 자리를 떠요.",
  reconciliation: { only: true, openingEn: "Is there something you want to say to me?", openingKo: "나한테 할 말이 있니?", hints: [hint] }, ...patch
});
const repaired = (): NpcMissionReplyResponse => ({
  session: upset({
    reconciliation: undefined, relationshipTone: "reserved", conversationEnded: true,
    turns: [...turns, { turnNo: 4, speaker: "USER", messageEn: "I am sorry.", translationKo: null, tipKo: null, suggestedExpression: null, practicedExpression: null },
      { turnNo: 5, speaker: "NPC", messageEn: "Thank you for saying sorry. I'm still a little upset.", translationKo: "사과해 줘서 고마워. 아직 조금 속상해.", tipKo: null, suggestedExpression: null, practicedExpression: null }]
  }),
  loopReward: null, bonusReward: null
});

async function skipTyping() {
  for (let i = 0; i < 20; i += 1) {
    const panel = screen.queryByRole("button", { name: "대사 모두 보기" }) ?? screen.queryByRole("button", { name: "다음 대사" });
    if (!panel) return;
    await fireEvent.press(panel);
  }
}

beforeEach(() => {
  jest.clearAllMocks();
  resetNpcRevisitCounters();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.mocked(getTodayNpcMission).mockReset().mockResolvedValue(upset());
  jest.mocked(replyNpcMission).mockReset();
  jest.mocked(getNpcGiftCandidates).mockReset();
  jest.mocked(submitNpcGift).mockReset();
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
});
afterEach(() => jest.restoreAllMocks());

describe("사과 전용 재방문", () => {
  test("서버의 오프닝으로 시작하고 로컬 재회 인사·지난 내 말풍선·선물·수다는 보이지 않는다", async () => {
    await render(sheet());
    await skipTyping();
    expect(screen.getByText("Is there something you want to say to me?")).toBeOnTheScreen();
    for (const tier of Object.values(NPC_REUNION_LINES.oliver)) for (const line of tier) expect(screen.queryByText(line.en)).toBeNull();
    for (const tier of Object.values(NPC_REVISIT_LINES.oliver)) for (const line of tier) expect(screen.queryByText(line.en)).toBeNull();
    expect(screen.queryByText("나")).toBeNull();
    expect(screen.queryByText("I'd rather stop here.")).toBeNull();
    // 일반 대화가 끝났어도 답장 쓰기가 열려 있고, 선물·수다는 권하지 않는다
    expect(button("답장 쓰기")).toBeOnTheScreen();
    expect(button("대화 내역")).toBeOnTheScreen();
    expect(queryButton("선물 건네기")).toBeNull();
    expect(queryButton("가볍게 수다 떨기")).toBeNull();
    expect(queryButton("잘 가!")).toBeNull();
    expect(screen.queryByText(META)).toBeNull();
  });

  test("표현 힌트는 접혀 있고, 열어 보아도 입력칸에 들어가거나 전송되지 않는다", async () => {
    jest.mocked(getTodayNpcMission).mockResolvedValue(upset({ targetExpressions: [hint.phraseEn] }));
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("답장 쓰기"));
    expect(screen.getByText("Is there something you want to say to me?")).toBeOnTheScreen();
    expect(screen.queryByText(hint.phraseEn)).toBeNull();
    await fireEvent.press(button("표현 힌트 펼치기"));
    const chip = button(hint.phraseEn);
    await fireEvent.press(chip);
    expect(screen.getByText(hint.meaningKo)).toBeOnTheScreen();
    expect(screen.queryByText("저장한 표현")).toBeNull();
    expect(input().props.value).toBe("");
    expect(replyNpcMission).not.toHaveBeenCalled();
  });

  test("mode repair와 sessionId·UUID requestId로 보내고, 실패 뒤 같은 입력의 재시도는 같은 키를 쓴다", async () => {
    jest.mocked(replyNpcMission).mockRejectedValueOnce(new ApiError("오류", 500)).mockResolvedValueOnce(repaired());
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("답장 쓰기"));
    await fireEvent.changeText(input(), "I am sorry.");
    await fireEvent.press(button("답장 보내기"));
    await screen.findByText("답장을 받지 못했어요. 다시 보내 주세요.");
    await fireEvent.press(button("다시 보내기"));
    await skipTyping();
    expect(replyNpcMission).toHaveBeenCalledTimes(2);
    const [first, second] = jest.mocked(replyNpcMission).mock.calls;
    expect(first.slice(0, 2)).toEqual(["oliver", "I am sorry."]);
    expect(first[2]).toEqual({ sessionId: 12, reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [], revealedHintIds: [] }, requestId: expect.stringMatching(UUID), mode: "repair" });
    expect(second[2]).toEqual(first[2]);
  });

  test("입력을 고쳐 다시 보내면 새 requestId를 쓴다", async () => {
    jest.mocked(replyNpcMission).mockRejectedValueOnce(new ApiError("오류", 500)).mockResolvedValueOnce(repaired());
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("답장 쓰기"));
    await fireEvent.changeText(input(), "I am sorry.");
    await fireEvent.press(button("답장 보내기"));
    await screen.findByText("답장을 받지 못했어요. 다시 보내 주세요.");
    await fireEvent.changeText(input(), "I'm really sorry.");
    await fireEvent.press(button("다시 보내기"));
    const [first, second] = jest.mocked(replyNpcMission).mock.calls;
    expect(second[2]?.requestId).toMatch(UUID);
    expect(second[2]?.requestId).not.toBe(first[2]?.requestId);
  });

  test("답장을 받으면 한 번에 끝나 작별로 닫히고, 보상·밝은 반응·토스트 없이 Talk만 한다", async () => {
    jest.mocked(replyNpcMission).mockResolvedValue(repaired());
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("답장 쓰기"));
    await fireEvent.changeText(input(), "I am sorry.");
    await fireEvent.press(button("답장 보내기"));
    await skipTyping();
    expect(await screen.findByText("Thank you for saying sorry. I'm still a little upset.")).toBeOnTheScreen();
    expect(props.onReaction).toHaveBeenCalledTimes(1);
    expect(props.onReaction).toHaveBeenCalledWith("Talk");
    expect(props.onBalance).not.toHaveBeenCalled();
    expect(queryButton("답장 쓰기")).toBeNull();
    expect(button("대화 내역")).toBeOnTheScreen();
    expect(button("잘 가!")).toBeOnTheScreen();
    expect(screen.queryByText(META)).toBeNull();
  });
});

describe("일반 방문의 마이너스 기분", () => {
  test("다시 열면 로컬의 다정한 인사 대신 서버의 현재 기분 오프닝을 말한다", async () => {
    jest.mocked(getTodayNpcMission).mockResolvedValue(upset({
      relationshipTone: "reserved", conversationEnded: false, userTurnCount: 1, maxUserTurns: 4,
      reconciliation: { only: false, openingEn: "Hello. Please, go ahead.", openingKo: "안녕. 말해 봐.", hints: [hint] }
    }));
    await render(sheet());
    await skipTyping();
    expect(screen.getByText("Hello. Please, go ahead.")).toBeOnTheScreen();
    for (const tier of Object.values(NPC_REVISIT_LINES.oliver)) for (const line of tier) expect(screen.queryByText(line.en)).toBeNull();
    expect(screen.queryByText("나")).toBeNull();
    // 일반 답장 쓰기는 평소처럼 열려 있고 사과용 표현 힌트도 접힌 채 있다
    await fireEvent.press(button("답장 쓰기"));
    expect(button("표현 힌트 펼치기")).toBeOnTheScreen();
    expect(screen.queryByText(hint.phraseEn)).toBeNull();
  });

  test("서버가 사과 힌트를 suggestedPhrases에도 함께 실어도 사과·일반 표현이 접힌 '표현 힌트' 토글 하나에 겹치지 않고 함께 보인다", async () => {
    jest.mocked(getTodayNpcMission).mockResolvedValue(upset({
      // 아직 답장하기 전이라 재방문이 아니어서 일반 표현 칩이 그대로 있다
      relationshipTone: "reserved", conversationEnded: false, turns: [turns[0]], userTurnCount: 0, maxUserTurns: 4,
      suggestedPhrases: ["It is for my friend.", hint.phraseEn, "I didn't mean to ___"],
      targetExpressions: [hint.phraseEn, "right away"],
      reconciliation: { only: false, openingEn: "Hello. Please, go ahead.", openingKo: "안녕. 말해 봐.", hints: [hint, { phraseEn: "I didn't mean to ___", meaningKo: "___하려던 건 아니야" }] }
    }));
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("답장 쓰기"));
    // 사과 힌트와 일반 표현이 '표현 힌트' 토글 하나에 접혀 있고, 펼치기 전에는 어느 표현도 보이지 않는다(2026-12-11 일반 표현도 기본 접힘)
    expect(screen.getAllByRole("button", { name: "표현 힌트 펼치기" })).toHaveLength(1);
    expect(screen.queryByTestId("npc-apology-hints")).toBeNull();
    expect(screen.queryByText(hint.phraseEn)).toBeNull();
    expect(screen.queryByText("I didn't mean to ___")).toBeNull();
    await fireEvent.press(within(screen.getByTestId("npc-compose-hints")).getByRole("button", { name: "표현 힌트 펼치기" }));
    // 펼치면 사과 힌트와 일반 표현이 한 레일에 함께 있고, 겹친 사과 힌트는 한 번만 보인다
    const rail = within(screen.getByTestId("npc-phrase-strip"));
    expect(rail.getByLabelText("It is for my friend.")).toBeOnTheScreen();
    expect(rail.getAllByText(hint.phraseEn)).toHaveLength(1);
    expect(rail.getAllByText("I didn't mean to ___")).toHaveLength(1);
    await fireEvent.press(button(hint.phraseEn));
    expect(screen.getAllByText(hint.meaningKo)).toHaveLength(1);
    expect(screen.queryByText("저장한 표현")).toBeNull();
    await fireEvent.press(button("right away"));
    expect(screen.getByText("저장한 표현")).toBeOnTheScreen();
    // 뜻 말풍선을 연 채 접었다 다시 펼치면 이전 말풍선은 닫혀 있다
    await fireEvent.press(button("표현 힌트 접기"));
    await fireEvent.press(button("표현 힌트 펼치기"));
    expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
    expect(screen.queryByText(hint.meaningKo)).toBeNull();
  });

  test("강제 작별 직후에는 답장 쓰기가 닫혀도 접힌 사과 표현 힌트를 열어 읽을 수 있다", async () => {
    const opener = [turns[0]];
    jest.mocked(getTodayNpcMission).mockResolvedValue({
      ...baseMission, friendship: friendshipOf(3, "친한 이웃", 10, 15), turns: opener, userTurnCount: 0, maxUserTurns: 4
    });
    // 무례한 답장 뒤 강제 작별: 일반 대화가 끝나(conversationEnded) 답장 쓰기가 닫히고, 서버가 사과 기본 힌트를 함께 준다
    jest.mocked(replyNpcMission).mockResolvedValue({
      session: upset({
        relationshipTone: "distant", conversationEnded: true, userTurnCount: 1, maxUserTurns: 4,
        reconciliation: { only: false, openingEn: "", openingKo: "", hints: [hint] }
      }), loopReward: null, bonusReward: null
    });
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("답장 쓰기"));
    await fireEvent.changeText(input(), "You are boring.");
    await fireEvent.press(button("답장 보내기"));
    await skipTyping();
    expect(await screen.findByText("I'd rather stop here.")).toBeOnTheScreen();
    expect(queryButton("답장 쓰기")).toBeNull();
    expect(button("잘 가!")).toBeOnTheScreen();
    // 힌트는 접혀 있다가 열면 읽을 수 있고, 눌러도 전송되지 않는다
    expect(screen.queryByText(hint.phraseEn)).toBeNull();
    await fireEvent.press(button("표현 힌트 펼치기"));
    await fireEvent.press(button(hint.phraseEn));
    expect(screen.getByText(hint.meaningKo)).toBeOnTheScreen();
    expect(replyNpcMission).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(META)).toBeNull();
  });

  test("일반 답장에는 requestId와 sessionId를 보내고 mode는 보내지 않는다", async () => {
    jest.mocked(getTodayNpcMission).mockResolvedValue({ ...baseMission, friendship: friendshipOf(2, "인사하는 사이", 4, 8) });
    jest.mocked(replyNpcMission).mockResolvedValue({ session: { ...baseMission, friendship: friendshipOf(2, "인사하는 사이", 4, 8) }, loopReward: null, bonusReward: null });
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("답장 쓰기"));
    await fireEvent.changeText(input(), "It is for my friend.");
    await fireEvent.press(button("답장 보내기"));
    expect(replyNpcMission).toHaveBeenCalledWith("oliver", "It is for my friend.", { sessionId: 12, reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [], revealedHintIds: [] }, requestId: expect.stringMatching(UUID) });
  });
});

describe("선물 거절", () => {
  const declined = new ApiError("그건 네가 갖고 있어. 아까 한 말이 마음에 남았어.", 422, "NPC_GIFT_DECLINED", {
    replyEn: "Keep it for now. What you said stayed with me.", replyKo: "그건 네가 갖고 있어. 아까 한 말이 마음에 남았어."
  });
  const cap = { kind: "wearable" as const, itemType: "capOrange", itemId: "capOrange", nameKo: "주황 야구모자" };

  test("거절 대사를 보이고 전달 연출·잔액·옷장 변경 없이, 선물 기회도 그대로 둔다", async () => {
    jest.mocked(getTodayNpcMission).mockResolvedValue(upset({
      relationshipTone: "reserved", conversationEnded: false, reconciliation: { only: false, openingEn: "Hello.", openingKo: "안녕.", hints: [hint] }
    }));
    jest.mocked(getNpcGiftCandidates).mockResolvedValue({ giftGivenToday: false, candidates: [cap] });
    jest.mocked(submitNpcGift).mockRejectedValue(declined);
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("선물 건네기"));
    await fireEvent.press(await screen.findByRole("button", { name: "주황 야구모자" }));
    await fireEvent.press(button("건네기"));
    await skipTyping();
    expect(await screen.findByText("Keep it for now. What you said stayed with me.")).toBeOnTheScreen();
    expect(props.onGiftHandoff).not.toHaveBeenCalled();
    expect(props.onBalance).not.toHaveBeenCalled();
    expect(props.onWardrobeChange).not.toHaveBeenCalled();
    expect(props.onLayoutChange).not.toHaveBeenCalled();
    expect(props.onReaction).toHaveBeenCalledTimes(1);
    expect(props.onReaction).toHaveBeenCalledWith("Talk");
    expect(screen.queryByText("감사", { exact: false })).toBeNull();
    // 선물을 건넨 것으로 처리하지 않는다: 선택지에 계속 있다
    expect(button("선물 건네기")).toBeOnTheScreen();
    expect(screen.queryByText(META)).toBeNull();
  });
});
