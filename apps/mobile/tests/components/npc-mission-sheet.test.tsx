import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import NpcMissionSheet from "@/components/home/npc-mission-sheet";
import { ApiError, getTodayNpcMission, replyNpcMission } from "@/lib/api";
import type { NpcMissionReplyResponse } from "@/lib/types";
import { cleared, firstClear, mission } from "../__fixtures__/npc-mission";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  ApiError: jest.requireActual("@/lib/api/http").ApiError, getTodayNpcMission: jest.fn(), replyNpcMission: jest.fn()
}));

const props = { npcId: "oliver" as const, onBalance: jest.fn(), onReaction: jest.fn(), onClose: jest.fn() };
const sheet = (userId: number | null = 7) => <NpcMissionSheet {...props} userId={userId} />;
const input = () => screen.getByLabelText("영어 답장");
const send = () => fireEvent.press(screen.getByRole("button", { name: "답장 보내기" }));
const typeReply = (text: string) => fireEvent.changeText(input(), text);
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getTodayNpcMission).mockReset().mockResolvedValue(mission);
  jest.mocked(replyNpcMission).mockReset();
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
  expect(screen.getByText(mission.openingKo)).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: mission.suggestedPhrases[0] }));
  expect(input()).toHaveDisplayValue(mission.suggestedPhrases[0]);
  await send();
  expect(replyNpcMission).toHaveBeenCalledWith("oliver", mission.suggestedPhrases[0]);
  expect(screen.getByText("+20룹 적립!")).toBeOnTheScreen();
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
  expect(screen.getByText("제가 전해 줄게요!")).toBeOnTheScreen();
  expect(input()).toHaveDisplayValue("My draft");
  expect(props.onBalance).not.toHaveBeenCalled();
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
  expect(screen.getByText("조회 연결 끊김")).toBeOnTheScreen();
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
  expect(screen.getByText("네트워크 오류")).toBeOnTheScreen();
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
  expect(screen.getByText("답장 기다리는 중")).toBeOnTheScreen();
  await send();
  expect(replyNpcMission).toHaveBeenCalledTimes(1);
  await screen.rerender(sheet(8));
  await act(async () => finish(firstClear));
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
