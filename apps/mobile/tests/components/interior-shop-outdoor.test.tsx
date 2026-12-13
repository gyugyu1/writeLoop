// 브루노 공방의 '야외 소품' 탭: 목록·분류·보유 수량, ×1/×3 구매와 비활성 조건, 잔액·대사 갱신, 닫을 때 기쁨 알림, 중복 탭.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import InteriorShopSheet from "@/components/interior-shop/interior-shop-sheet";
import { ApiError, getVillageOutdoor, purchaseVillageOutdoor } from "@/lib/api";
import { playSfx } from "@/lib/audio/sfx";
import { DEFAULT_HOUSE_STATE } from "@/lib/house-upgrade";
import { resetVillageOutdoorAccounts } from "@/lib/lobby3d/village-outdoor-account";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";
import type { VillageOutdoorServerState } from "@/lib/types/village-outdoor";
import { outdoorState } from "../__fixtures__/village-outdoor";

jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/components/lobby-hud/use-hud-motion", () => ({ useReduceMotion: () => true }));
jest.mock("@/lib/audio/sfx", () => ({ ...jest.requireActual<typeof import("@/lib/audio/sfx")>("@/lib/audio/sfx"), playSfx: jest.fn() }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual<typeof import("@/lib/api")>("@/lib/api"),
  getVillageOutdoor: jest.fn(),
  purchaseVillageOutdoor: jest.fn()
}));

const get = getVillageOutdoor as jest.Mock;
const buy = purchaseVillageOutdoor as jest.Mock;

beforeEach(async () => {
  jest.clearAllMocks();
  resetVillageOutdoorAccounts();
  setActiveStorageOwnerScope(7);
});
afterAll(() => setActiveStorageOwnerScope(null));

async function openOutdoorTab(initial: VillageOutdoorServerState) {
  get.mockResolvedValue(initial);
  const state = { ...DEFAULT_HOUSE_STATE, balance: initial.balance };
  const house = {
    state,
    refresh: jest.fn(async () => state),
    upgrade: jest.fn(),
    repay: jest.fn(),
    buyStyle: jest.fn(),
    equipStyle: jest.fn()
  };
  const onClose = jest.fn();
  const onBalance = jest.fn();
  await render(<InteriorShopSheet visible signedIn house={house} onClose={onClose} onBalance={onBalance} />);
  await waitFor(() => expect(screen.getByTestId("house-summary")).toBeTruthy());
  await fireEvent.press(screen.getByTestId("tab-outdoor"));
  await waitFor(() => expect(screen.getByTestId("outdoor-item-camp-chair")).toBeTruthy());
  return { house, onClose, onBalance };
}

const disabled = (testID: string) => screen.getByTestId(testID).props.accessibilityState?.disabled === true;

it("소품마다 분류·보유 수량·가격을 보이고, 분류 칩으로 거른다", async () => {
  await openOutdoorTab(outdoorState({ owned: { "camp-chair": 2 } }));
  expect(screen.getByTestId("outdoor-owned-camp-chair")).toHaveTextContent("좌석 · 보유 2개");
  expect(within(screen.getByTestId("outdoor-item-camp-chair")).getByText("110룹")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("outdoor-shop-category-floor"));
  expect(screen.queryByTestId("outdoor-item-camp-chair")).toBeNull();
  expect(screen.getByTestId("outdoor-item-stepping-stones")).toBeTruthy();
});

it("남은 한도나 잔액이 모자라면 그 수량은 누를 수 없다", async () => {
  await openOutdoorTab(outdoorState({ balance: 200, owned: { "stepping-stones": 38, "camp-chair": 40 } }));
  expect(disabled("outdoor-buy-1-stepping-stones")).toBe(false);
  expect(disabled("outdoor-buy-3-stepping-stones")).toBe(true);
  expect(screen.getByTestId("outdoor-owned-camp-chair")).toHaveTextContent("좌석 · 최대 40개 보유");
  expect(disabled("outdoor-buy-1-camp-chair")).toBe(true);
});

it("×3을 사면 보유·잔액·브루노 대사가 바뀌고 효과음이 나며, 닫을 때 바꿨다고 알린다", async () => {
  buy.mockResolvedValue(outdoorState({ balance: 170, owned: { "camp-chair": 3 } }));
  const { house, onClose, onBalance } = await openOutdoorTab(outdoorState());
  house.refresh.mockClear();
  await fireEvent.press(screen.getByTestId("outdoor-buy-3-camp-chair"));
  await waitFor(() => expect(screen.getByTestId("outdoor-owned-camp-chair")).toHaveTextContent("좌석 · 보유 3개"));
  expect(buy).toHaveBeenCalledWith("camp-chair", 3);
  expect(onBalance).toHaveBeenLastCalledWith(170);
  expect(screen.getByLabelText("170룹 있어요")).toBeTruthy();
  expect(within(screen.getByTestId("bruno-bubble")).getByText(/캠핑 의자 3개는 마을 소지품에/)).toBeTruthy();
  expect(playSfx).toHaveBeenCalledWith("purchase");
  expect(house.refresh).toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText("닫기"));
  expect(onClose).toHaveBeenCalledWith(true);
});

it("요청이 도는 동안은 다시 사거나 닫지 못하고, 실패하면 이유를 알린다", async () => {
  let reject!: (error: unknown) => void;
  buy.mockReturnValue(new Promise((_, rej) => (reject = rej)));
  const { onClose } = await openOutdoorTab(outdoorState());
  await fireEvent.press(screen.getByTestId("outdoor-buy-1-camp-chair"));
  expect(disabled("outdoor-buy-1-stepping-stones")).toBe(true);
  await fireEvent.press(screen.getByTestId("outdoor-buy-1-camp-chair"));
  await fireEvent.press(screen.getByLabelText("닫기"));
  expect(onClose).not.toHaveBeenCalled();
  expect(buy).toHaveBeenCalledTimes(1);
  await act(async () => reject(new ApiError("x", 409, "NOT_ENOUGH_LOOP_POINTS")));
  await waitFor(() => expect(screen.getByText("룹이 모자라요.")).toBeTruthy());
  await fireEvent.press(screen.getByLabelText("닫기"));
  expect(onClose).toHaveBeenCalledWith(false);
});
