import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import NpcMissionSheet from "@/components/home/npc-mission-sheet";
import { clearToast } from "@/components/toast";
import { getSavedExpressions, getTodayNpcMission, lookupNpcWord, saveExpression } from "@/lib/api";
import { resetNpcRevisitCounters } from "@/lib/npc-revisit-lines";
import type { NpcMissionSession, NpcWordLookupResponse } from "@/lib/types";
import { friendshipOf, mission as baseMission } from "../__fixtures__/npc-mission";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  ApiError: jest.requireActual("@/lib/api/http").ApiError, getTodayNpcMission: jest.fn(), replyNpcMission: jest.fn(),
  requestNpcLaroopChance: jest.fn(), getSavedExpressions: jest.fn(), saveExpression: jest.fn(), lookupNpcWord: jest.fn()
}));

const mission: NpcMissionSession = { ...baseMission, friendship: friendshipOf(2, "인사하는 사이", 4, 8) };
const explained: NpcWordLookupResponse = { expression: "letter", partOfSpeechKo: "명사", meaningKo: "편지",
  exampleEn: "I wrote a letter.", exampleKo: "편지를 썼어요." };
const sheet = () => <NpcMissionSheet npcId="oliver" userId={7} onBalance={jest.fn()} onReaction={jest.fn()} onClose={jest.fn()} />;
const card = () => screen.queryByTestId("npc-word-card");
async function reveal() {
  const skip = screen.queryByRole("button", { name: "대사 모두 보기" });
  if (skip) await fireEvent.press(skip);
}

beforeEach(() => {
  clearToast();
  resetNpcRevisitCounters();
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.mocked(getTodayNpcMission).mockReset().mockResolvedValue(mission);
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(saveExpression).mockReset();
  jest.mocked(lookupNpcWord).mockReset().mockResolvedValue(explained);
});
afterEach(() => jest.restoreAllMocks());

test("대화창의 단어를 누르면 대화는 그대로 두고 대화창 위에 풀이 카드를 띄우며 닫을 수 있다", async () => {
  await render(sheet());
  await reveal();
  await fireEvent.press(screen.getByText("letter"));
  expect(lookupNpcWord).toHaveBeenCalledWith({ word: "letter", sentenceEn: mission.openingEn, sentenceKo: mission.openingKo });
  expect(within(screen.getByTestId("npc-word-card")).getByText(explained.meaningKo)).toBeOnTheScreen();
  expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
  expect(within(screen.getByTestId("npc-mission-dialog")).queryByTestId("npc-word-card")).toBeNull();
  expect(screen.queryByTestId("dialogue-choice-bubble")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "단어 풀이 닫기" }));
  expect(card()).toBeNull();
  expect(screen.getByTestId("dialogue-choice-bubble")).toBeOnTheScreen();
});

test("답장 쓰기의 이웃 말에서도 풀이를 열고, 라룹이 찬스와는 하나만 열리며, 화면을 바꾸면 닫힌다", async () => {
  await render(sheet());
  await reveal();
  await fireEvent.press(screen.getByRole("button", { name: "답장 쓰기" }));
  const word = () => fireEvent.press(within(screen.getByTestId("npc-mission-compose-quote")).getByText("letter"));
  await word();
  expect(card()).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "라룹이 찬스" }));
  expect(card()).toBeNull();
  expect(screen.getByTestId("npc-laroop-card")).toBeOnTheScreen();
  await word();
  expect(card()).toBeOnTheScreen();
  expect(screen.queryByTestId("npc-laroop-card")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "돌아가기" }));
  expect(card()).toBeNull();
});

test("▼로 다음 대사로 넘기면 풀이 카드가 닫힌다", async () => {
  jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission,
    turns: [{ ...mission.turns[0], messageEn: "Hello there. The weather is lovely today, so I walked all the way to the harbor and back again. Who is the letter for?",
      translationKo: "안녕하세요. 오늘 날씨가 좋아서 항구까지 걸어갔다 왔어요. 누구에게 보내는 편지인가요?" }] });
  await render(sheet());
  await reveal();
  await fireEvent.press(screen.getByText("Hello"));
  expect(card()).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "다음 대사" }));
  expect(card()).toBeNull();
  expect(screen.queryByText("Hello")).toBeNull();
});

test("늦게 온 풀이는 닫은 카드를 다시 열지 않는다", async () => {
  let resolve!: (value: NpcWordLookupResponse) => void;
  jest.mocked(lookupNpcWord).mockReturnValue(new Promise((done) => { resolve = done; }));
  await render(sheet());
  await reveal();
  await fireEvent.press(screen.getByText("letter"));
  await fireEvent.press(screen.getByRole("button", { name: "단어 풀이 닫기" }));
  await act(async () => { resolve(explained); });
  expect(card()).toBeNull();
});
