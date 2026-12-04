// 이웃 미션 대화창(NpcMissionSheet)의 NPC 말소리(2026-12-05): 오프닝·답장이 새로 보일 때 그 NPC의 말소리를 요청하고,
// 같은 대사는 다시 내지 않으며, 우정 팡파르가 울리는 턴은 건너뛰고, 답장 쓰기로 넘어가거나 시트를 닫으면 거둔다.
// 소리 재생 모듈(npc-voice)은 가짜로 두고 어떤 NPC·글로 부르는지, 언제 거두는지만 본다.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import NpcMissionSheet from "@/components/home/npc-mission-sheet";
import { cancelNpcVoice, playNpcDialogueVoice } from "@/lib/audio/npc-voice";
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
jest.mock("@/lib/audio/npc-voice", () => ({ playNpcDialogueVoice: jest.fn(), cancelNpcVoice: jest.fn() }));
jest.mock("@/lib/audio/sfx", () => ({
  ...jest.requireActual<typeof import("@/lib/audio/sfx")>("@/lib/audio/sfx"),
  playSfx: jest.fn(), playFriendshipFanfareSfx: jest.fn()
}));

const props = { onBalance: jest.fn(), onReaction: jest.fn(), onClose: jest.fn() };
const sheet = (npcId: NeighborId = "oliver", userId: number | null = 7) => <NpcMissionSheet {...props} npcId={npcId} userId={userId} />;
const voice = jest.mocked(playNpcDialogueVoice);
let cancels: jest.Mock[] = [];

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
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.mocked(getTodayNpcMission).mockReset().mockResolvedValue(mission);
  jest.mocked(replyNpcMission).mockReset();
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(saveExpression).mockReset();
  cancels = [];
  voice.mockReset().mockImplementation(() => {
    const cancel = jest.fn();
    cancels.push(cancel);
    return cancel;
  });
});
afterEach(() => jest.restoreAllMocks());

test("오프닝 대사가 보이면 그 NPC의 말소리를 한 번 요청한다", async () => {
  await render(sheet("oliver"));
  expect(voice.mock.calls).toEqual([["oliver", mission.turns[0].messageEn]]);
});

test("헤이즐 대화는 헤이즐의 말소리를 요청한다", async () => {
  await render(sheet("hazel"));
  expect(voice.mock.calls).toEqual([["hazel", mission.turns[0].messageEn]]);
});

test("손님(로그인 전)은 NPC 대사가 없으니 말소리도 없다", async () => {
  await render(sheet("oliver", null));
  expect(voice).not.toHaveBeenCalled();
});

test("답장을 보내 새 NPC 대사가 오면 그 대사로 다시 요청한다", async () => {
  jest.mocked(replyNpcMission).mockResolvedValueOnce(firstClear);
  await render(sheet());
  await sendReply("It is for my friend.");
  expect(voice.mock.calls).toEqual([
    ["oliver", mission.turns[0].messageEn],
    ["oliver", cleared.turns[2].messageEn]
  ]);
  expect(playFriendshipFanfareSfx).not.toHaveBeenCalled();
});

test("대화 내역·답장 쓰기로 넘어가면 예약한 구절을 거두고, 대화로 돌아와도 같은 대사는 다시 내지 않는다", async () => {
  await render(sheet());
  await skipTyping();
  expect(voice).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole("button", { name: "대화 내역" }));
  expect(cancels[0]).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole("button", { name: "돌아가기" }));
  expect(voice).toHaveBeenCalledTimes(1);
  await openComposer();
  expect(voice).toHaveBeenCalledTimes(1);
});

test("우정 팡파르가 울리는 턴(에피소드 완주·우정 레벨업)은 NPC 말소리를 건너뛰고, 그다음 턴은 다시 낸다", async () => {
  const lastTurns = episodeFinale.session.turns;
  const nextSession = {
    ...episodeFinale.session,
    turns: [...lastTurns,
      { ...lastTurns[1], turnNo: 4, messageEn: "See you tomorrow, then.", practicedExpression: null },
      { ...lastTurns[2], turnNo: 5, messageEn: "Sure, see you soon!" }]
  };
  jest.mocked(replyNpcMission).mockResolvedValueOnce(episodeFinale).mockResolvedValueOnce({ session: nextSession, loopReward: null });
  await render(sheet());
  expect(voice).toHaveBeenCalledTimes(1);
  await sendReply("I want to keep in touch.");
  expect(playFriendshipFanfareSfx).toHaveBeenCalledTimes(1);
  // 팡파르 턴: 새 대사가 보이지만 말소리는 요청하지 않는다
  expect(screen.getByText(episodeFinale.session.turns[2].messageEn)).toBeOnTheScreen();
  expect(voice).toHaveBeenCalledTimes(1);
  // 다음 답장(팡파르 없음)의 NPC 대사는 다시 말소리를 요청한다
  await sendReply("Thanks!");
  expect(voice).toHaveBeenCalledTimes(2);
  expect(voice).toHaveBeenLastCalledWith("oliver", "Sure, see you soon!");
  expect(playFriendshipFanfareSfx).toHaveBeenCalledTimes(1);
});

test("시트를 닫으면(언마운트) 말소리를 거둔다", async () => {
  const view = await render(sheet());
  jest.mocked(cancelNpcVoice).mockClear();
  await view.unmount();
  expect(cancelNpcVoice).toHaveBeenCalled();
  expect(cancels[0]).toHaveBeenCalled();
});
