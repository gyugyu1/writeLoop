// 처음 고르기 화면(app/appearance-setup): 서버의 지금 외모가 골라진 채로 열리고, 기본 스타일만 보이며,
// '이대로 시작'을 누르면 고른 외모를 저장해 플레이어에 입히고 홈으로 돌아간다. 저장에 실패하면 안내하고 머문다.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import AppearanceSetupScreen from "@/app/appearance-setup";
import { getAppearance, saveAppearanceLook } from "@/lib/api";
import { setItemCatalog, type CatalogItem } from "@/lib/item-catalog-store";
import { currentPlayerAppearance, DEFAULT_APPEARANCE, setPlayerAppearance } from "@/lib/lobby3d/appearance";
import { useSession } from "@/lib/session";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) }
}));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({ getAppearance: jest.fn(), saveAppearanceLook: jest.fn() }));
jest.mock("@/lib/item-catalog", () => ({ refreshItemCatalog: jest.fn(() => Promise.resolve()) }));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/components/lobby-hud/use-hud-motion", () => ({ useReduceMotion: () => true }));
// 3D 미리보기는 그리지 않는 대역(넘겨받은 외모만 글로 보인다)
jest.mock("@/components/home/closet-preview", () => {
  const { Text } = jest.requireActual("react-native");
  return { __esModule: true, default: ({ appearance }: { appearance: Record<string, string> }) => <Text testID="preview-look">{JSON.stringify(appearance)}</Text> };
});

function item(slot: string, part: string, tier: "basic" | "special", name: string, price: number | null = null): CatalogItem {
  return { id: `look-${slot}-${part}`, kind: "appearance", name, shopName: name, description: "", category: null, slot, price, draw: null, assets: null, part, tier, isDefault: false } as unknown as CatalogItem;
}

const look = { ...DEFAULT_APPEARANCE, hair: "crop" };

beforeEach(() => {
  jest.mocked(useSession).mockReturnValue({ currentUser: { id: 7 } } as never);
  jest.mocked(getAppearance).mockReset().mockResolvedValue({ look, owned: [], needsFirstPick: true });
  jest.mocked(saveAppearanceLook).mockReset();
  jest.mocked(router.back).mockReset();
  jest.mocked(router.replace).mockReset();
  setPlayerAppearance(null);
  setItemCatalog({
    version: "t",
    items: [
      item("hair", "buzz-cut", "basic", "짧은 머리"),
      item("hair", "crop", "basic", "단정한 머리"),
      item("hair", "ponytail", "special", "포니테일", 120),
      item("hairColor", "ink", "basic", "먹빛"),
      item("hairColor", "mint", "basic", "민트")
    ]
  });
});

describe("처음 고르기 화면", () => {
  it("서버의 지금 외모가 골라진 채로 열리고, 머리 모양 탭에는 기본 모양만 보인다", async () => {
    await render(<AppearanceSetupScreen />);
    await waitFor(() => expect(screen.getByTestId("preview-look")).toBeTruthy());
    expect(JSON.parse(screen.getByTestId("preview-look").props.children)).toMatchObject({ hair: "crop" });
    expect(screen.getByRole("radio", { name: "머리 모양 단정한 머리" }).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByRole("radio", { name: "머리 모양 짧은 머리" })).toBeTruthy();
    expect(screen.queryByText("포니테일")).toBeNull();
    expect(screen.getByText("나중에 마을 미용실과 메이크업 숍에서 바꿀 수 있어요.")).toBeTruthy();
  });

  it("고르면 미리보기가 바뀌고, '이대로 시작'은 고른 외모를 저장해 플레이어에 입히고 돌아간다", async () => {
    const saved = { ...look, hair: "buzz-cut", hairColor: "mint" };
    jest.mocked(saveAppearanceLook).mockResolvedValue({ look: saved, owned: [], needsFirstPick: false });
    await render(<AppearanceSetupScreen />);
    await waitFor(() => expect(screen.getByRole("radio", { name: "머리 모양 짧은 머리" })).toBeTruthy());
    await act(async () => fireEvent.press(screen.getByRole("radio", { name: "머리 모양 짧은 머리" })));
    await act(async () => fireEvent.press(screen.getByRole("tab", { name: "머리색" })));
    await act(async () => fireEvent.press(screen.getByRole("radio", { name: "머리색 민트" })));
    expect(JSON.parse(screen.getByTestId("preview-look").props.children)).toMatchObject({ hair: "buzz-cut", hairColor: "mint" });

    await act(async () => fireEvent.press(screen.getByTestId("appearance-setup-start")));
    expect(saveAppearanceLook).toHaveBeenCalledWith(expect.objectContaining({ hair: "buzz-cut", hairColor: "mint", eyes: "button" }));
    expect(currentPlayerAppearance()).toEqual(saved);
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it("저장에 실패하면 안내하고 화면에 머문다(플레이어 외모는 그대로)", async () => {
    jest.mocked(saveAppearanceLook).mockRejectedValue(new Error("500"));
    await render(<AppearanceSetupScreen />);
    await waitFor(() => expect(screen.getByTestId("preview-look")).toBeTruthy());
    await act(async () => fireEvent.press(screen.getByTestId("appearance-setup-start")));
    expect(screen.getByText("저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.")).toBeTruthy();
    expect(currentPlayerAppearance()).toBeNull();
    expect(router.back).not.toHaveBeenCalled();
  });

  it("외모를 불러오지 못해도 처음 값이 골라진 채로 고를 수 있다", async () => {
    jest.mocked(getAppearance).mockRejectedValue(new Error("offline"));
    await render(<AppearanceSetupScreen />);
    await waitFor(() => expect(screen.getByTestId("preview-look")).toBeTruthy());
    expect(JSON.parse(screen.getByTestId("preview-look").props.children)).toMatchObject({ hair: "buzz-cut" });
  });

  it("로그인하지 않았으면 홈으로 보낸다", async () => {
    jest.mocked(useSession).mockReturnValue({ currentUser: null } as never);
    await render(<AppearanceSetupScreen />);
    expect(router.replace).toHaveBeenCalledWith("/");
  });
});
