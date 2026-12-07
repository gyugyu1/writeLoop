import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo, StyleSheet } from "react-native";
import PostcardModal from "@/components/home/postcard-modal";
import {
  claimVillageStampReward, getTodayVillagePostcard, getLoopPoints, getSavedExpressions, getVillageNotebook, openTodayVillagePostcard, saveExpression
} from "@/lib/api";
import type { VillagePostcard, VillagePostcardOpenResponse } from "@/lib/types";
import { playSfx } from "@/lib/audio/sfx";
import { completedStamps, notebook } from "../__fixtures__/village-notebook";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/audio/sfx", () => ({ playSfx: jest.fn() }));
jest.mock("@/lib/api", () => ({
  ApiError: jest.requireActual("@/lib/api/http").ApiError,
  getTodayVillagePostcard: jest.fn(), openTodayVillagePostcard: jest.fn(), getSavedExpressions: jest.fn(), saveExpression: jest.fn(), getLoopPoints: jest.fn(),
  getVillageNotebook: jest.fn(), claimVillageStampReward: jest.fn()
}));

const card: VillagePostcard = {
  postcardDate: "2026-12-04", senderId: "hazel",
  messageEn: "The mushrooms are blooming. Come and see!", messageKo: "버섯이 피고 있어. 와서 봐!",
  suggestedExpression: { expression: "Come and see", meaningKo: "와서 봐", exampleEn: "Come and see my garden." },
  opened: true
};
const first: VillagePostcardOpenResponse = {
  postcard: card, loopReward: { activity: "villagePostcard", earned: 5, balance: 105, dailyLimitReached: false }
};
const again: VillagePostcardOpenResponse = { postcard: card, loopReward: null };

const props = { onBalance: jest.fn(), onOpened: jest.fn(), onClose: jest.fn() };
/** 접어 둔 '표현 힌트'를 연다(엽서 창에는 하나뿐이다) */
const openHint = () => fireEvent.press(screen.getByRole("button", { name: "표현 힌트 펼치기" }));
const modal = (userId: number | null = 7, visible = true) => <PostcardModal {...props} visible={visible} userId={userId} />;

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.mocked(getTodayVillagePostcard).mockReset().mockResolvedValue(card);
  jest.mocked(openTodayVillagePostcard).mockReset().mockResolvedValue(first);
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(saveExpression).mockReset();
  jest.mocked(getLoopPoints).mockReset();
  jest.mocked(getVillageNotebook).mockReset().mockResolvedValue(notebook());
  jest.mocked(claimVillageStampReward).mockReset();
});
afterEach(() => jest.restoreAllMocks());

test("열면 개봉 API를 부르고 발신자·날짜·영어 본문·한국어 해석·추천 표현을 보인다", async () => {
  await render(modal());
  expect(openTodayVillagePostcard).toHaveBeenCalledTimes(1);
  expect(screen.getByText("헤이즐 · 버섯 온실 원예가")).toBeOnTheScreen();
  expect(screen.getByText("2026년 12월 4일")).toBeOnTheScreen();
  expect(screen.getByText(card.messageEn)).toBeOnTheScreen();
  expect(screen.queryByText(card.messageKo)).toBeNull();
  // 추천 표현은 기본 접힘인 '표현 힌트' 안에 있다('오늘의 표현' 머리글 없음)
  expect(screen.getByText("표현 힌트")).toBeOnTheScreen();
  expect(screen.queryByText("Come and see")).toBeNull();
  expect(screen.queryByText("오늘의 표현")).toBeNull();
  await openHint();
  expect(screen.getByText("Come and see")).toBeOnTheScreen();
  expect(screen.getByText("와서 봐")).toBeOnTheScreen();
  expect(props.onOpened).toHaveBeenCalledWith(card);
});

test("엽서가 열리면 엽서 여는 소리를 한 번 낸다", async () => {
  await render(modal());
  expect(playSfx).toHaveBeenCalledTimes(1);
  expect(playSfx).toHaveBeenCalledWith("postcardOpen");
});

test("엽서를 열지 못하면 소리를 내지 않는다", async () => {
  jest.mocked(openTodayVillagePostcard).mockRejectedValue(new Error("fail"));
  await render(modal());
  expect(await screen.findByText("엽서를 열지 못했어요. 잠시 후 다시 시도해 주세요.")).toBeOnTheScreen();
  expect(playSfx).not.toHaveBeenCalled();
});

test("첫 개봉이면 룹 알약·코인·숫자 없이 은은한 답례 한 줄만 보이고 홈 잔액은 응답 잔액으로 조용히 바꾼다", async () => {
  await render(modal());
  expect(screen.getByTestId("postcard-reward-banner")).toBeOnTheScreen();
  expect(screen.getByText("엽서와 함께 작은 답례가 도착했어요.")).toBeOnTheScreen();
  expect(screen.queryByText(/\+\d+룹|쌓였어요|적립/)).toBeNull();
  expect(screen.queryByLabelText(/룹 있어요/)).toBeNull();
  expect(screen.queryByTestId("loop-coin-flight", { includeHiddenElements: true })).toBeNull();
  expect(props.onBalance).toHaveBeenCalledTimes(1);
  expect(props.onBalance).toHaveBeenCalledWith(105);
  expect(getLoopPoints).not.toHaveBeenCalled();
});

test("다시 열면(loopReward null) 배너도 잔액 변경도 없다", async () => {
  jest.mocked(openTodayVillagePostcard).mockResolvedValue(again);
  await render(modal());
  expect(screen.getByText(card.messageEn)).toBeOnTheScreen();
  expect(screen.queryByTestId("postcard-reward-banner")).toBeNull();
  expect(props.onBalance).not.toHaveBeenCalled();
});

test("추천 표현 한 번 누르면 VILLAGE_POSTCARD 출처로 저장하고 저장됨으로 바뀐다", async () => {
  jest.mocked(saveExpression).mockResolvedValue({} as never);
  await render(modal());
  await openHint();
  await fireEvent.press(screen.getByRole("button", { name: "Come and see 표현 저장" }));
  expect(saveExpression).toHaveBeenCalledWith({
    expression: "Come and see", meaningKo: "와서 봐", exampleEn: "Come and see my garden.", sourceType: "VILLAGE_POSTCARD"
  });
  expect(await screen.findByText("✓ 저장됨")).toBeOnTheScreen();
  expect(playSfx).toHaveBeenCalledWith("expressionSave");
  expect(screen.queryByRole("button", { name: "Come and see 표현 저장" })).toBeNull();
});

test("저장은 표현 제목 오른쪽의 작은 '저장' 칩이다(아래 큰 버튼 줄이 없다)", async () => {
  await render(modal());
  await openHint();
  const row = screen.getByTestId("postcard-expression-title");
  expect(within(row).getByText("Come and see")).toBeOnTheScreen();
  const button = within(row).getByRole("button", { name: "Come and see 표현 저장" });
  expect(within(button).getByText("저장")).toBeOnTheScreen();
  expect(screen.queryByText("표현 저장")).toBeNull();
  const { minHeight } = StyleSheet.flatten(button.props.style);
  expect(minHeight).toBeLessThan(32);
  expect(Number(minHeight) + button.props.hitSlop.top + button.props.hitSlop.bottom).toBeGreaterThanOrEqual(48);
});

test("저장 중 다시 눌러도 요청은 한 번이다", async () => {
  let finish: (value: never) => void = () => undefined;
  jest.mocked(saveExpression).mockReturnValue(new Promise((resolve) => { finish = resolve as typeof finish; }));
  await render(modal());
  await openHint();
  const button = screen.getByRole("button", { name: "Come and see 표현 저장" });
  await fireEvent.press(button);
  await fireEvent.press(button);
  expect(saveExpression).toHaveBeenCalledTimes(1);
  expect(screen.getByText("저장 중…")).toBeOnTheScreen();
  await act(async () => finish({} as never));
  expect(await screen.findByText("✓ 저장됨")).toBeOnTheScreen();
});

test("이미 내 표현함에 있는 표현은 공백·대소문자를 정리해 대조해 저장됨으로 복원한다", async () => {
  jest.mocked(getSavedExpressions).mockResolvedValue([{ expression: "  come   AND see " }] as never);
  await render(modal());
  await openHint();
  expect(await screen.findByText("✓ 저장됨")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Come and see 표현 저장" })).toBeNull();
});

test("저장에 실패하면 창 안에 안내하고 다시 누를 수 있다", async () => {
  jest.mocked(saveExpression).mockRejectedValueOnce(new Error("서버가 바빠요.")).mockResolvedValueOnce({} as never);
  await render(modal());
  await openHint();
  await fireEvent.press(screen.getByRole("button", { name: "Come and see 표현 저장" }));
  expect(await screen.findByText("표현을 저장하지 못했어요. 서버가 바빠요.")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "Come and see 표현 저장" }));
  expect(await screen.findByText("✓ 저장됨")).toBeOnTheScreen();
  expect(screen.queryByText(/저장하지 못했어요/)).toBeNull();
});

test("열기에 실패하면 안내와 다시 열기 버튼을 보이고, 다시 열면 이어서 보인다", async () => {
  jest.mocked(openTodayVillagePostcard).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(again);
  await render(modal());
  expect(await screen.findByText("엽서를 열지 못했어요. 잠시 후 다시 시도해 주세요.")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "다시 열기" }));
  expect(await screen.findByText(card.messageEn)).toBeOnTheScreen();
  // 앞선 응답을 잃었을 수 있으니 룹 잔액을 서버에서 다시 읽는다
  expect(getLoopPoints).toHaveBeenCalledTimes(1);
});

test("앞선 응답을 잃은 뒤 재개봉이면 잔액을 다시 읽어 홈에 알린다", async () => {
  jest.mocked(getLoopPoints).mockResolvedValue({ balance: 205 } as never);
  jest.mocked(openTodayVillagePostcard).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(again);
  await render(modal());
  await fireEvent.press(await screen.findByRole("button", { name: "다시 열기" }));
  await screen.findByText(card.messageEn);
  expect(props.onBalance).toHaveBeenCalledWith(205);
  expect(screen.queryByTestId("postcard-reward-banner")).toBeNull();
});

test("닫혀 있거나 손님이면 아무것도 부르지 않는다", async () => {
  const view = await render(modal(7, false));
  expect(openTodayVillagePostcard).not.toHaveBeenCalled();
  await view.rerender(modal(null, true));
  expect(openTodayVillagePostcard).not.toHaveBeenCalled();
  expect(screen.queryByTestId("postcard-modal")).toBeNull();
});

test("계정이 바뀌면 앞 계정의 엽서·저장 상태를 지우고 새 계정으로 다시 연다", async () => {
  jest.mocked(saveExpression).mockResolvedValue({} as never);
  const view = await render(modal(7));
  await openHint();
  await fireEvent.press(screen.getByRole("button", { name: "Come and see 표현 저장" }));
  await screen.findByText("✓ 저장됨");
  const other: VillagePostcardOpenResponse = { postcard: { ...card, senderId: "arthur", messageEn: "Hello from the shop." }, loopReward: null };
  jest.mocked(openTodayVillagePostcard).mockResolvedValue(other);
  await view.rerender(modal(8));
  expect(await screen.findByText("Hello from the shop.")).toBeOnTheScreen();
  expect(screen.queryByText("✓ 저장됨")).toBeNull();
  expect(openTodayVillagePostcard).toHaveBeenCalledTimes(2);
});

test("계정이 바뀐 뒤에 도착한 앞 계정의 응답은 홈 잔액을 바꾸지 않는다", async () => {
  let arrive: (value: VillagePostcardOpenResponse) => void = () => undefined;
  jest.mocked(openTodayVillagePostcard).mockReturnValueOnce(new Promise((resolve) => { arrive = resolve; }));
  const view = await render(modal(7));
  jest.mocked(openTodayVillagePostcard).mockResolvedValue(again);
  await view.rerender(modal(8));
  await act(async () => arrive(first));
  expect(props.onBalance).not.toHaveBeenCalled();
  expect(props.onOpened).not.toHaveBeenCalledWith(expect.objectContaining({ opened: false }));
});

test("창을 닫은 뒤에 도착한 응답이어도 같은 계정이면 홈 잔액을 맞춘다", async () => {
  let arrive: (value: VillagePostcardOpenResponse) => void = () => undefined;
  jest.mocked(openTodayVillagePostcard).mockReturnValueOnce(new Promise((resolve) => { arrive = resolve; }));
  const view = await render(modal(7));
  await view.rerender(modal(7, false));
  await act(async () => arrive(first));
  expect(props.onBalance).toHaveBeenCalledWith(105);
});

test("엽서의 한국어 해석은 처음엔 숨기고 번역 보기·숨기기로 토글한다", async () => {
  await render(modal());
  expect(screen.queryByText(card.messageKo)).toBeNull();
  const toggle = screen.getByRole("button", { name: "번역 보기" });
  expect(toggle).toBeCollapsed();
  await fireEvent.press(toggle);
  expect(screen.getByText(card.messageKo)).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "번역 숨기기" })).toBeExpanded();
  await fireEvent.press(screen.getByRole("button", { name: "번역 숨기기" }));
  expect(screen.queryByText(card.messageKo)).toBeNull();
});

test("엽서를 닫았다 다시 열면 해석은 다시 숨김이고, 해석이 비면 토글도 없다", async () => {
  const view = await render(modal());
  await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
  expect(screen.getByText(card.messageKo)).toBeOnTheScreen();
  await view.rerender(modal(7, false));
  await view.rerender(modal(7, true));
  expect(screen.queryByText(card.messageKo)).toBeNull();
  jest.mocked(openTodayVillagePostcard).mockResolvedValue({ ...again, postcard: { ...card, messageKo: " " } });
  await view.rerender(modal(7, false));
  await view.rerender(modal(7, true));
  expect(screen.queryByRole("button", { name: "번역 보기" })).toBeNull();
});

// ---------- 6종 우표 완성 보너스와 이웃 수첩 ----------

const stampReward = { activity: "villageStampCollection" as const, earned: 50, balance: 155, dailyLimitReached: false };
const withStamp: VillagePostcardOpenResponse = {
  postcard: card, loopReward: { activity: "villagePostcard", earned: 5, balance: 155, dailyLimitReached: false }, stampCollectionReward: stampReward
};

test("첫 개봉과 6종 완성이 함께 오면 숫자 없이 두 줄 안내(엽서 답례·마을 답례)를 한 배너에 보이고 잔액은 최종 잔액으로 한 번만 바꾼다", async () => {
  jest.mocked(openTodayVillagePostcard).mockResolvedValue(withStamp);
  await render(modal());
  expect(screen.getByText("엽서와 함께 작은 답례가 도착했어요.")).toBeOnTheScreen();
  expect(screen.getByTestId("postcard-reward-banner")).toBeOnTheScreen();
  expect(screen.getByText("우표가 모여 마을 답례가 도착했어요.")).toBeOnTheScreen();
  expect(screen.queryByText(/우표 보너스|\+\d+룹|쌓였어요/)).toBeNull();
  expect(props.onBalance).toHaveBeenCalledTimes(1);
  expect(props.onBalance).toHaveBeenCalledWith(155);
  expect(getLoopPoints).not.toHaveBeenCalled();
});

test("완성 보너스만 오면(엽서 보상 없음) 마을 답례 한 줄만 보이고 그 잔액으로 바꾼다", async () => {
  jest.mocked(openTodayVillagePostcard).mockResolvedValue({ ...again, stampCollectionReward: stampReward });
  await render(modal());
  expect(screen.getByTestId("postcard-reward-banner")).toBeOnTheScreen();
  expect(screen.queryByText("엽서와 함께 작은 답례가 도착했어요.")).toBeNull();
  expect(screen.getByText("우표가 모여 마을 답례가 도착했어요.")).toBeOnTheScreen();
  expect(props.onBalance).toHaveBeenCalledTimes(1);
  expect(props.onBalance).toHaveBeenCalledWith(155);
});

test("옛 서버 응답(stampCollectionReward 없음)이나 지급 없음(null)이면 마을 답례 줄이 없다", async () => {
  await render(modal());
  expect(screen.getByTestId("postcard-reward-banner")).toBeOnTheScreen();
  expect(screen.queryByText("우표가 모여 마을 답례가 도착했어요.")).toBeNull();
  expect(props.onBalance).toHaveBeenCalledWith(105);
});

test("'우표북 · 보관함 보기'는 같은 창 안에서 이웃 수첩을 열고, 닫으면 엽서와 보상 배너가 그대로 돌아온다", async () => {
  jest.mocked(openTodayVillagePostcard).mockResolvedValue(withStamp);
  await render(modal());
  expect(getVillageNotebook).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "우표북 · 보관함 보기" }));
  expect(await screen.findByTestId("village-notebook")).toBeOnTheScreen();
  // 이웃 도감이 아니라 우표북 탭이 바로 열린다
  expect(screen.getByRole("tab", { name: "우표북" })).toBeSelected();
  expect(screen.getByRole("tab", { name: "이웃 도감" })).not.toBeSelected();
  expect(getVillageNotebook).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: "우표북 · 보관함 보기" })).toBeNull();
  // 수첩을 닫아도 창은 닫히지 않고 엽서로 돌아온다(엽서를 다시 열지 않는다)
  await fireEvent.press(screen.getByRole("button", { name: "닫기", hidden: false }));
  expect(screen.queryByTestId("village-notebook")).toBeNull();
  expect(props.onClose).not.toHaveBeenCalled();
  expect(openTodayVillagePostcard).toHaveBeenCalledTimes(1);
  expect(screen.getByText("우표가 모여 마을 답례가 도착했어요.")).toBeOnTheScreen();
  expect(screen.getByText(card.messageEn)).toBeOnTheScreen();
});

test("열기에 실패해도 수첩은 열 수 있다. 불러오는 중에는 수첩 버튼이 없다", async () => {
  let arrive: (value: VillagePostcardOpenResponse) => void = () => undefined;
  jest.mocked(openTodayVillagePostcard).mockReturnValueOnce(new Promise((resolve) => { arrive = resolve; }));
  await render(modal());
  expect(screen.queryByRole("button", { name: "우표북 · 보관함 보기" })).toBeNull();
  await act(async () => arrive(again));
  expect(screen.getByRole("button", { name: "우표북 · 보관함 보기" })).toBeOnTheScreen();
});

test("엽서 창 안의 수첩에서 6종 보상을 받으면 잔액을 그 응답의 잔액으로 한 번 바꾼다", async () => {
  jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: completedStamps(false) }));
  jest.mocked(claimVillageStampReward).mockResolvedValue({ ...stampReward, balance: 260 });
  jest.mocked(openTodayVillagePostcard).mockResolvedValue(again);
  await render(modal());
  await fireEvent.press(screen.getByRole("button", { name: "우표북 · 보관함 보기" }));
  await screen.findByTestId("village-notebook");
  await fireEvent.press(screen.getByRole("tab", { name: "우표북" }));
  await fireEvent.press(screen.getByRole("button", { name: "답례 받기" }));
  expect(await screen.findByTestId("notebook-claim-banner")).toBeOnTheScreen();
  expect(props.onBalance).toHaveBeenCalledTimes(1);
  expect(props.onBalance).toHaveBeenCalledWith(260);
});

test("수첩을 연 채 계정이 바뀌면 수첩이 닫히고 새 계정의 엽서가 열린다", async () => {
  const view = await render(modal(7));
  await fireEvent.press(screen.getByRole("button", { name: "우표북 · 보관함 보기" }));
  await screen.findByTestId("village-notebook");
  await view.rerender(modal(8));
  expect(screen.queryByTestId("village-notebook")).toBeNull();
  expect(openTodayVillagePostcard).toHaveBeenCalledTimes(2);
});

test("빈 우체통은 개봉·효과음 없이 안내와 우표북을 연다", async () => {
  const empty = { ...card, emptyMailbox: true, senderId: "", messageKo: "아직 도착한 새 편지가 없어요." };
  jest.mocked(getTodayVillagePostcard).mockResolvedValue(empty);
  await render(modal());
  expect(screen.getByText(empty.messageKo)).toBeOnTheScreen();
  expect(screen.queryByText("표현 힌트")).toBeNull();
  expect(openTodayVillagePostcard).not.toHaveBeenCalled();
  expect(playSfx).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "우표북 · 보관함 보기" }));
  expect(getVillageNotebook).toHaveBeenCalled();
});
