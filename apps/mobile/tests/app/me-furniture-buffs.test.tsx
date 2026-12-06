// 내정보의 가구 버프 적용 중 표시: 로그인 사용자의 오늘 상태를 화면이 열릴 때 읽어 가볍게 보이고,
// 읽지 못해도 화면을 막지 않으며, 손님에게는 읽지도 보이지도 않고, 계정이 바뀌면 앞 계정 상태를 버린다.
import { act, render, screen } from "@testing-library/react-native";
import MeScreen from "@/app/me";
import { getFurnitureBuffsToday } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { AuthUser, FurnitureBuff, FurnitureBuffCategory } from "@/lib/types";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({}))
}));
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/api", () => ({ deleteAccount: jest.fn(), updateProfile: jest.fn(), getFurnitureBuffsToday: jest.fn() }));
jest.mock("@/lib/home-tutorial", () => ({ requestHomeTutorialReplay: jest.fn() }));

const LABELS: Record<FurnitureBuffCategory, [string, string]> = {
  BED: ["꿀잠 버프", "질문 답변"], DESK: ["집중 버프", "일기 첫 피드백"], LIGHT: ["아늑한 불빛 버프", "지금 영어로"], PLANT: ["싱그러운 돌봄 버프", "NPC 활동"]
};
const buff = (category: FurnitureBuffCategory, patch: Partial<FurnitureBuff> = {}): FurnitureBuff => ({
  category, status: "NONE", furnitureType: null, furnitureItemId: null, bonusAmount: 0, buffLabel: LABELS[category][0], targetActivityLabel: LABELS[category][1],
  activatedAt: null, consumedAt: null, ...patch
});
const today = (patches: Partial<Record<FurnitureBuffCategory, Partial<FurnitureBuff>>> = {}) => ({
  buffDate: "2026-12-06",
  todayBuffs: (["BED", "DESK", "LIGHT", "PLANT"] as const).map((category) => buff(category, patches[category]))
});
const user = (id: number): AuthUser => ({ id, email: `u${id}@example.com`, displayName: `사용자${id}`, socialProvider: null, admin: false });

function mockSession(currentUser: AuthUser | null) {
  jest.mocked(useSession).mockReturnValue({
    currentUser,
    isHydrating: false,
    refreshSession: jest.fn(async () => currentUser),
    setSessionUser: jest.fn(),
    signIn: jest.fn(),
    signInWithApple: jest.fn(),
    signInWithSocial: jest.fn(),
    signOut: jest.fn(async () => undefined)
  } as unknown as ReturnType<typeof useSession>);
}

beforeEach(() => jest.mocked(getFurnitureBuffsToday).mockReset());

test("적용 중인 가구 버프가 있으면 내정보에 '가구 버프 적용 중'과 버프 줄이 보인다", async () => {
  mockSession(user(7));
  jest.mocked(getFurnitureBuffsToday).mockResolvedValue(today({ BED: { status: "ACTIVE", bonusAmount: 20 }, DESK: { status: "ACTIVE", bonusAmount: 15 } }));
  await render(<MeScreen />);
  await act(async () => undefined);
  expect(getFurnitureBuffsToday).toHaveBeenCalledTimes(1);
  expect(screen.getByText("가구 버프 적용 중")).toBeOnTheScreen();
  expect(screen.getByText("꿀잠 버프 · 질문 답변 +20룹")).toBeOnTheScreen();
  expect(screen.getByText("집중 버프 · 일기 첫 피드백 +15룹")).toBeOnTheScreen();
  // 계정 정보 같은 기존 칸은 그대로 있다
  expect(screen.getByText("내 계정 정보")).toBeOnTheScreen();
});

test("적용 중인 버프가 없으면 짧은 안내 한 줄만 보인다", async () => {
  mockSession(user(7));
  jest.mocked(getFurnitureBuffsToday).mockResolvedValue(today());
  await render(<MeScreen />);
  await act(async () => undefined);
  expect(screen.getByText("적용 중인 가구 버프가 없어요 · 방 가구를 눌러 켜 보세요")).toBeOnTheScreen();
  expect(screen.queryByText("가구 버프 적용 중")).toBeNull();
});

test("읽지 못하면 조용히 아무것도 보이지 않고 화면은 그대로 쓸 수 있다", async () => {
  mockSession(user(7));
  jest.mocked(getFurnitureBuffsToday).mockRejectedValue(new Error("offline"));
  await render(<MeScreen />);
  await act(async () => undefined);
  expect(screen.queryByTestId("me-furniture-buff-status")).toBeNull();
  expect(screen.getByText("내 계정 정보")).toBeOnTheScreen();
  expect(screen.getByText("변경사항 저장")).toBeOnTheScreen();
});

test("손님(로그아웃)에게는 서버를 부르지도 보이지도 않는다", async () => {
  mockSession(null);
  await render(<MeScreen />);
  await act(async () => undefined);
  expect(getFurnitureBuffsToday).not.toHaveBeenCalled();
  expect(screen.queryByTestId("me-furniture-buff-status")).toBeNull();
});

test("계정이 바뀌면 앞 계정의 버프를 바로 감추고 새 계정의 상태를 읽는다", async () => {
  mockSession(user(7));
  jest.mocked(getFurnitureBuffsToday)
    .mockResolvedValueOnce(today({ BED: { status: "ACTIVE", bonusAmount: 20 } }))
    .mockResolvedValueOnce(today());
  const view = await render(<MeScreen />);
  await act(async () => undefined);
  expect(screen.getByText("꿀잠 버프 · 질문 답변 +20룹")).toBeOnTheScreen();
  mockSession(user(8));
  await view.rerender(<MeScreen />);
  expect(screen.queryByText("꿀잠 버프 · 질문 답변 +20룹")).toBeNull();
  await act(async () => undefined);
  expect(getFurnitureBuffsToday).toHaveBeenCalledTimes(2);
  expect(screen.getByText("적용 중인 가구 버프가 없어요 · 방 가구를 눌러 켜 보세요")).toBeOnTheScreen();
});
