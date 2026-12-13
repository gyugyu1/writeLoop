// 라룹 홈쇼핑의 '야외 소품' 분류: 마을 상점 API의 상품 카드, 상세창의 보유·한도·×1/×3 구매, 잔액·완료 안내.
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import HomeShoppingSheet from "@/components/home/home-shopping-sheet";
import { ApiError, getHomeShopping, getVillageOutdoor, purchaseVillageOutdoor } from "@/lib/api";
import { playSfx } from "@/lib/audio/sfx";
import { resetVillageOutdoorAccounts } from "@/lib/lobby3d/village-outdoor-account";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";
import { outdoorState } from "../__fixtures__/village-outdoor";

jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/lib/audio/sfx", () => ({ ...jest.requireActual<typeof import("@/lib/audio/sfx")>("@/lib/audio/sfx"), playSfx: jest.fn() }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual<typeof import("@/lib/api")>("@/lib/api"),
  getHomeShopping: jest.fn(),
  getVillageOutdoor: jest.fn(),
  purchaseVillageOutdoor: jest.fn()
}));

const get = getVillageOutdoor as jest.Mock;
const buy = purchaseVillageOutdoor as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  resetVillageOutdoorAccounts();
  setActiveStorageOwnerScope(7);
  (getHomeShopping as jest.Mock).mockResolvedValue({ balance: 500, broadcast: { type: "rug", price: 150, salePrice: 120 }, items: [] });
});
afterAll(() => setActiveStorageOwnerScope(null));

async function openOutdoor() {
  const onBalance = jest.fn();
  await render(<HomeShoppingSheet visible onClose={jest.fn()} onBalance={onBalance} onOrdered={jest.fn()} onPlaceNow={jest.fn()} />);
  await waitFor(() => expect(screen.getByRole("tab", { name: "야외 소품" })).toBeTruthy());
  await fireEvent.press(screen.getByRole("tab", { name: "야외 소품" }));
  await waitFor(() => expect(screen.getByTestId("outdoor-card-camp-chair")).toBeTruthy());
  return { onBalance };
}

const disabled = (testID: string) => screen.getByTestId(testID).props.accessibilityState?.disabled === true;

it("'야외 소품' 분류를 고를 때만 마을 상점 목록을 불러 카드로 보인다", async () => {
  get.mockResolvedValue(outdoorState({ owned: { "camp-chair": 1 } }));
  await openOutdoor();
  expect(get).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "캠핑 의자, 110룹, 보유 1개, 자세히 보기" })).toBeTruthy();
  expect(screen.getByText("2가지")).toBeTruthy();
});

it("상세창에서 ×3을 사면 보유와 잔액이 바뀌고 완료를 알린다", async () => {
  get.mockResolvedValue(outdoorState());
  buy.mockResolvedValue(outdoorState({ balance: 170, owned: { "camp-chair": 3 } }));
  const { onBalance } = await openOutdoor();
  await fireEvent.press(screen.getByTestId("outdoor-card-camp-chair"));
  expect(screen.getByTestId("outdoor-detail-owned")).toHaveTextContent("0개 / 최대 40개");
  await fireEvent.press(screen.getByTestId("outdoor-detail-buy-3"));
  await waitFor(() => expect(screen.getByTestId("outdoor-detail-done")).toHaveTextContent("마을 소지품에 캠핑 의자 3개를 넣었어요"));
  expect(buy).toHaveBeenCalledWith("camp-chair", 3);
  expect(screen.getByTestId("outdoor-detail-owned")).toHaveTextContent("3개 / 최대 40개");
  expect(onBalance).toHaveBeenLastCalledWith(170);
  expect(playSfx).toHaveBeenCalledWith("purchase");
  // 남은 잔액 170룹으로는 3개(330룹)를 살 수 없다
  expect(disabled("outdoor-detail-buy-1")).toBe(false);
  expect(disabled("outdoor-detail-buy-3")).toBe(true);
});

it("구매가 실패하면 이유를 알리고 보유는 그대로다", async () => {
  get.mockResolvedValue(outdoorState());
  buy.mockRejectedValue(new ApiError("x", 409, "OUTDOOR_OWNED_LIMIT"));
  await openOutdoor();
  await fireEvent.press(screen.getByTestId("outdoor-card-camp-chair"));
  await fireEvent.press(screen.getByTestId("outdoor-detail-buy-1"));
  await waitFor(() => expect(screen.getByText("보유 한도를 넘어 살 수 없어요.")).toBeTruthy());
  expect(screen.getByTestId("outdoor-detail-owned")).toHaveTextContent("0개 / 최대 40개");
  expect(screen.queryByTestId("outdoor-detail-done")).toBeNull();
});
