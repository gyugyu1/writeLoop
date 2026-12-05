// 이웃 미션 대화창(NpcMissionSheet)의 NPC 글자별 '다다다다' 블립(2026-12-05): NPC 대사가 한 글자씩 찍힐 때마다 그 NPC의 블립을 요청하고,
// 눌러서 한 번에 보이면 소리를 멈추며, 이미 다 친 대사를 다시 칠 때는 내지 않고, 우정 팡파르가 울리는 턴은 건너뛰고, 화면 전환·시트 닫기에 거둔다.
// 소리 재생 모듈(npc-voice)은 가짜로 두고 어떤 NPC·글자·강조로 부르는지, 언제 거두는지만 본다.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import NpcMissionSheet from "@/components/home/npc-mission-sheet";
import { TYPE_CHAR_MS, TYPE_SENTENCE_PAUSE_MS } from "@/components/dialogue/typewriter";
import { cancelNpcVoice, playNpcCharBlip, preloadNpcVoice } from "@/lib/audio/npc-voice";
import { playFriendshipFanfareSfx } from "@/lib/audio/sfx";
import { getSavedExpressions, getTodayNpcMission, replyNpcMission, saveExpression } from "@/lib/api";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import { cleared, episodeFinale, firstClear, mission } from "../__fixtures__/npc-mission";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  ApiError: jest.requireActual("@/lib/api/http").ApiError, getTodayNpcMission: jest.fn(), replyNpcMission: jest.fn(),
  getSavedExpressions: jest.fn(), saveExpression: jest.fn()
}));
jest.mock("@/lib/audio/npc-voice", () => ({
  ...jest.requireActual<typeof import("@/lib/audio/npc-voice")>("@/lib/audio/npc-voice"),
  playNpcCharBlip: jest.fn(), cancelNpcVoice: jest.fn(), preloadNpcVoice: jest.fn()
}));
jest.mock("@/lib/audio/sfx", () => ({
  ...jest.requireActual<typeof import("@/lib/audio/sfx")>("@/lib/audio/sfx"),
  playSfx: jest.fn(), playFriendshipFanfareSfx: jest.fn()
}));

const props = { onBalance: jest.fn(), onReaction: jest.fn(), onClose: jest.fn() };
const sheet = (npcId: NeighborId = "oliver", userId: number | null = 7) => <NpcMissionSheet {...props} npcId={npcId} userId={userId} />;
const blip = jest.mocked(playNpcCharBlip);
const OPENING = mission.turns[0].messageEn; // "Who is the letter for?"
const typed = () => blip.mock.calls.map(([, char]) => char).join("");

/** 타자기를 ms만큼 진행한다(글자마다 다음 타이머를 다시 그린 뒤 걸므로 잘게 나눠 진행한다). */
async function typeFor(ms: number) {
  for (let t = 0; t < ms; t += 10) {
    await act(async () => {
      jest.advanceTimersByTime(10);
    });
  }
}
/** 다 쳐질 때까지 진행한다(문장 끝 쉼 포함). */
async function typeAll() {
  await typeFor(((TYPE_CHAR_MS + TYPE_SENTENCE_PAUSE_MS) * 3) + TYPE_CHAR_MS * 80);
}
async function skipTyping() {
  const panel = screen.queryByRole("button", { name: "대사 모두 보기" });
  if (panel) await fireEvent.press(panel);
}
async function openComposer() {
  await skipTyping();
  if (!screen.queryByLabelText("영어 답장")) await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
}
async function sendReply(text: string) {
  await openComposer();
  await fireEvent.changeText(screen.getByLabelText("영어 답장"), text);
  await fireEvent.press(screen.getByRole("button", { name: "답장 보내기" }));
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.mocked(getTodayNpcMission).mockReset().mockResolvedValue(mission);
  jest.mocked(replyNpcMission).mockReset();
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(saveExpression).mockReset();
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test("오프닝 대사는 한 글자씩 찍히고, 글자마다 그 NPC의 블립을 요청한다(공백·문장부호 거름은 npc-voice가 한다)", async () => {
  await render(sheet("oliver"));
  expect(blip).not.toHaveBeenCalled();
  await typeFor(TYPE_CHAR_MS);
  expect(blip.mock.calls).toEqual([["oliver", "W", false]]);
  await typeFor(TYPE_CHAR_MS * 2);
  expect(typed()).toBe("Who");
  await typeAll();
  // 글자마다 한 번씩, 순서대로(공백·물음표 포함 전부 부른다), ? 앞 글자와 ?가 강조
  expect(typed()).toBe(OPENING);
  expect(blip.mock.calls.every(([npc]) => npc === "oliver")).toBe(true);
  expect(blip.mock.calls.filter(([, , emphasized]) => emphasized).map(([, char]) => char)).toEqual(["r", "?"]);
});

test("대화창이 열릴 때 그 이웃의 블립 플레이어를 미리 만든다(첫 글자부터 바로 울리게)", async () => {
  await render(sheet("hazel"));
  expect(preloadNpcVoice).toHaveBeenCalledWith("hazel");
  expect(blip).not.toHaveBeenCalled();
});

test("헤이즐 대화는 헤이즐의 블립을 요청한다", async () => {
  await render(sheet("hazel"));
  await typeFor(TYPE_CHAR_MS);
  expect(blip.mock.calls).toEqual([["hazel", "W", false]]);
});

test("손님(로그인 전)은 NPC 대사가 없으니 블립도 없다", async () => {
  await render(sheet("oliver", null));
  await typeAll();
  expect(blip).not.toHaveBeenCalled();
});

test("타이핑 중에 대화창을 누르면 그 페이지가 바로 다 보이고 소리를 바로 멈추며, 더는 블립을 요청하지 않는다", async () => {
  await render(sheet());
  await typeFor(TYPE_CHAR_MS * 3);
  expect(typed()).toBe("Who");
  jest.mocked(cancelNpcVoice).mockClear();
  await skipTyping();
  expect(screen.getByText(OPENING)).toBeOnTheScreen();
  expect(cancelNpcVoice).toHaveBeenCalled();
  await typeAll();
  expect(typed()).toBe("Who");
});

test("다 친 뒤 누르거나(다음 페이지가 없다) 대화·답장 쓰기를 오가도 같은 대사를 다시 치며 소리를 내지 않는다", async () => {
  await render(sheet());
  await typeAll();
  const count = blip.mock.calls.length;
  expect(count).toBe(OPENING.length);
  await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
  await fireEvent.press(screen.getByRole("button", { name: "돌아가기" }));
  await typeAll();
  expect(blip).toHaveBeenCalledTimes(count);
});

test("화면이 바뀌면(답장 쓰기·대화 내역) 켜진 소리를 거두고, 시트를 닫으면(언마운트) 거둔다", async () => {
  const view = await render(sheet());
  await typeAll();
  jest.mocked(cancelNpcVoice).mockClear();
  await fireEvent.press(screen.getByRole("button", { name: "대화 내역" }));
  expect(cancelNpcVoice).toHaveBeenCalled();
  jest.mocked(cancelNpcVoice).mockClear();
  await view.unmount();
  expect(cancelNpcVoice).toHaveBeenCalled();
});

test("답장을 보내 새 NPC 대사가 오면 그 대사도 글자마다 블립을 요청한다", async () => {
  jest.mocked(replyNpcMission).mockResolvedValueOnce(firstClear);
  await render(sheet());
  await typeAll();
  blip.mockClear();
  await sendReply("It is for my friend.");
  await typeAll();
  expect(typed()).toBe(cleared.turns[2].messageEn); // "I'll deliver it!"
  expect(blip.mock.calls.filter(([, , emphasized]) => emphasized).map(([, char]) => char)).toEqual(["t", "!"]);
  expect(playFriendshipFanfareSfx).not.toHaveBeenCalled();
});

test("우정 팡파르가 울리는 턴(에피소드 완주·우정 레벨업)은 블립을 건너뛰고, 그다음 턴은 다시 낸다", async () => {
  const lastTurns = episodeFinale.session.turns;
  const nextSession = {
    ...episodeFinale.session,
    turns: [...lastTurns,
      { ...lastTurns[1], turnNo: 4, messageEn: "See you tomorrow, then.", practicedExpression: null },
      { ...lastTurns[2], turnNo: 5, messageEn: "Sure, see you soon!" }]
  };
  jest.mocked(replyNpcMission).mockResolvedValueOnce(episodeFinale).mockResolvedValueOnce({ session: nextSession, loopReward: null });
  await render(sheet());
  await typeAll();
  blip.mockClear();
  await sendReply("I want to keep in touch.");
  expect(playFriendshipFanfareSfx).toHaveBeenCalledTimes(1);
  // 팡파르 턴: 새 대사가 찍히지만 블립은 요청하지 않는다(눌러서 넘겨도 마찬가지)
  await typeFor(TYPE_CHAR_MS * 6);
  expect(blip).not.toHaveBeenCalled();
  await typeAll();
  expect(screen.getByText(episodeFinale.session.turns[2].messageEn)).toBeOnTheScreen();
  expect(blip).not.toHaveBeenCalled();
  // 다음 답장(팡파르 없음)의 NPC 대사는 다시 블립을 요청한다
  await sendReply("Thanks!");
  await typeAll();
  expect(typed()).toBe("Sure, see you soon!");
  expect(playFriendshipFanfareSfx).toHaveBeenCalledTimes(1);
});

test.each(["milo", "luna", "kyle"] as const)("마을 야외에서 산책 중인 %s에게 말을 걸어 연 대화창도 그 이웃의 블립을 요청한다(npcId로 고른다)", async (npcId) => {
  await render(sheet(npcId));
  expect(preloadNpcVoice).toHaveBeenCalledWith(npcId);
  await typeFor(TYPE_CHAR_MS);
  expect(blip.mock.calls).toEqual([[npcId, "W", false]]);
});
