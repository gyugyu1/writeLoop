// 이웃이 먼저 건넨 실제 아이템 선물(2026-12-06): 답장 응답의 neighborGift를 이웃 대사 아래 수령 안내 한 줄로 비추고,
// 같은 응답의 wardrobe·layout은 선물 건네기와 같은 콜백으로 홈의 옷장·방 배치에 바로 맞춘다.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import NpcMissionSheet from "@/components/home/npc-mission-sheet";
import { getSavedExpressions, getTodayNpcMission, replyNpcMission } from "@/lib/api";
import type { LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import type { NpcMissionReplyResponse, NpcNeighborGift, Wardrobe } from "@/lib/types";
import { cleared, friendshipOf, mission as baseMission } from "../__fixtures__/npc-mission";

const mission = { ...baseMission, friendship: friendshipOf(2, "인사하는 사이", 4, 8) };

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

const cap: NpcNeighborGift = { kind: "wearable", itemType: "capOrange", itemId: "capOrange", nameKo: "주황 야구모자", nameEn: "Orange Cap" };
const bed: NpcNeighborGift = { kind: "furniture", itemType: "walnutBed", itemId: "walnutBed-9", nameKo: "호두 침대", nameEn: "Walnut Bed" };
const wardrobe: Wardrobe = { items: [{ type: "capOrange", slot: "hat", acquiredAt: "2026-12-06T00:00:00Z" }], equipped: {} as Wardrobe["equipped"] };
const layout = { items: [], stored: [] } as unknown as LobbyLayout;
const response = (patch: Partial<NpcMissionReplyResponse> = {}): NpcMissionReplyResponse => ({
  session: { ...cleared, friendship: friendshipOf(2, "인사하는 사이", 4, 8) }, loopReward: null, bonusReward: null, ...patch
});

// 수령 안내에 확률·쿨다운·레벨·점수 같은 메타 문구가 비치면 안 된다
const META = /[+＋]\s*\d|룹|Lv\.|우정\s*\+|\d\s*\/\s*\d|확률|쿨다운|일주일|주 1회|점수/;
const button = (name: string) => screen.getByRole("button", { name });

async function skipTyping() {
  for (let i = 0; i < 20; i += 1) {
    const panel = screen.queryByRole("button", { name: "대사 모두 보기" }) ?? screen.queryByRole("button", { name: "다음 대사" });
    if (!panel) return;
    await fireEvent.press(panel);
  }
}
async function sendReply(reveal = true) {
  await render(sheet());
  await skipTyping();
  await fireEvent.press(button("답장 쓰기"));
  await fireEvent.changeText(screen.getByLabelText("영어 답장"), "It is for my friend.");
  await fireEvent.press(button("답장 보내기"));
  if (reveal) await skipTyping();
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.mocked(getTodayNpcMission).mockReset().mockResolvedValue(mission);
  jest.mocked(replyNpcMission).mockReset();
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("이웃이 먼저 건넨 선물 수령", () => {
  test("옷 선물: 이웃 대사 아래 옷장 안내 한 줄과 놀라는 리액션, 옷장만 홈에 맞춘다", async () => {
    jest.mocked(replyNpcMission).mockResolvedValue(response({ neighborGift: cap, wardrobe, layout: null }));
    await sendReply();
    const line = await screen.findByText("올리버가 '주황 야구모자'를 건네줬어요! 옷장에 넣어두었어요.");
    expect(line).toBeOnTheScreen();
    expect(screen.queryByText(META)).toBeNull();
    expect(props.onReaction).toHaveBeenLastCalledWith("Surprised");
    expect(props.onWardrobeChange).toHaveBeenCalledTimes(1);
    expect(props.onWardrobeChange).toHaveBeenCalledWith(wardrobe);
    expect(props.onLayoutChange).not.toHaveBeenCalled();
  });

  test("가구 선물: 받침 없는 이름은 '를', 보관함 안내 한 줄과 방 배치만 홈에 맞춘다", async () => {
    jest.mocked(replyNpcMission).mockResolvedValue(response({ neighborGift: { ...bed, nameKo: "나무 의자" }, wardrobe: null, layout }));
    await sendReply();
    expect(await screen.findByText("올리버가 '나무 의자'를 건네줬어요! 보관함에 넣어두었어요.")).toBeOnTheScreen();
    expect(screen.queryByText(META)).toBeNull();
    expect(props.onLayoutChange).toHaveBeenCalledTimes(1);
    expect(props.onLayoutChange).toHaveBeenCalledWith(layout);
    expect(props.onWardrobeChange).not.toHaveBeenCalled();
  });

  test("받침 있는 이름은 '을'을 붙인다", async () => {
    jest.mocked(replyNpcMission).mockResolvedValue(response({ neighborGift: bed, layout }));
    await sendReply();
    expect(await screen.findByText("올리버가 '호두 침대'를 건네줬어요! 보관함에 넣어두었어요.")).toBeOnTheScreen();
  });

  test("neighborGift가 없는 평소 답장은 수령 안내도 옷장·배치 갱신도 없다", async () => {
    jest.mocked(replyNpcMission).mockResolvedValue(response());
    await sendReply();
    expect(screen.queryByTestId("npc-neighbor-gift-line")).toBeNull();
    expect(screen.queryByText(/건네줬어요|넣어두었어요/)).toBeNull();
    expect(props.onWardrobeChange).not.toHaveBeenCalled();
    expect(props.onLayoutChange).not.toHaveBeenCalled();
  });

  test("애장품 여운과 함께 와도 둘 다 보인다(여운은 위, 아이템 수령 안내는 이웃 대사 아래)", async () => {
    const keepsake = {
      key: "oliver-cloud-compass", nameKo: "올리버의 구름 나침반", nameEn: "Oliver's Cloud Compass",
      descriptionKo: "길잡이", receivedDate: "2026-12-06", futureFurnitureItemId: null
    };
    jest.mocked(replyNpcMission).mockResolvedValue(response({
      session: { ...cleared, friendship: friendshipOf(2, "인사하는 사이", 4, 8), grantedKeepsake: keepsake }, neighborGift: cap, wardrobe
    }));
    await sendReply();
    expect(await screen.findByText("올리버가 소중한 애장품 '올리버의 구름 나침반'을 건네줬어요!")).toBeOnTheScreen();
    expect(screen.getByText("올리버가 '주황 야구모자'를 건네줬어요! 옷장에 넣어두었어요.")).toBeOnTheScreen();
  });

  test("시트를 닫고(계정이 바뀌고) 나서 끝난 답장은 홈의 옷장·배치를 건드리지 않는다", async () => {
    let resolveReply!: (value: NpcMissionReplyResponse) => void;
    jest.mocked(replyNpcMission).mockReturnValue(new Promise((resolve) => { resolveReply = resolve; }));
    const view = await render(sheet(7));
    await skipTyping();
    await fireEvent.press(button("답장 쓰기"));
    await fireEvent.changeText(screen.getByLabelText("영어 답장"), "It is for my friend.");
    await fireEvent.press(button("답장 보내기"));
    await view.rerender(sheet(8));
    resolveReply(response({ neighborGift: cap, wardrobe }));
    await skipTyping();
    expect(props.onWardrobeChange).not.toHaveBeenCalled();
    expect(props.onLayoutChange).not.toHaveBeenCalled();
  });
});

test("마지막 답장에서 한 번 더 넘길 때 선물을 건네고 대화 내역에도 별도 카드를 남긴다", async () => {
  const gift = { ...cap, messageEn: "A cap for you!", messageKo: "널 위한 모자야!" };
  const session = { ...cleared, conversationEnded: true, turns: cleared.turns.map(turn =>
    turn.turnNo === 3 ? { ...turn, neighborGift: gift } : turn) };
  jest.mocked(replyNpcMission).mockResolvedValue(response({ session, neighborGift: gift }));
  await sendReply(false);
  await fireEvent.press(button("대사 모두 보기"));
  expect(props.onGiftHandoff).not.toHaveBeenCalled();
  expect(screen.queryByTestId("npc-neighbor-gift-line")).toBeNull();
  expect(screen.queryByText("잘 가!")).toBeNull();
  await fireEvent.press(button("다음 대사"));
  expect(props.onGiftHandoff).toHaveBeenCalledWith("npc-to-player");
  expect(screen.getByTestId("npc-neighbor-gift-line")).toBeOnTheScreen();
  await skipTyping();
  expect(screen.getByText(gift.messageEn)).toBeOnTheScreen();
  await fireEvent.press(button("번역 보기"));
  expect(screen.getByText(gift.messageKo)).toBeOnTheScreen();
  await fireEvent.press(button("대화 내역"));
  expect(screen.getByTestId("npc-neighbor-gift-line")).toBeOnTheScreen();
  expect(screen.getByText(gift.messageEn)).toBeOnTheScreen();
  expect(props.onGiftHandoff).toHaveBeenCalledTimes(1);
});
