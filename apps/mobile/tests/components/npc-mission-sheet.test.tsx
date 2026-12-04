import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo, DeviceEventEmitter } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COIN_LAND_MS, COUNT_UP_MS } from "@/components/loop-card/loop-coin-flight";
import { router } from "expo-router";
import NpcMissionSheet from "@/components/home/npc-mission-sheet";
import { ApiError, getSavedExpressions, getTodayNpcMission, replyNpcMission, saveExpression } from "@/lib/api";
import type { NpcMissionReplyResponse } from "@/lib/types";
import { cleared, episodeDay, firstClear, keepInTouch, mission, personalized, personalizedDoubleReward } from "../__fixtures__/npc-mission";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  ApiError: jest.requireActual("@/lib/api/http").ApiError, getTodayNpcMission: jest.fn(), replyNpcMission: jest.fn(),
  getSavedExpressions: jest.fn(), saveExpression: jest.fn()
}));

const props = { npcId: "oliver" as const, onBalance: jest.fn(), onReaction: jest.fn(), onClose: jest.fn() };
const sheet = (userId: number | null = 7) => <NpcMissionSheet {...props} userId={userId} />;
const input = () => screen.getByLabelText("영어 답장");
const send = () => fireEvent.press(screen.getByRole("button", { name: "답장 보내기" }));
const typeReply = (text: string) => fireEvent.changeText(input(), text);
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.mocked(getTodayNpcMission).mockReset().mockResolvedValue(mission);
  jest.mocked(replyNpcMission).mockReset();
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(saveExpression).mockReset();
});
afterEach(() => jest.restoreAllMocks());

test("답장 칸은 하단 바 위로 12를 더 띄우고 키보드가 열리면 기본 여백(12)만 남긴다", async () => {
  await jest.mocked(useSafeAreaInsets).withImplementation(() => ({ top: 24, bottom: 48, left: 0, right: 0 }), async () => {
    await render(sheet());
    const panel = () => screen.getByTestId("npc-mission-history").parent;
    expect(panel()).toHaveStyle({ paddingBottom: 60 });
    try {
      await act(() => DeviceEventEmitter.emit("keyboardDidShow", {
        duration: 0, endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 }
      }));
      expect(panel()).toHaveStyle({ paddingBottom: 12 });
    } finally {
      await act(() => DeviceEventEmitter.emit("keyboardDidHide"));
    }
    expect(panel()).toHaveStyle({ paddingBottom: 60 });
  });
});

test("키보드가 열리면 미션 제목·설명·보상이 한 줄로 접히고 닫히면 돌아온다", async () => {
  await render(sheet());
  expect(screen.getByText(mission.missionGuideKo)).toBeOnTheScreen();
  try {
    await act(() => DeviceEventEmitter.emit("keyboardDidShow", {
      duration: 0, endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 }
    }));
    expect(screen.queryByText(mission.missionGuideKo)).toBeNull();
    expect(screen.getByText(mission.missionTitleKo)).toBeOnTheScreen();
    expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
  } finally {
    await act(() => DeviceEventEmitter.emit("keyboardDidHide"));
  }
  expect(screen.getByText(mission.missionGuideKo)).toBeOnTheScreen();
});

test("키보드가 열리면 우정 진척이 숨고 표현 칩은 입력 칸 위 가로 한 줄로 옮겨 가며 보내기는 입력 칸 옆 한 줄이 된다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue(episodeDay(1));
  await render(sheet());
  expect(screen.getByTestId("npc-friendship-gauge")).toBeOnTheScreen();
  expect(within(screen.getByTestId("npc-mission-history")).getByText("써 볼 표현")).toBeOnTheScreen();
  expect(screen.queryByTestId("npc-phrase-strip")).toBeNull();
  try {
    await act(() => DeviceEventEmitter.emit("keyboardDidShow", {
      duration: 0, endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 }
    }));
    expect(screen.queryByTestId("npc-friendship-gauge")).toBeNull();
    expect(screen.queryByLabelText(/^우정 Lv\.\d/)).toBeNull();
    expect(screen.queryByText(/ \/ 400자$/)).toBeNull();
    expect(screen.getByRole("button", { name: "보내기" })).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "답장 보내기" })).toBeNull();
    const strip = screen.getByTestId("npc-phrase-strip");
    expect(strip.props.horizontal).toBe(true);
    expect(within(strip).getByRole("button", { name: mission.suggestedPhrases[0] })).toBeOnTheScreen();
    const list = within(screen.getByTestId("npc-mission-history"));
    expect(list.queryByText("써 볼 표현")).toBeNull();
    expect(list.queryByRole("button", { name: mission.suggestedPhrases[0] })).toBeNull();
    expect(list.getByText(mission.openingEn)).toBeOnTheScreen();
  } finally {
    await act(() => DeviceEventEmitter.emit("keyboardDidHide"));
  }
  expect(screen.queryByTestId("npc-phrase-strip")).toBeNull();
  expect(screen.getByTestId("npc-friendship-gauge")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "답장 보내기" })).toBeOnTheScreen();
  expect(screen.getByText("0 / 400자")).toBeOnTheScreen();
});

test("입력과 전송은 대화 목록 밖에 있고 표현 칩은 초안을 보존한다", async () => {
  const phrase = mission.suggestedPhrases[0];
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, suggestedPhrases: [phrase, " ", phrase] });
  await render(sheet());
  const list = within(screen.getByTestId("npc-mission-history"));
  expect(list.getByText(mission.openingEn)).toBeOnTheScreen();
  expect(list.queryByLabelText("영어 답장")).toBeNull();
  expect(list.queryByLabelText("답장 보내기")).toBeNull();
  const chip = screen.getByRole("button", { name: phrase });
  expect(screen.queryByRole("button", { name: "" })).toBeNull();
  await typeReply("Hello!  ");
  await fireEvent.press(chip);
  await fireEvent.press(chip);
  expect(input()).toHaveDisplayValue(`Hello! ${phrase}`);
  await typeReply("a".repeat(399));
  await fireEvent.press(chip);
  expect(input()).toHaveDisplayValue("a".repeat(399));
});

test("손님은 대화 API를 부르지 않고 로그인으로 간다", async () => {
  await render(sheet(null));
  expect(screen.getByText("로그인하고 이웃과 대화해요")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "로그인하기" }));
  expect(router.push).toHaveBeenCalledWith("/login?redirectTo=%2F");
  expect(getTodayNpcMission).not.toHaveBeenCalled();
  expect(replyNpcMission).not.toHaveBeenCalled();
});

test("추천 표현으로 첫 미션을 마치면 잔액과 리액션을 전달하고 다음 답장은 대화만 이어간다", async () => {
  jest.mocked(replyNpcMission).mockResolvedValueOnce(firstClear).mockResolvedValueOnce({ session: cleared, loopReward: null });
  await render(sheet());
  expect(getTodayNpcMission).toHaveBeenCalledWith("oliver");
  expect(screen.getByText("올리버 · 구름 우체부")).toBeOnTheScreen();
  expect(screen.getByText(mission.missionTitleKo)).toBeOnTheScreen();
  expect(screen.queryByText(mission.openingKo)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: mission.suggestedPhrases[0] }));
  expect(input()).toHaveDisplayValue(mission.suggestedPhrases[0]);
  await send();
  expect(replyNpcMission).toHaveBeenCalledWith("oliver", mission.suggestedPhrases[0]);
  expect(screen.getByText("+20룹 적립!")).toBeOnTheScreen();
  expect(screen.getByLabelText("85룹 있어요")).toBeOnTheScreen();
  expect(screen.queryByTestId("loop-coin-flight", { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText(cleared.clearReasonKo!)).toBeOnTheScreen();
  expect(screen.getByText(/for 뒤에 받는 사람/)).toBeOnTheScreen();
  expect(props.onBalance).toHaveBeenCalledWith(85);
  expect(props.onReaction).toHaveBeenLastCalledWith("Surprised");
  await typeReply("Thanks!");
  await send();
  expect(props.onBalance).toHaveBeenCalledTimes(1);
  expect(props.onReaction).toHaveBeenLastCalledWith("Talk");
  expect(screen.queryByText("+20룹 적립!")).toBeNull();
  expect(screen.getByText("오늘 미션 완료 · +20룹 적립됨")).toBeOnTheScreen();
});

test("409는 오늘 대화를 다시 받고 초안을 보존한다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValueOnce(mission).mockResolvedValueOnce(cleared);
  jest.mocked(replyNpcMission).mockRejectedValue(new ApiError("처리 중", 409));
  await render(sheet());
  await typeReply("My draft");
  await send();
  expect(getTodayNpcMission).toHaveBeenCalledTimes(2);
  expect(screen.getByText(/이미 처리 중/)).toBeOnTheScreen();
  expect(screen.getByText(cleared.turns[2].messageEn)).toBeOnTheScreen();
  expect(input()).toHaveDisplayValue("My draft");
  expect(props.onBalance).not.toHaveBeenCalled();
});

test("답장이 오면 임시 말풍선을 서버 대화로 바꾸고 적립 전부터 응답 잔액까지 표시한다", async () => {
  jest.useFakeTimers();
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  let finish!: (value: NpcMissionReplyResponse) => void;
  jest.mocked(replyNpcMission).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  try {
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
    expect(screen.getByLabelText("105룹 있어요")).toBeOnTheScreen();
    expect(screen.getByText("+7룹 적립!")).toBeOnTheScreen();
    await act(async () => { jest.advanceTimersByTime(COIN_LAND_MS + COUNT_UP_MS); });
    expect(screen.getByLabelText("112룹 있어요")).toBeOnTheScreen();
    expect(props.onBalance).toHaveBeenCalledWith(112);
  } finally {
    await screen.unmount();
    jest.useRealTimers();
  }
});

test("기본과 보너스를 함께 적립하면 대기 말풍선을 바꾸고 합계(30룹)부터 최종 잔액까지 연출한다", async () => {
  jest.useFakeTimers();
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  let finish!: (value: NpcMissionReplyResponse) => void;
  jest.mocked(getTodayNpcMission).mockResolvedValue(personalized);
  jest.mocked(replyNpcMission).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  try {
    await render(sheet());
    await typeReply("I want to keep in touch with my friend.");
    await send();
    expect(screen.getByText("…")).toBeOnTheScreen();
    await act(async () => finish(personalizedDoubleReward));
    expect(screen.queryByText("…")).toBeNull();
    expect(screen.getByLabelText("75룹 있어요")).toBeOnTheScreen();
    expect(screen.getByText("+20룹 + 실전 활용 보너스 +10룹!")).toBeOnTheScreen();
    await act(async () => { jest.advanceTimersByTime(COIN_LAND_MS + COUNT_UP_MS); });
    expect(screen.getByLabelText("105룹 있어요")).toBeOnTheScreen();
    expect(props.onBalance).toHaveBeenCalledWith(105);
  } finally {
    await screen.unmount();
    jest.useRealTimers();
  }
});

test.each(["10회", "429"])("%s 한도에 닿으면 오늘 대화를 마치고 입력과 전송을 막는다", async (limit) => {
  if (limit === "10회") {
    jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission,
      turns: Array.from({ length: 10 }, (_, i) => ({ ...cleared.turns[1], turnNo: i + 1 })) });
  } else {
    jest.mocked(replyNpcMission).mockRejectedValue(new ApiError("내일 다시", 429));
  }
  await render(sheet());
  if (limit === "429") { await typeReply("Hello"); await send(); }
  expect(screen.getByText(/오늘 대화를 마쳤어요/)).toBeOnTheScreen();
  expect(input().props.editable).toBe(false);
  expect(screen.getByRole("button", { name: "답장 보내기" })).toBeDisabled();
});

test("409 재조회까지 실패하면 답장을 다시 보내기 전에 최신 대화를 복구한다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValueOnce(mission).mockRejectedValueOnce(new Error("조회 연결 끊김"));
  jest.mocked(replyNpcMission).mockRejectedValue(new ApiError("처리 중", 409));
  await render(sheet());
  await typeReply("Hello!");
  await send();
  expect(screen.getByText("대화를 불러오지 못했어요.")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "답장 보내기" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "다시 불러오기" }));
  expect(input()).toHaveDisplayValue("Hello!");
  expect(replyNpcMission).toHaveBeenCalledTimes(1);
});

test("네트워크 오류는 턴을 추가하지 않고 같은 초안으로 다시 보낸다", async () => {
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
  expect(replyNpcMission).toHaveBeenNthCalledWith(2, "oliver", "Hello!");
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
  expect(input()).toHaveDisplayValue("");
  expect(screen.getByLabelText("올리버 답장 기다리는 중")).toBeOnTheScreen();
  await send();
  expect(replyNpcMission).toHaveBeenCalledTimes(1);
  await screen.rerender(sheet(8));
  await act(async () => finish(firstClear));
  expect(screen.queryByText("Only for this account")).toBeNull();
  expect(screen.queryByText("…")).toBeNull();
  expect(input()).toHaveDisplayValue("");
  expect(screen.queryByText("+20룹 적립!")).toBeNull();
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

test("맞춤 미션은 맞춤 표시와 오늘의 타깃 표현을 보이고 겹치는 추천 칩은 한 번만 둔다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue(personalized);
  await render(sheet());
  expect(screen.getByText(/맞춤 미션/)).toBeOnTheScreen();
  expect(screen.getByText("오늘의 타깃 표현")).toBeOnTheScreen();
  expect(screen.getByText("대화에서 자연스럽게 쓰면 +10룹 보너스!")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "타깃 표현 look forward to" }));
  expect(input()).toHaveDisplayValue("look forward to");
  expect(screen.getAllByText("keep in touch")).toHaveLength(1);
  expect(screen.getByText("It is for my friend.")).toBeOnTheScreen();
});

test("기본 20룹과 실전 활용 보너스를 함께 받으면 축하 배너·배지·리액션·최종 잔액을 한 번만 보인다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue(personalized);
  jest.mocked(replyNpcMission).mockResolvedValueOnce(personalizedDoubleReward)
    .mockResolvedValueOnce({ session: personalizedDoubleReward.session, loopReward: null, bonusReward: null });
  await render(sheet());
  await typeReply("I want to keep in touch with my friend.");
  await send();
  expect(screen.getByText("+20룹 + 실전 활용 보너스 +10룹!")).toBeOnTheScreen();
  expect(screen.getByText("실전 활용 성공 · keep in touch")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "keep in touch, 실전 활용 성공" })).toBeOnTheScreen();
  expect(screen.getByText("오늘 미션 완료 · +30룹 적립됨")).toBeOnTheScreen();
  expect(props.onBalance).toHaveBeenCalledTimes(1);
  expect(props.onBalance).toHaveBeenCalledWith(105);
  expect(props.onReaction).toHaveBeenLastCalledWith("Surprised");
  await typeReply("Thanks!");
  await send();
  expect(screen.queryByText("+20룹 + 실전 활용 보너스 +10룹!")).toBeNull();
  expect(props.onBalance).toHaveBeenCalledTimes(1);
  expect(props.onReaction).toHaveBeenLastCalledWith("Talk");
});

test("이미 미션을 끝낸 뒤 보너스만 받으면 단독 축하 문구와 보너스 잔액을 쓴다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...cleared, personalized: true, targetExpressions: ["keep in touch"] });
  jest.mocked(replyNpcMission).mockResolvedValue({
    session: { ...personalizedDoubleReward.session, rewardPoints: 20 }, loopReward: null,
    bonusReward: { activity: "npcPractice", earned: 10, balance: 130, dailyLimitReached: false }
  });
  await render(sheet());
  await typeReply("Let's keep in touch.");
  await send();
  expect(screen.getByText("실전 활용 성공! +10룹 보너스!")).toBeOnTheScreen();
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

test("NPC 추천 표현 카드를 원탭으로 저장하고 중복 탭을 막으며 저장됨으로 바꾼다", async () => {
  let finish!: (value: typeof savedItem) => void;
  jest.mocked(saveExpression).mockReturnValue(new Promise((resolve) => { finish = resolve; }) as never);
  jest.mocked(getTodayNpcMission).mockResolvedValue(personalizedDoubleReward.session);
  await render(sheet());
  expect(screen.getByText("추천 표현")).toBeOnTheScreen();
  expect(screen.getByText("연락을 이어가다")).toBeOnTheScreen();
  expect(screen.getByText("Let's keep in touch.")).toBeOnTheScreen();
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
  jest.mocked(getTodayNpcMission).mockResolvedValue(personalizedDoubleReward.session);
  await render(sheet());
  await fireEvent.press(screen.getByRole("button", { name: "keep in touch 표현 저장" }));
  expect(screen.getByText("표현을 저장하지 못했어요. 네트워크 오류")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "keep in touch 표현 저장" }));
  expect(screen.getByText("✓ 저장됨")).toBeOnTheScreen();
  expect(screen.queryByText(/저장하지 못했어요/)).toBeNull();
});

test("다시 들어오면 내 표현함 목록으로 저장됨 상태를 정규화해 복원한다", async () => {
  jest.mocked(getSavedExpressions).mockResolvedValue([savedItem]);
  jest.mocked(getTodayNpcMission).mockResolvedValue(personalizedDoubleReward.session);
  await render(sheet());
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
  await fireEvent.press(screen.getByRole("button", { name: mission.suggestedPhrases[0] }));
  await send();
  expect(onCleared).toHaveBeenCalledTimes(1);
});

test("NPC 말풍선의 한국어 번역은 처음엔 숨기고 말풍선마다 번역 보기·숨기기로 토글한다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue(cleared);
  await render(sheet());
  const opening = cleared.turns[0].translationKo!;
  const reply = cleared.turns[2].translationKo!;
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
  // 미션 안내·표현 팁 같은 학습 안내는 숨기지 않는다
  expect(screen.getByText(cleared.missionGuideKo)).toBeOnTheScreen();
  expect(screen.getByText(/for 뒤에 받는 사람/)).toBeOnTheScreen();
});

test("번역이 비어 있는 NPC 말풍선에는 번역 토글을 그리지 않는다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({
    ...mission, turns: mission.turns.map((turn) => ({ ...turn, translationKo: "  " }))
  });
  await render(sheet());
  expect(screen.queryByRole("button", { name: "번역 보기" })).toBeNull();
});

test("새 NPC 답장은 이미 번역을 펼친 말풍선과 상관없이 숨김으로 시작한다", async () => {
  jest.mocked(replyNpcMission).mockResolvedValueOnce(firstClear);
  await render(sheet());
  await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
  expect(screen.getByText(mission.openingKo)).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: mission.suggestedPhrases[0] }));
  await send();
  const newReply = firstClear.session.turns.filter((turn) => turn.speaker === "NPC").at(-1)!.translationKo!;
  expect(screen.queryByText(newReply)).toBeNull();
  expect(screen.getByText(mission.openingKo)).toBeOnTheScreen();
});

describe("동물의 숲 하단 대화창 모양", () => {
  const { NPC_DIALOGUE_COLORS } = jest.requireActual<typeof import("@/lib/npc-dialogue")>("@/lib/npc-dialogue");
  const keyboard = (shown: boolean) => act(() => {
    if (shown) DeviceEventEmitter.emit("keyboardDidShow", { duration: 0, endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 } });
    else DeviceEventEmitter.emit("keyboardDidHide");
  });

  test("위쪽을 어둡게 덮지 않고, 키보드가 닫혀 있으면 대화창은 화면 높이의 47%를 넘지 않으며 키보드가 뜨면 늘어난다", async () => {
    await render(sheet());
    expect(screen.getByLabelText("대화 닫기", { includeHiddenElements: true })).toHaveStyle({ backgroundColor: "transparent" });
    expect(screen.getByTestId("npc-mission-dialog")).toHaveStyle({ maxHeight: "47%" });
    try {
      await keyboard(true);
      expect(screen.getByTestId("npc-mission-dialog")).toHaveStyle({ maxHeight: "100%" });
    } finally {
      await keyboard(false);
    }
    expect(screen.getByTestId("npc-mission-dialog")).toHaveStyle({ maxHeight: "47%" });
  });

  test("왼쪽 위 이름표는 이웃 색 알약이고, 닫기 버튼으로 닫는다", async () => {
    await render(sheet());
    expect(screen.getByTestId("npc-dialogue-name-tag")).toHaveStyle({ backgroundColor: NPC_DIALOGUE_COLORS.oliver });
    expect(screen.getByRole("header", { name: "올리버 · 구름 우체부" })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  test("우정·에피소드·보상은 대화 칸 밖 머리 1~2줄에 접어 두고, 입력 칸과 보내기 버튼은 한 줄 전송 바다", async () => {
    jest.mocked(getTodayNpcMission).mockResolvedValue(episodeDay(1));
    await render(sheet());
    const history = within(screen.getByTestId("npc-mission-history"));
    expect(history.queryByTestId("npc-friendship-gauge")).toBeNull();
    expect(history.queryByLabelText("3일 중 1일째")).toBeNull();
    expect(screen.getByTestId("npc-friendship-gauge")).toBeOnTheScreen();
    expect(screen.getByLabelText("3일 중 1일째")).toBeOnTheScreen();
    expect(screen.getByText("클리어 시 +20룹 (일 1회)")).toBeOnTheScreen();
    const send = screen.getByRole("button", { name: "답장 보내기" });
    const row = input().parent;
    expect(row).toHaveStyle({ flexDirection: "row" });
    expect(within(row!).getByRole("button", { name: "답장 보내기" })).toBe(send);
  });
});
