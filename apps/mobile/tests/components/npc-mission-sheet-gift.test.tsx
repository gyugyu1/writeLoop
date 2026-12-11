// 이웃 대화창의 '선물 건네기'(2026-12-06, NPC 인터랙션 3-1): 보관 중인 옷·가구를 골라 한 번 더 확인한 뒤 건네면,
// 이웃이 기존 대화창(타자기·블립·최초 숨김 번역)으로 감사 인사를 하고 숫자 없는 은은한 여운 한 줄만 비춘다.
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import NpcMissionSheet from "@/components/home/npc-mission-sheet";
import { TYPE_CHAR_MS, TYPE_SENTENCE_PAUSE_MS } from "@/components/dialogue/typewriter";
import { ApiError } from "@/lib/api/http";
import { getNpcGiftCandidates, getSavedExpressions, getTodayNpcMission, submitNpcGift } from "@/lib/api";
import { playNpcCharBlip } from "@/lib/audio/npc-voice";
import type { LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import type {
  NpcGiftCandidate, NpcGiftCandidatesResponse, NpcGiftReplyResponse, NpcKeepsake, NpcMissionSession, Wardrobe
} from "@/lib/types";
import { clearToast } from "@/components/toast";
import { friendshipOf, mission as baseMission } from "../__fixtures__/npc-mission";

// 선물 건네기는 우정 Lv.2부터 열리므로, 이 파일의 이웃은 Lv.2(인사하는 사이)로 시작한다
const mission: NpcMissionSession = { ...baseMission, friendship: friendshipOf(2, "인사하는 사이", 4, 8) };

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  ApiError: jest.requireActual("@/lib/api/http").ApiError, getTodayNpcMission: jest.fn(), replyNpcMission: jest.fn(),
  submitNpcSmalltalk: jest.fn(), getNpcGiftCandidates: jest.fn(), submitNpcGift: jest.fn(),
  getSavedExpressions: jest.fn(), saveExpression: jest.fn()
}));
jest.mock("@/lib/audio/npc-voice", () => ({
  playNpcCharBlip: jest.fn(), cancelNpcVoice: jest.fn(), preloadNpcVoice: jest.fn(), isEmphasizedChar: jest.fn(() => false)
}));

const props = {
  npcId: "oliver" as const, onBalance: jest.fn(), onReaction: jest.fn(), onClose: jest.fn(), onSession: jest.fn(), onGiftHandoff: jest.fn(),
  onWardrobeChange: jest.fn(), onLayoutChange: jest.fn()
};
const sheet = (userId: number | null = 7) => <NpcMissionSheet {...props} userId={userId} />;

const cap: NpcGiftCandidate = { kind: "wearable", itemType: "capOrange", itemId: "capOrange", nameKo: "주황 야구모자" };
const bed: NpcGiftCandidate = { kind: "furniture", itemType: "walnutBed", itemId: "walnutBed-2", nameKo: "호두 침대" };
const candidates = (patch: Partial<NpcGiftCandidatesResponse> = {}): NpcGiftCandidatesResponse =>
  ({ giftGivenToday: false, candidates: [cap, bed], ...patch });
const keepsake: NpcKeepsake = {
  key: "oliver-cloud-compass", nameKo: "올리버의 구름 나침반", nameEn: "Oliver's Cloud Compass",
  descriptionKo: "구름 위에서도 길을 잃지 않게 해 주는 나침반이에요.", receivedDate: "2026-12-06", futureFurnitureItemId: null
};
const wardrobe: Wardrobe = { items: [{ type: "capBlue", slot: "hat", acquiredAt: "2026-12-01T00:00:00Z" }], equipped: {} as Wardrobe["equipped"] };
const layout = { items: [], stored: [] } as unknown as LobbyLayout;
const giftSession = (patch: Partial<NpcMissionSession> = {}): NpcMissionSession => ({ ...mission, giftGivenToday: true, ...patch });
const reply = (patch: Partial<NpcGiftReplyResponse> = {}): NpcGiftReplyResponse => ({
  replyEn: "Oh, how lovely! I will wear it on every walk.", replyKo: "와, 정말 멋져! 산책할 때마다 쓸게.",
  reactionTier: "NORMAL", session: giftSession(), balance: 130, leveledUp: false, grantedKeepsake: null, wardrobe, layout: null, ...patch
});

// 선택지·여운 문구에 점수·보상 이름·레벨·취향 등급이 비치면 안 된다
const META = /[+＋]\s*\d|룹|Lv\.|우정\s*\+|\d\s*\/\s*\d|보너스|총 \+|FAVORITE|LIKED|NORMAL|취향|좋아하는 선물|점수/;
const button = (name: string) => screen.getByRole("button", { name });
const queryButton = (name: string) => screen.queryByRole("button", { name });

async function skipTyping() {
  for (let i = 0; i < 20; i += 1) {
    const panel = screen.queryByRole("button", { name: "대사 모두 보기" }) ?? screen.queryByRole("button", { name: "다음 대사" });
    if (!panel) return;
    await fireEvent.press(panel);
  }
}
/** 선물 건네기를 눌러 후보 목록까지 연다 */
async function openGifts() {
  await skipTyping();
  await fireEvent.press(button("선물 건네기"));
  await screen.findByText(/보관 중인 옷이나 가구를 골라/);
}
/** 시트를 열고 후보 목록에서 하나를 골라 '건넬까요?' 확인 화면까지 간다 */
async function pickAndAsk(name: string) {
  const view = await render(sheet());
  await openGifts();
  await fireEvent.press(button(name));
  return view;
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
  jest.mocked(getTodayNpcMission).mockReset().mockResolvedValue(mission);
  jest.mocked(getNpcGiftCandidates).mockReset().mockResolvedValue(candidates());
  jest.mocked(submitNpcGift).mockReset().mockResolvedValue(reply());
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("선물 건네기 선택지", () => {
  test("오늘 아직 선물하지 않았으면 답장 쓰기·대화 내역·그만 말하기와 함께 나란히 뜬다(대사를 다 말한 뒤)", async () => {
    await render(sheet());
    expect(queryButton("선물 건네기")).toBeNull();
    await skipTyping();
    for (const name of ["답장 쓰기", "선물 건네기", "대화 내역", "그만 말하기"]) expect(button(name)).toBeOnTheScreen();
  });

  test("우정 Lv.1이면 선물 건네기 선택지가 아예 없고 잠금 표시·안내도 없다(나머지 선택지는 그대로)", async () => {
    jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, friendship: friendshipOf(1, "처음 만난 사이", 1, 4) });
    await render(sheet());
    await skipTyping();
    expect(queryButton("선물 건네기")).toBeNull();
    expect(screen.queryByText(/선물|Lv\.|🔒|잠금|필요/)).toBeNull();
    for (const name of ["답장 쓰기", "대화 내역", "그만 말하기"]) expect(button(name)).toBeOnTheScreen();
  });

  test("우정 정보가 없으면(미로드·옛 응답) 선물 건네기 선택지를 숨긴다", async () => {
    jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, friendship: null });
    await render(sheet());
    await skipTyping();
    expect(queryButton("선물 건네기")).toBeNull();
    expect(screen.queryByText(/선물|Lv\.|🔒|잠금|필요/)).toBeNull();
  });

  test.each([2, 3, 5])("우정 Lv.%i이면 선물 건네기 선택지가 뜨고 눌러 후보 목록으로 갈 수 있다", async (level) => {
    jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, friendship: friendshipOf(level, "이웃", 4, 8) });
    await render(sheet());
    await openGifts();
    expect(getNpcGiftCandidates).toHaveBeenCalledTimes(1);
  });

  test("오늘 이미 선물했으면(giftGivenToday true) 선택지에서 빠지고 나머지는 그대로다", async () => {
    jest.mocked(getTodayNpcMission).mockResolvedValue(giftSession());
    await render(sheet());
    await skipTyping();
    expect(queryButton("선물 건네기")).toBeNull();
    for (const name of ["답장 쓰기", "대화 내역", "그만 말하기"]) expect(button(name)).toBeOnTheScreen();
  });

  test("옛 서버 응답(giftGivenToday 필드 없음)은 선물을 건넬 수 있는 것으로 본다", async () => {
    await render(sheet());
    await skipTyping();
    expect(button("선물 건네기")).toBeOnTheScreen();
  });

  // 대화를 다 나눈 뒤에도 오늘 아직 건네지 않은 선물은 계속 건넬 수 있다(2026-12-11 M3-a-B)
  test("오늘 3턴을 다 나누면 답장 쓰기·수다는 없고, 선물을 건넬 수 있는 우정이면 선물 건네기와 대화 내역 · 잘 가!가 뜬다", async () => {
    const user = (turnNo: number) => ({ ...mission.turns[0], turnNo, speaker: "USER" as const, messageEn: "Hi!", translationKo: null });
    const turns = [...mission.turns, ...Array.from({ length: 3 }, (_, i) => user(i + 2)), { ...mission.turns[0], turnNo: 99 }];
    jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, turns });
    await render(sheet());
    await skipTyping();
    expect(button("선물 건네기")).toBeOnTheScreen();
    expect(queryButton("가볍게 수다 떨기")).toBeNull();
    expect(queryButton("답장 쓰기")).toBeNull();
    expect(button("대화 내역")).toBeOnTheScreen();
    expect(button("잘 가!")).toBeOnTheScreen();
    // 누르면 대화를 마친 뒤에도 선물 고르기가 열린다
    await fireEvent.press(button("선물 건네기"));
    expect(getNpcGiftCandidates).toHaveBeenCalledTimes(1);
  });

  test("손님(로그인 전)에게는 선물 없이 로그인 안내만 있다", async () => {
    await render(sheet(null));
    expect(queryButton("선물 건네기")).toBeNull();
    expect(button("로그인하기")).toBeOnTheScreen();
    expect(getNpcGiftCandidates).not.toHaveBeenCalled();
  });
});

describe("후보 고르기", () => {
  test("누르면 후보를 한 번 조회하고 보관 중인 옷·가구를 이름과 종류로 보인다(점수·취향 힌트 없음)", async () => {
    let finish: (value: NpcGiftCandidatesResponse) => void = () => {};
    jest.mocked(getNpcGiftCandidates).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("선물 건네기"));
    expect(screen.getByLabelText("건넬 수 있는 것 불러오는 중")).toBeOnTheScreen();
    expect(getNpcGiftCandidates).toHaveBeenCalledTimes(1);
    expect(getNpcGiftCandidates).toHaveBeenCalledWith("oliver");
    await act(async () => finish(candidates()));
    expect(button("주황 야구모자")).toBeOnTheScreen();
    expect(button("호두 침대")).toBeOnTheScreen();
    expect(screen.getByText("옷")).toBeOnTheScreen();
    expect(screen.getByText("가구")).toBeOnTheScreen();
    expect(screen.queryByLabelText("건넬 수 있는 것 불러오는 중")).toBeNull();
    expect(screen.queryByText(META)).toBeNull();
    expect(submitNpcGift).not.toHaveBeenCalled();
    // 영작 입력창·평소 선택지는 없다
    expect(screen.queryByLabelText("영어 답장")).toBeNull();
    expect(queryButton("답장 쓰기")).toBeNull();
  });

  test("후보가 없으면 안내와 돌아가기만 있고, 돌아가기로 평소 선택지에 돌아온다", async () => {
    jest.mocked(getNpcGiftCandidates).mockResolvedValue(candidates({ candidates: [] }));
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("선물 건네기"));
    expect(await screen.findByText("지금 건넬 수 있는 보관 중인 옷이나 가구가 없어요.")).toBeOnTheScreen();
    await fireEvent.press(button("돌아가기"));
    await skipTyping();
    expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
    for (const name of ["답장 쓰기", "선물 건네기", "대화 내역", "그만 말하기"]) expect(button(name)).toBeOnTheScreen();
    expect(submitNpcGift).not.toHaveBeenCalled();
  });

  test("서버가 오늘 이미 건넸다고 하면 안내하고 세션에 반영해 선택지에서 뺀다", async () => {
    jest.mocked(getNpcGiftCandidates).mockResolvedValue(candidates({ giftGivenToday: true, candidates: [] }));
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("선물 건네기"));
    expect(await screen.findByText("오늘은 이미 선물을 건넸어요. 내일 또 건네 보세요.")).toBeOnTheScreen();
    await fireEvent.press(button("돌아가기"));
    await skipTyping();
    expect(queryButton("선물 건네기")).toBeNull();
  });

  test("불러오지 못하면 안내와 다시 불러오기·돌아가기가 있고, 다시 누르면 이어진다", async () => {
    jest.mocked(getNpcGiftCandidates).mockRejectedValueOnce(new Error("offline"));
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("선물 건네기"));
    expect(await screen.findByText("건넬 수 있는 것을 불러오지 못했어요.")).toBeOnTheScreen();
    expect(button("돌아가기")).toBeOnTheScreen();
    await fireEvent.press(button("다시 불러오기"));
    expect(getNpcGiftCandidates).toHaveBeenCalledTimes(2);
    expect(await screen.findByText(/보관 중인 옷이나 가구를 골라/)).toBeOnTheScreen();
    expect(screen.queryByText("건넬 수 있는 것을 불러오지 못했어요.")).toBeNull();
  });

  test("목록을 기다리다 돌아가면 늦게 온 후보 응답은 버린다", async () => {
    let finish: (value: NpcGiftCandidatesResponse) => void = () => {};
    jest.mocked(getNpcGiftCandidates).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("선물 건네기"));
    await fireEvent.press(button("돌아가기"));
    await act(async () => finish(candidates()));
    expect(screen.queryByText(/보관 중인 옷이나 가구를 골라/)).toBeNull();
    expect(screen.queryByRole("button", { name: "주황 야구모자" })).toBeNull();
  });
});

describe("확인 뒤 건네기", () => {
  test("하나를 고르면 바로 건네지 않고 소모 안내와 함께 한 번 더 묻는다", async () => {
    await pickAndAsk("주황 야구모자");
    expect(screen.getByText("주황 야구모자를 건넬까요?")).toBeOnTheScreen();
    expect(screen.getByText(/보관함에서 사라지고/)).toBeOnTheScreen();
    expect(button("건네기")).toBeEnabled();
    expect(button("다시 고르기")).toBeEnabled();
    expect(submitNpcGift).not.toHaveBeenCalled();
    expect(screen.queryByText(META)).toBeNull();
  });

  test("받침에 맞는 조사로 묻는다(침대 → 를)", async () => {
    await pickAndAsk("호두 침대");
    expect(screen.getByText("호두 침대를 건넬까요?")).toBeOnTheScreen();
  });

  test("다시 고르기를 누르면 보낸 것 없이 목록으로 돌아온다", async () => {
    await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("다시 고르기"));
    expect(button("호두 침대")).toBeOnTheScreen();
    expect(screen.queryByText("주황 야구모자를 건넬까요?")).toBeNull();
    expect(submitNpcGift).not.toHaveBeenCalled();
    expect(getNpcGiftCandidates).toHaveBeenCalledTimes(1);
  });

  test("건네기를 누르면 고른 옷의 종류와 id로 한 번 보내고, 평소 대화로 돌아와 이웃이 감사 인사를 한다", async () => {
    await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("건네기"));
    expect(submitNpcGift).toHaveBeenCalledTimes(1);
    expect(submitNpcGift).toHaveBeenCalledWith("oliver", { kind: "wearable", itemId: "capOrange" });
    await skipTyping();
    expect(screen.getByText(reply().replyEn)).toBeOnTheScreen();
    expect(screen.queryByText(reply().replyKo)).toBeNull(); // 번역은 처음 숨겨져 있다
    await fireEvent.press(button("번역 보기"));
    expect(screen.getByText(reply().replyKo)).toBeOnTheScreen();
    expect(screen.queryByText(META)).toBeNull();
    // 오늘은 이미 건넸으니 선물 선택지는 사라지고 나머지 대화는 이어진다
    for (const name of ["답장 쓰기", "대화 내역", "그만 말하기"]) expect(button(name)).toBeOnTheScreen();
    expect(queryButton("선물 건네기")).toBeNull();
    expect(props.onSession).toHaveBeenLastCalledWith(expect.objectContaining({ giftGivenToday: true }));
  });

  test("가구는 보관함 가구의 id로 보낸다", async () => {
    jest.mocked(submitNpcGift).mockResolvedValue(reply({ wardrobe: null, layout }));
    await pickAndAsk("호두 침대");
    await fireEvent.press(button("건네기"));
    expect(submitNpcGift).toHaveBeenCalledWith("oliver", { kind: "furniture", itemId: "walnutBed-2" });
  });

  test("번역은 다음 대사로 넘어가면 다시 숨는다(답장 쓰기를 다녀오면 평소 대사로 돌아간다)", async () => {
    await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("건네기"));
    await skipTyping();
    await fireEvent.press(button("번역 보기"));
    expect(screen.getByText(reply().replyKo)).toBeOnTheScreen();
    await fireEvent.press(button("대화 내역"));
    await fireEvent.press(button("돌아가기"));
    await skipTyping();
    expect(screen.getByText(mission.openingEn)).toBeOnTheScreen();
    expect(screen.queryByText(reply().replyEn)).toBeNull();
  });

  test("감사 대사를 글자마다 이웃의 블립으로 말하고, 다 말해야 선택지가 뜬다", async () => {
    await pickAndAsk("주황 야구모자");
    jest.mocked(playNpcCharBlip).mockClear();
    await fireEvent.press(button("건네기"));
    expect(queryButton("답장 쓰기")).toBeNull();
    await typeFor((TYPE_CHAR_MS + TYPE_SENTENCE_PAUSE_MS) * 4 + TYPE_CHAR_MS * reply().replyEn.length);
    const typed = jest.mocked(playNpcCharBlip).mock.calls.map(([npc, char]) => (npc === "oliver" ? char : "?")).join("");
    expect(typed).toBe(reply().replyEn);
    expect(button("답장 쓰기")).toBeOnTheScreen();
  });
});

describe("반응과 여운", () => {
  test("보통 선물은 여운 한 줄 없이 말만 하고 일반 대화 리액션이다", async () => {
    await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("건네기"));
    await skipTyping();
    expect(screen.queryByText(/한결 가까워진|애장품/)).toBeNull();
    expect(props.onReaction).toHaveBeenLastCalledWith("Talk");
    expect(props.onGiftHandoff).toHaveBeenCalledWith("player-to-npc");
  });

  test("LIKED 선물도 일반 대화 리액션이다", async () => {
    jest.mocked(submitNpcGift).mockResolvedValue(reply({ reactionTier: "LIKED" }));
    await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("건네기"));
    expect(props.onReaction).toHaveBeenLastCalledWith("Talk");
    expect(props.onGiftHandoff).toHaveBeenCalledWith("player-to-npc");
    expect(screen.queryByText(META)).toBeNull();
  });

  test("가장 좋아하는 선물(FAVORITE)이면 놀란 리액션이지만 등급 이름은 화면에 없다", async () => {
    jest.mocked(submitNpcGift).mockResolvedValue(reply({ reactionTier: "FAVORITE" }));
    await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("건네기"));
    await skipTyping();
    expect(props.onReaction).toHaveBeenLastCalledWith("Surprised");
    expect(screen.queryByText(META)).toBeNull();
  });

  test("가까워지면(leveledUp) 놀란 리액션과 숫자 없는 관계 여운 한 줄이 뜬다", async () => {
    jest.mocked(submitNpcGift).mockResolvedValue(reply({ leveledUp: true }));
    await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("건네기"));
    await skipTyping();
    expect(screen.getByText("한결 가까워졌어요.")).toBeOnTheScreen();
    expect(screen.queryByText(META)).toBeNull();
    expect(props.onReaction).toHaveBeenLastCalledWith("Surprised");
  });

  test("애장품을 받으면 놀란 리액션과 애장품 이름이 담긴 여운 한 줄이 뜨고 점수·레벨은 없다", async () => {
    const granted = reply({ grantedKeepsake: keepsake, leveledUp: true, session: giftSession({ grantedKeepsake: keepsake }) });
    jest.mocked(submitNpcGift).mockResolvedValue(granted);
    await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("건네기"));
    await skipTyping();
    expect(within(screen.getByTestId("toast")).getByText(["올리버가 소중한 애장품 '올리버의 구름 나침반'을 건네줬어요!", "한결 가까워졌어요."].join(String.fromCharCode(10)))).toBeOnTheScreen();
    expect(screen.queryByText(META)).toBeNull();
    expect(props.onReaction).toHaveBeenLastCalledWith("Surprised");
  });

  test("받침이 있는 이웃 이름에는 '이'를 붙인다(헤이즐이)", async () => {
    jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, npcId: "hazel", npcName: "헤이즐" });
    jest.mocked(submitNpcGift).mockResolvedValue(reply({
      grantedKeepsake: { ...keepsake, nameKo: "헤이즐의 별 모양 책갈피" },
      session: giftSession({ npcId: "hazel", npcName: "헤이즐" })
    }));
    await render(<NpcMissionSheet {...props} npcId="hazel" userId={7} />);
    await skipTyping();
    await fireEvent.press(button("선물 건네기"));
    await screen.findByText(/보관 중인 옷이나 가구를 골라/);
    await fireEvent.press(button("주황 야구모자"));
    await fireEvent.press(button("건네기"));
    await skipTyping();
    expect(screen.getByText("헤이즐이 소중한 애장품 '헤이즐의 별 모양 책갈피'를 건네줬어요!")).toBeOnTheScreen();
  });
});

describe("영작 대화·스몰톡에서 받은 애장품", () => {
  test("영작 답장 응답의 session.grantedKeepsake로도 같은 애장품 여운 한 줄이 뜬다", async () => {
    const { replyNpcMission } = jest.requireMock("@/lib/api") as { replyNpcMission: jest.Mock };
    const { cleared } = jest.requireActual("../__fixtures__/npc-mission") as typeof import("../__fixtures__/npc-mission");
    replyNpcMission.mockResolvedValue({ session: { ...cleared, grantedKeepsake: keepsake }, loopReward: null, bonusReward: null });
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("답장 쓰기"));
    await fireEvent.changeText(screen.getByLabelText("영어 답장"), "It is for my friend.");
    await fireEvent.press(button("답장 보내기"));
    await skipTyping();
    expect(await screen.findByText("올리버가 소중한 애장품 '올리버의 구름 나침반'을 건네줬어요!")).toBeOnTheScreen();
    expect(screen.queryByText(META)).toBeNull();
    expect(props.onReaction).toHaveBeenLastCalledWith("Surprised");
  });

  test("스몰톡 응답의 session.grantedKeepsake로도 같은 한 줄이 뜬다", async () => {
    const { submitNpcSmalltalk } = jest.requireMock("@/lib/api") as { submitNpcSmalltalk: jest.Mock };
    const chat = {
      key: "oliver_morning_drink", promptEn: "Coffee or tea?", promptKo: "커피야, 차야?", completed: false,
      options: [{ key: "coffee", labelKo: "따뜻한 커피", labelEn: "Warm coffee" }, { key: "tea", labelKo: "향긋한 차", labelEn: "Fragrant tea" }]
    };
    jest.mocked(getTodayNpcMission).mockResolvedValue({ ...mission, smalltalk: chat });
    submitNpcSmalltalk.mockResolvedValue({
      replyEn: "Coffee it is!", replyKo: "커피구나!", rewarded: false, leveledUp: false, balance: null,
      session: { ...mission, smalltalk: { ...chat, completed: true }, grantedKeepsake: keepsake }
    });
    await render(sheet());
    await skipTyping();
    await fireEvent.press(button("가볍게 수다 떨기"));
    await skipTyping();
    await fireEvent.press(button("따뜻한 커피"));
    await skipTyping();
    expect(await screen.findByText("올리버가 소중한 애장품 '올리버의 구름 나침반'을 건네줬어요!")).toBeOnTheScreen();
    expect(props.onReaction).toHaveBeenLastCalledWith("Surprised");
  });
});

describe("로비 상태 동기화 콜백", () => {
  test("옷을 건네면 갱신된 옷장과 잔액만 전달하고 방 배치 콜백은 부르지 않는다", async () => {
    await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("건네기"));
    expect(props.onWardrobeChange).toHaveBeenCalledTimes(1);
    expect(props.onWardrobeChange).toHaveBeenCalledWith(wardrobe);
    expect(props.onLayoutChange).not.toHaveBeenCalled();
    expect(props.onBalance).toHaveBeenCalledTimes(1);
    expect(props.onBalance).toHaveBeenCalledWith(130);
  });

  test("가구를 건네면 갱신된 방 배치를 전달하고 옷장 콜백은 부르지 않는다", async () => {
    jest.mocked(submitNpcGift).mockResolvedValue(reply({ wardrobe: null, layout, balance: null }));
    await pickAndAsk("호두 침대");
    await fireEvent.press(button("건네기"));
    expect(props.onLayoutChange).toHaveBeenCalledTimes(1);
    expect(props.onLayoutChange).toHaveBeenCalledWith(layout);
    expect(props.onWardrobeChange).not.toHaveBeenCalled();
    expect(props.onBalance).not.toHaveBeenCalled();
  });

  test("콜백을 연결하지 않은 곳(선택 props)에서도 안전하다", async () => {
    const { onWardrobeChange: _w, onLayoutChange: _l, ...bare } = props;
    await render(<NpcMissionSheet {...bare} userId={7} />);
    await skipTyping();
    await fireEvent.press(button("선물 건네기"));
    await screen.findByText(/보관 중인 옷이나 가구를 골라/);
    await fireEvent.press(button("주황 야구모자"));
    await fireEvent.press(button("건네기"));
    await skipTyping();
    expect(screen.getByText(reply().replyEn)).toBeOnTheScreen();
  });

  test("계정이 바뀐 뒤에 도착한 앞 계정의 선물 응답은 로비 상태를 바꾸지 않는다", async () => {
    let finish: (value: NpcGiftReplyResponse) => void = () => {};
    jest.mocked(submitNpcGift).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const view = await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("건네기"));
    await view.rerender(sheet(8));
    await act(async () => finish(reply()));
    expect(props.onWardrobeChange).not.toHaveBeenCalled();
    expect(props.onLayoutChange).not.toHaveBeenCalled();
    expect(props.onBalance).not.toHaveBeenCalled();
    expect(props.onSession).not.toHaveBeenCalledWith(expect.objectContaining({ giftGivenToday: true }));
  });

  test("시트를 닫은 뒤에 끝난 선물도 같은 계정의 로비에는 반영한다(서버에서는 이미 소모됐다)", async () => {
    let finish: (value: NpcGiftReplyResponse) => void = () => {};
    jest.mocked(submitNpcGift).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const view = await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("건네기"));
    await view.rerender(<NpcMissionSheet {...props} npcId={null} userId={7} />);
    await act(async () => finish(reply()));
    expect(props.onWardrobeChange).toHaveBeenCalledWith(wardrobe);
    expect(props.onBalance).toHaveBeenCalledWith(130);
    expect(props.onReaction).not.toHaveBeenCalled(); // 닫힌 대화창에는 리액션을 더하지 않는다
  });
});

describe("중복 탭과 실패", () => {
  test("건네는 동안 건네기를 연달아 눌러도 한 번만 보내고, 끝날 때까지 다른 버튼도 누를 수 없다", async () => {
    let finish: (value: NpcGiftReplyResponse) => void = () => {};
    jest.mocked(submitNpcGift).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("건네기"));
    await fireEvent.press(button("건네기"));
    await fireEvent.press(button("다시 고르기"));
    await fireEvent.press(button("돌아가기"));
    expect(submitNpcGift).toHaveBeenCalledTimes(1);
    expect(button("건네기")).toBeDisabled();
    expect(button("다시 고르기")).toBeDisabled();
    expect(button("돌아가기")).toBeDisabled();
    await act(async () => finish(reply()));
    await skipTyping();
    expect(screen.getByText(reply().replyEn)).toBeOnTheScreen();
    expect(props.onWardrobeChange).toHaveBeenCalledTimes(1);
    expect(props.onBalance).toHaveBeenCalledTimes(1);
  });

  test("건네지 못하면 안내와 함께 같은 확인 화면에서 다시 건넬 수 있다", async () => {
    jest.mocked(submitNpcGift).mockRejectedValueOnce(new ApiError("서버 오류", 500));
    await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("건네기"));
    expect(await screen.findByText("선물을 건네지 못했어요. 다시 해 주세요.")).toBeOnTheScreen();
    expect(screen.getByText("주황 야구모자를 건넬까요?")).toBeOnTheScreen();
    expect(props.onWardrobeChange).not.toHaveBeenCalled();
    expect(props.onBalance).not.toHaveBeenCalled();
    expect(button("건네기")).toBeEnabled();
    await fireEvent.press(button("건네기"));
    expect(submitNpcGift).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("선물을 건네지 못했어요. 다시 해 주세요.")).toBeNull();
    await skipTyping();
    expect(screen.getByText(reply().replyEn)).toBeOnTheScreen();
  });

  test("오늘 이미 건넸다는 409는 안내하고 선택지에서 선물을 뺀다", async () => {
    jest.mocked(submitNpcGift).mockRejectedValueOnce(new ApiError("오늘은 이미 선물했어요.", 409));
    await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("건네기"));
    expect(await screen.findByText("오늘은 이미 선물을 건넸어요. 내일 또 건네 보세요.")).toBeOnTheScreen();
    expect(props.onWardrobeChange).not.toHaveBeenCalled();
    await fireEvent.press(button("돌아가기"));
    await skipTyping();
    expect(queryButton("선물 건네기")).toBeNull();
  });

  test("그사이 건넬 수 없게 된 것(400)이면 안내하고 목록을 다시 받아 고르게 한다", async () => {
    jest.mocked(submitNpcGift).mockRejectedValueOnce(new ApiError("착용 중인 옷이에요.", 400));
    jest.mocked(getNpcGiftCandidates).mockResolvedValueOnce(candidates()).mockResolvedValueOnce(candidates({ candidates: [bed] }));
    await pickAndAsk("주황 야구모자");
    await fireEvent.press(button("건네기"));
    expect(await screen.findByText("이제 건넬 수 없는 것이에요. 다시 골라 주세요.")).toBeOnTheScreen();
    expect(getNpcGiftCandidates).toHaveBeenCalledTimes(2);
    expect(button("호두 침대")).toBeOnTheScreen();
    expect(queryButton("주황 야구모자")).toBeNull();
  });
});
