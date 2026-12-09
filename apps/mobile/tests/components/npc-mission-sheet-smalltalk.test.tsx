// 이웃 대화창의 '가볍게 수다 떨기'(2026-12-06, NPC 인터랙션 2-3): 영작 없이 이웃의 일상 질문에 두 선택지 중 하나를 골라 1~2탭으로 마치는 스몰톡.
// 질문·반응은 기존 대화창 타자기·블립·번역 칩으로 말하고, 답례·관계 여운은 숫자 없이 은은한 한 줄로만 비친다.
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import NpcMissionSheet from "@/components/home/npc-mission-sheet";
import { TYPE_CHAR_MS, TYPE_SENTENCE_PAUSE_MS } from "@/components/dialogue/typewriter";
import { ApiError } from "@/lib/api/http";
import { getSavedExpressions, getTodayNpcMission, submitNpcSmalltalk } from "@/lib/api";
import { playNpcCharBlip } from "@/lib/audio/npc-voice";
import type { NpcMissionSession, NpcSmalltalkPrompt, NpcSmalltalkReplyResponse } from "@/lib/types";
import { clearToast } from "@/components/toast";
import { mission } from "../__fixtures__/npc-mission";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  ApiError: jest.requireActual("@/lib/api/http").ApiError, getTodayNpcMission: jest.fn(), replyNpcMission: jest.fn(),
  submitNpcSmalltalk: jest.fn(), getSavedExpressions: jest.fn(), saveExpression: jest.fn()
}));
jest.mock("@/lib/audio/npc-voice", () => ({
  playNpcCharBlip: jest.fn(), cancelNpcVoice: jest.fn(), preloadNpcVoice: jest.fn(), isEmphasizedChar: jest.fn(() => false)
}));

const props = { npcId: "oliver" as const, onBalance: jest.fn(), onReaction: jest.fn(), onClose: jest.fn() };
const sheet = () => <NpcMissionSheet {...props} userId={7} />;

const chat: NpcSmalltalkPrompt = {
  key: "oliver_morning_drink", promptEn: "Coffee or tea to start the day?", promptKo: "하루를 시작할 땐 커피야, 차야?", completed: false,
  options: [{ key: "coffee", labelKo: "따뜻한 커피", labelEn: "Warm coffee" }, { key: "tea", labelKo: "향긋한 차", labelEn: "Fragrant tea" }]
};
const withChat = (smalltalk: NpcSmalltalkPrompt | null | undefined, patch: Partial<NpcMissionSession> = {}): NpcMissionSession =>
  ({ ...mission, ...patch, smalltalk });
const reply = (patch: Partial<NpcSmalltalkReplyResponse> = {}): NpcSmalltalkReplyResponse => ({
  replyEn: "Coffee it is! Fresh beans make morning walks even better.", replyKo: "커피구나! 갓 내린 커피가 있으면 아침 산책이 더 좋아지지.",
  session: withChat({ ...chat, completed: true }), balance: 125, rewarded: true, leveledUp: false, ...patch
});

// 선택지·여운 문구에 점수·보상 이름·레벨이 비치면 안 된다
const META = /[+＋]\s*\d|\d\s*룹|Lv\.|우정\s*\+|\d\s*\/\s*\d|보너스|총 \+/;
const button = (name: string) => screen.getByRole("button", { name });
const queryButton = (name: string) => screen.queryByRole("button", { name });
const userTurn = (turnNo: number) => ({ ...mission.turns[0], turnNo, speaker: "USER" as const, messageEn: "Hi!", translationKo: null });

/** NPC 대사가 한 글자씩 나오는 중이면 눌러 바로 다 보이게 한다(선택지 말풍선이 뜬다) */
async function skipTyping() {
  for (let i = 0; i < 20; i += 1) {
    const panel = screen.queryByRole("button", { name: "대사 모두 보기" }) ?? screen.queryByRole("button", { name: "다음 대사" });
    if (!panel) return;
    await fireEvent.press(panel);
  }
}
/** 가볍게 수다 떨기를 눌러 이웃의 질문을 끝까지 듣는다 */
async function startChat() {
  await skipTyping();
  await fireEvent.press(button("가볍게 수다 떨기"));
  await skipTyping();
}
async function typeFor(ms: number) {
  for (let t = 0; t < ms; t += 10) {
    await act(async () => {
      jest.advanceTimersByTime(10);
    });
  }
}

beforeEach(() => {
  clearToast();
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.mocked(getTodayNpcMission).mockReset().mockResolvedValue(withChat(chat));
  jest.mocked(submitNpcSmalltalk).mockReset().mockResolvedValue(reply());
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("가볍게 수다 떨기 선택지", () => {
  test("미완료 스몰톡이 있으면 답장 쓰기·대화 내역·그만 말하기와 함께 나란히 뜬다", async () => {
    await render(sheet());
    expect(queryButton("가볍게 수다 떨기")).toBeNull(); // 대사를 다 말하기 전에는 선택지가 없다
    await skipTyping();
    for (const name of ["답장 쓰기", "가볍게 수다 떨기", "대화 내역", "그만 말하기"]) expect(button(name)).toBeOnTheScreen();
  });

  test.each([
    ["오늘 이미 마친 스몰톡", { ...chat, completed: true }],
    ["스몰톡 없음(null)", null],
    ["옛 서버 응답(smalltalk 필드 없음)", undefined],
    ["선택지가 비어 있는 스몰톡", { ...chat, options: [] }]
  ])("%s이면 선택지에 없고 나머지는 그대로다", async (_name, smalltalk) => {
    jest.mocked(getTodayNpcMission).mockResolvedValue(withChat(smalltalk));
    await render(sheet());
    await skipTyping();
    expect(queryButton("가볍게 수다 떨기")).toBeNull();
    for (const name of ["답장 쓰기", "대화 내역", "그만 말하기"]) expect(button(name)).toBeOnTheScreen();
  });

  test("옛 서버 응답 그대로(필드 자체가 없는 객체)도 안전하다", async () => {
    const { smalltalk: _omit, ...legacy } = withChat(chat) as NpcMissionSession & { smalltalk?: unknown };
    jest.mocked(getTodayNpcMission).mockResolvedValue(legacy as NpcMissionSession);
    await render(sheet());
    await skipTyping();
    expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
    expect(queryButton("가볍게 수다 떨기")).toBeNull();
  });

  test("오늘 3턴을 다 나누면 안 한 스몰톡이 남아 있어도 가볍게 수다 떨기·답장 쓰기는 없고 대화 내역 · 잘 가!만 뜬다", async () => {
    const turns = [...mission.turns, ...Array.from({ length: 3 }, (_, i) => userTurn(i + 2))];
    jest.mocked(getTodayNpcMission).mockResolvedValue(withChat(chat, { turns: [...turns, { ...mission.turns[0], turnNo: 99 }] }));
    await render(sheet());
    await skipTyping();
    expect(queryButton("가볍게 수다 떨기")).toBeNull();
    expect(queryButton("선물 건네기")).toBeNull();
    expect(queryButton("답장 쓰기")).toBeNull();
    expect(button("대화 내역")).toBeOnTheScreen();
    expect(button("잘 가!")).toBeOnTheScreen();
  });
});

describe("스몰톡 흐름", () => {
  test("질문을 말한 뒤에야 두 선택지와 돌아가기가 뜨고, 번역은 처음엔 숨겨져 있다", async () => {
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("가볍게 수다 떨기"));
    // 질문은 기존 대화창이 한 글자씩 친다: 다 말하기 전에는 선택지가 없다
    expect(queryButton("따뜻한 커피")).toBeNull();
    expect(queryButton("돌아가기")).toBeNull();
    await skipTyping();
    expect(screen.getByText(chat.promptEn)).toBeOnTheScreen();
    expect(screen.queryByText(chat.promptKo)).toBeNull();
    await fireEvent.press(button("번역 보기"));
    expect(screen.getByText(chat.promptKo)).toBeOnTheScreen();
    for (const name of ["따뜻한 커피", "향긋한 차", "돌아가기"]) expect(button(name)).toBeOnTheScreen();
    // 영작 입력창·답장 선택지는 없다
    expect(queryButton("답장 쓰기")).toBeNull();
    expect(screen.queryByLabelText("영어 답장")).toBeNull();
    expect(screen.queryByText(META)).toBeNull();
  });

  test("질문을 글자마다 이웃의 블립으로 말한다", async () => {
    await render(sheet());
    await typeFor((TYPE_CHAR_MS + TYPE_SENTENCE_PAUSE_MS) * 3 + TYPE_CHAR_MS * 40);
    await fireEvent.press(button("가볍게 수다 떨기"));
    jest.mocked(playNpcCharBlip).mockClear();
    await typeFor((TYPE_CHAR_MS + TYPE_SENTENCE_PAUSE_MS) * 3 + TYPE_CHAR_MS * chat.promptEn.length);
    const typed = jest.mocked(playNpcCharBlip).mock.calls.map(([npc, char]) => (npc === "oliver" ? char : "?")).join("");
    expect(typed).toBe(chat.promptEn);
    expect(button("따뜻한 커피")).toBeOnTheScreen();
  });

  test("싱그러운 돌봄 버프로 받은 보너스 룹은 답례 토스트 아래 줄로 함께 알린다", async () => {
    jest.mocked(submitNpcSmalltalk).mockResolvedValue(reply({ furnitureBuffBonus: 8 }));
    await render(sheet());
    await startChat();
    await fireEvent.press(button("따뜻한 커피"));
    await skipTyping();
    expect(within(screen.getByTestId("toast")).getByText(["이웃이 작은 룹을 건넸어요.", "(+8룹 싱그러운 돌봄 버프!)"].join(String.fromCharCode(10)))).toBeOnTheScreen();
  });

  test("선택지를 한 번 누르면 반응을 말하고, 은은한 답례 한 줄·조용한 잔액 갱신·세션 교체로 이어진다", async () => {
    await render(sheet());
    await startChat();
    await fireEvent.press(button("따뜻한 커피"));
    expect(submitNpcSmalltalk).toHaveBeenCalledTimes(1);
    expect(submitNpcSmalltalk).toHaveBeenCalledWith("oliver", "coffee");
    await skipTyping();
    expect(screen.getByText(reply().replyEn)).toBeOnTheScreen();
    expect(screen.queryByText(reply().replyKo)).toBeNull();
    await fireEvent.press(button("번역 보기"));
    expect(screen.getByText(reply().replyKo)).toBeOnTheScreen();
    expect(screen.getByText("이웃이 작은 룹을 건넸어요.")).toBeOnTheScreen();
    expect(screen.queryByText(META)).toBeNull();
    expect(props.onBalance).toHaveBeenCalledTimes(1);
    expect(props.onBalance).toHaveBeenCalledWith(125);
    expect(props.onReaction).toHaveBeenLastCalledWith("Talk");
    // 반응을 다 말하면 일반 대화 선택지로 이어지고, 마친 스몰톡은 다시 권하지 않는다
    for (const name of ["답장 쓰기", "대화 내역", "그만 말하기"]) expect(button(name)).toBeOnTheScreen();
    expect(queryButton("가볍게 수다 떨기")).toBeNull();
    expect(queryButton("따뜻한 커피")).toBeNull();
  });

  test("반응을 말하는 동안에는 이어지는 선택지가 뜨지 않고 다 말해야 뜬다", async () => {
    await render(sheet());
    await startChat();
    await fireEvent.press(button("향긋한 차"));
    expect(submitNpcSmalltalk).toHaveBeenCalledWith("oliver", "tea");
    expect(queryButton("답장 쓰기")).toBeNull();
    await skipTyping();
    expect(button("답장 쓰기")).toBeOnTheScreen();
  });

  test("가까워진 변화(레벨업)는 숫자 없이 여운 한 줄이고 놀란 리액션을 보인다", async () => {
    jest.mocked(submitNpcSmalltalk).mockResolvedValue(reply({ leveledUp: true }));
    await render(sheet());
    await startChat();
    await fireEvent.press(button("따뜻한 커피"));
    await skipTyping();
    expect(screen.getByText("한결 가까워졌어요. 이웃이 작은 룹도 건넸어요.")).toBeOnTheScreen();
    expect(screen.queryByText(META)).toBeNull();
    expect(props.onReaction).toHaveBeenLastCalledWith("Surprised");
  });

  test("답례만 없는 반응(보상 없음)은 여운 한 줄 없이 말만 하고, 잔액이 없으면 갱신하지 않는다", async () => {
    jest.mocked(submitNpcSmalltalk).mockResolvedValue(reply({ rewarded: false, leveledUp: false, balance: null }));
    await render(sheet());
    await startChat();
    await fireEvent.press(button("따뜻한 커피"));
    await skipTyping();
    expect(screen.getByText(reply().replyEn)).toBeOnTheScreen();
    expect(screen.queryByText(/작은 룹|한결 가까워진/)).toBeNull();
    expect(props.onBalance).not.toHaveBeenCalled();
    expect(props.onReaction).toHaveBeenLastCalledWith("Talk");
  });

  test("반응 뒤 답장 쓰기로 이어 갈 수 있다", async () => {
    await render(sheet());
    await startChat();
    await fireEvent.press(button("따뜻한 커피"));
    await skipTyping();
    await fireEvent.press(button("답장 쓰기"));
    expect(screen.getByLabelText("영어 답장")).toBeOnTheScreen();
  });

  test("돌아가기를 누르면 보낸 것 없이 평소 대화 선택지로 돌아오고 스몰톡은 아직 권한다", async () => {
    await render(sheet());
    await startChat();
    await fireEvent.press(button("돌아가기"));
    expect(submitNpcSmalltalk).not.toHaveBeenCalled();
    await skipTyping();
    expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
    for (const name of ["답장 쓰기", "가볍게 수다 떨기", "대화 내역", "그만 말하기"]) expect(button(name)).toBeOnTheScreen();
    expect(props.onBalance).not.toHaveBeenCalled();
  });

  test("보내는 동안 선택지를 연달아 눌러도 한 번만 보내고 끝날 때까지 누를 수 없다", async () => {
    let finish: (value: NpcSmalltalkReplyResponse) => void = () => {};
    jest.mocked(submitNpcSmalltalk).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await render(sheet());
    await startChat();
    await fireEvent.press(button("따뜻한 커피"));
    await fireEvent.press(button("따뜻한 커피"));
    await fireEvent.press(button("향긋한 차"));
    await fireEvent.press(button("돌아가기"));
    expect(submitNpcSmalltalk).toHaveBeenCalledTimes(1);
    expect(button("따뜻한 커피")).toBeDisabled();
    expect(button("돌아가기")).toBeDisabled();
    await act(async () => finish(reply()));
    await skipTyping();
    expect(screen.getByText(reply().replyEn)).toBeOnTheScreen();
    expect(props.onBalance).toHaveBeenCalledTimes(1);
  });

  test("보내지 못하면 안내와 함께 다시 고를 수 있고, 다시 고르면 이어진다", async () => {
    jest.mocked(submitNpcSmalltalk).mockRejectedValueOnce(new ApiError("서버 오류", 500));
    await render(sheet());
    await startChat();
    await fireEvent.press(button("따뜻한 커피"));
    expect(screen.getByText("이야기를 전하지 못했어요. 다시 골라 주세요.")).toBeOnTheScreen();
    expect(screen.getByText(chat.promptEn)).toBeOnTheScreen();
    expect(props.onBalance).not.toHaveBeenCalled();
    expect(button("향긋한 차")).toBeEnabled();
    expect(button("돌아가기")).toBeEnabled();
    await fireEvent.press(button("따뜻한 커피"));
    expect(submitNpcSmalltalk).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("이야기를 전하지 못했어요. 다시 골라 주세요.")).toBeNull();
    await skipTyping();
    expect(screen.getByText(reply().replyEn)).toBeOnTheScreen();
    expect(props.onBalance).toHaveBeenCalledWith(125);
  });

  test("오류 뒤 돌아가기로 평소 대화로 나갈 수 있다", async () => {
    jest.mocked(submitNpcSmalltalk).mockRejectedValueOnce(new Error("offline"));
    await render(sheet());
    await startChat();
    await fireEvent.press(button("향긋한 차"));
    await fireEvent.press(button("돌아가기"));
    await skipTyping();
    expect(screen.queryByText("이야기를 전하지 못했어요. 다시 골라 주세요.")).toBeNull();
    expect(button("가볍게 수다 떨기")).toBeOnTheScreen();
  });

  test("손님(로그인 전)에게는 스몰톡 없이 로그인 안내만 있다", async () => {
    await render(<NpcMissionSheet {...props} userId={null} />);
    expect(queryButton("가볍게 수다 떨기")).toBeNull();
    expect(button("로그인하기")).toBeOnTheScreen();
  });
});
