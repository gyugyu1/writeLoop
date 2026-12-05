import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { COIN_LAND_MS, COUNT_UP_MS } from "@/components/loop-card/loop-coin-flight";
import NpcMissionSheet from "@/components/home/npc-mission-sheet";
import { playFriendshipFanfareSfx } from "@/lib/audio/sfx";
import { getSavedExpressions, getTodayNpcMission, replyNpcMission } from "@/lib/api";
import type { NpcMissionReplyResponse } from "@/lib/types";
import { cleared, episodeDay, episodeFinale, firstClear, friendshipOf, mission, multiLevelUp, rewardOf } from "../__fixtures__/npc-mission";

jest.mock("@/lib/audio/sfx", () => ({ playSfx: jest.fn(), playFriendshipFanfareSfx: jest.fn() }));
// 이 파일은 우정 화면을 본다. NPC 말소리(2026-12-05)는 npc-mission-sheet-voice.test.tsx가 본다
jest.mock("@/lib/audio/npc-voice", () => ({ playNpcCharBlip: jest.fn(), cancelNpcVoice: jest.fn(), preloadNpcVoice: jest.fn(), isEmphasizedChar: jest.fn(() => false) }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  ApiError: jest.requireActual("@/lib/api/http").ApiError, getTodayNpcMission: jest.fn(), replyNpcMission: jest.fn(),
  getSavedExpressions: jest.fn(), saveExpression: jest.fn()
}));

const props = { npcId: "oliver" as const, onBalance: jest.fn(), onReaction: jest.fn(), onClose: jest.fn() };
const sheet = () => <NpcMissionSheet {...props} userId={7} />;
/** NPC 대사가 한 글자씩 나오는 중이면 눌러 바로 다 보이고, 다음 페이지가 남았으면 마지막 페이지까지 넘긴다(선택지 말풍선이 뜬다) */
async function skipTyping() {
  for (let i = 0; i < 20; i += 1) {
    const panel = screen.queryByRole("button", { name: "대사 모두 보기" }) ?? screen.queryByRole("button", { name: "다음 대사" });
    if (!panel) return;
    await fireEvent.press(panel);
  }
}
/** 대화창 오른쪽 위 선택지 말풍선의 '답장 쓰기'로 답장 쓰기를 연 뒤 쓴다(보내면 대화로 돌아간다) */
const typeReply = async (text: string) => {
  await skipTyping();
  if (!screen.queryByLabelText("영어 답장")) await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
  await fireEvent.changeText(screen.getByLabelText("영어 답장"), text);
};
const send = () => fireEvent.press(screen.getByRole("button", { name: "답장 보내기" }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.mocked(getTodayNpcMission).mockReset().mockResolvedValue(mission);
  jest.mocked(replyNpcMission).mockReset();
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
});
afterEach(() => jest.restoreAllMocks());

// 2026-12-05: NPC 대화창은 오직 대화만 보인다. 우정 게이지·에피소드·보상 표시는 대화창에 없고(마을 이웃 수첩에서 본다),
// 보상·우정 처리(잔액 갱신·팡파르·축하 배너)는 그대로다.
test("우정 레벨·게이지는 대화창에 보이지 않고 영어 대사만 보인다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, friendship: friendshipOf(2, "인사하는 사이", 4, 8) });
  await render(sheet());
  expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
  expect(screen.queryByText("Lv.2 인사하는 사이")).toBeNull();
  expect(screen.queryByText("4 / 8")).toBeNull();
  expect(screen.queryByLabelText(/^우정 Lv\./)).toBeNull();
  expect(screen.queryByTestId("npc-friendship-gauge")).toBeNull();
  expect(screen.queryByTestId("npc-friendship-gauge-fill")).toBeNull();
});

test("Lv.5도 게이지·MAX를 대화창에 그리지 않고 옛 응답(우정 없음)도 같다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, friendship: friendshipOf(5, "베스트 프렌드", 31, null) });
  const view = await render(sheet());
  expect(screen.queryByText("Lv.5 베스트 프렌드")).toBeNull();
  expect(screen.queryByText("MAX")).toBeNull();
  expect(screen.queryByTestId("npc-friendship-gauge-fill")).toBeNull();
  await view.unmount();
  jest.mocked(getTodayNpcMission).mockResolvedValue(mission);
  await render(sheet());
  expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
  expect(screen.queryByTestId("npc-friendship-gauge")).toBeNull();
  expect(screen.queryByText(/Day \d\/3/)).toBeNull();
});

test.each([1, 2, 3] as const)("에피소드 Day %i이어도 대화창에 에피소드 제목·Day·예고·안내를 두지 않는다", async (day) => {
  jest.mocked(getTodayNpcMission).mockResolvedValue(episodeDay(day));
  await render(sheet());
  expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
  expect(screen.queryByText("📖 잃어버린 편지")).toBeNull();
  expect(screen.queryByText(/Day \d\/3/)).toBeNull();
  expect(screen.queryByText("내일은 편지 속 비밀이 밝혀져요.")).toBeNull();
  expect(screen.queryByText("오늘 미션을 마치면 다음 이야기가 이어져요.")).toBeNull();
  expect(screen.queryByText("에피소드 완주!")).toBeNull();
});

test("Day 1·2를 클리어해도 대화창에 다음 이야기 예고 카드는 없고 축하 배너·잔액 갱신은 그대로다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue(episodeDay(1));
  jest.mocked(replyNpcMission).mockResolvedValue({
    session: episodeDay(1, { ...cleared, missionKey: "x", friendship: friendshipOf(2, "인사하는 사이", 5, 8, 1) }),
    loopReward: rewardOf("npcMission", 20, 85), bonusReward: null, episodeReward: null, milestoneRewards: []
  });
  await render(sheet());
  await typeReply("It is for my friend.");
  await send();
  expect(screen.queryByText("내일은 편지 속 비밀이 밝혀져요.")).toBeNull();
  expect(screen.queryByText(/다음 이야기 예고/)).toBeNull();
  expect(screen.getByText("+20룹 적립!")).toBeOnTheScreen();
  expect(screen.getByText("우정 +1")).toBeOnTheScreen();
  expect(screen.queryByText("5 / 8")).toBeNull();
  expect(props.onBalance).toHaveBeenCalledWith(85);
});

test("Day 3 today 재진입에서는 축하 배너를 띄우지 않고 Day·완주 배지도 두지 않는다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue(episodeFinale.session);
  await render(sheet());
  expect(screen.queryByText("Day 3/3")).toBeNull();
  expect(screen.queryByText("에피소드 완주!")).toBeNull();
  expect(screen.queryByText(/다음 이야기 예고/)).toBeNull();
  expect(screen.queryByText(/총 \+/)).toBeNull();
  expect(props.onBalance).not.toHaveBeenCalled();
  expect(props.onReaction).not.toHaveBeenCalled();
});

test("기본 20·실전 10·완주 30·레벨업 50을 한 답장에서 받으면 배너 하나에 내역을 모두 보이고 잔액은 한 번만 갱신한다", async () => {
  jest.useFakeTimers();
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  let finish!: (value: NpcMissionReplyResponse) => void;
  jest.mocked(getTodayNpcMission).mockResolvedValue(episodeDay(3, { personalized: true, targetExpressions: ["keep in touch"] }));
  jest.mocked(replyNpcMission).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  try {
    await render(sheet());
    await typeReply("I want to keep in touch.");
    await send();
    await act(async () => finish(episodeFinale));
    // 축하 배너는 바로 뜨고, 대화창에는 배지를 두지 않는다
    expect(screen.getByText("에피소드 완주 · 우정 레벨업! 총 +110룹")).toBeOnTheScreen();
    await skipTyping();
    for (const line of ["기본 미션 +20룹", "실전 활용 +10룹", "에피소드 완주 +30룹", "우정 Lv.3 단골 말벗 +50룹", "우정 +4"]) {
      expect(screen.getAllByText(line)).toHaveLength(1);
    }
    expect(screen.getByLabelText("90룹 있어요")).toBeOnTheScreen();
    expect(screen.queryByText("Lv.3 단골 말벗")).toBeNull();
    expect(screen.queryByText("8 / 15")).toBeNull();
    expect(screen.queryByText("에피소드 완주!")).toBeNull();
    await act(async () => { jest.advanceTimersByTime(COIN_LAND_MS + COUNT_UP_MS); });
    expect(screen.getByLabelText("200룹 있어요")).toBeOnTheScreen();
    expect(props.onBalance).toHaveBeenCalledTimes(1);
    expect(props.onBalance).toHaveBeenCalledWith(200);
    expect(props.onReaction).toHaveBeenCalledTimes(1);
    expect(props.onReaction).toHaveBeenLastCalledWith("Surprised");
  } finally {
    await screen.unmount();
    jest.useRealTimers();
  }
});

test("다단계 레벨업은 레벨마다 한 줄씩 보이고 최종 잔액으로 한 번만 갱신한다", async () => {
  jest.mocked(replyNpcMission).mockResolvedValueOnce(multiLevelUp)
    .mockResolvedValueOnce({ session: { ...multiLevelUp.session, friendship: friendshipOf(3, "단골 말벗", 8, 15) }, loopReward: null, bonusReward: null, episodeReward: null, milestoneRewards: [] });
  await render(sheet());
  await typeReply("Hello!");
  await send();
  expect(screen.getByText("우정 레벨업! 총 +100룹")).toBeOnTheScreen();
  expect(screen.getByText("우정 Lv.2 인사하는 사이 +30룹")).toBeOnTheScreen();
  expect(screen.getByText("우정 Lv.3 단골 말벗 +50룹")).toBeOnTheScreen();
  expect(props.onBalance).toHaveBeenCalledTimes(1);
  expect(props.onBalance).toHaveBeenCalledWith(150);
  expect(props.onReaction).toHaveBeenLastCalledWith("Surprised");
  await typeReply("Thanks!");
  await send();
  expect(screen.queryByText(/우정 레벨업/)).toBeNull();
  expect(screen.queryByText("우정 Lv.2 인사하는 사이 +30룹")).toBeNull();
  expect(props.onBalance).toHaveBeenCalledTimes(1);
  expect(props.onReaction).toHaveBeenLastCalledWith("Talk");
});

test("옛 서버 응답(새 필드 없음)은 지금처럼 동작한다", async () => {
  jest.mocked(replyNpcMission).mockResolvedValue(firstClear);
  await render(sheet());
  await typeReply("It is for my friend.");
  await send();
  expect(screen.getByText("+20룹 적립!")).toBeOnTheScreen();
  expect(screen.queryByTestId("npc-friendship-gauge")).toBeNull();
  expect(props.onBalance).toHaveBeenCalledWith(85);
});

test("완주 보상만 이번 답장에 있어도(earned>0) 완주 잔액으로 갱신한다", async () => {
  jest.mocked(replyNpcMission).mockResolvedValue({
    session: episodeFinale.session, loopReward: rewardOf("npcMission", 0, 140), bonusReward: null,
    episodeReward: rewardOf("npcEpisode", 30, 170), milestoneRewards: []
  });
  await render(sheet());
  await typeReply("The end.");
  await send();
  expect(screen.getByText("에피소드 완주! 총 +30룹")).toBeOnTheScreen();
  expect(props.onBalance).toHaveBeenCalledWith(170);
});

test("우정 레벨업·에피소드 완주 답장에서만 팡파르를 한 번 울리고, 다음 답장이나 일반 적립에서는 울리지 않는다", async () => {
  jest.mocked(replyNpcMission).mockResolvedValueOnce(multiLevelUp).mockResolvedValueOnce(firstClear)
    .mockResolvedValueOnce(episodeFinale);
  await render(sheet());
  await typeReply("Hello!");
  await send();
  expect(playFriendshipFanfareSfx).toHaveBeenCalledTimes(1);
  await typeReply("Thanks!");
  await send();
  expect(playFriendshipFanfareSfx).toHaveBeenCalledTimes(1);
  await typeReply("The end.");
  await send();
  expect(playFriendshipFanfareSfx).toHaveBeenCalledTimes(2);
});
