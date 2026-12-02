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
// 화면 묶음 없이 돌리므로 '보일 때' 효과를 그릴 때 부르고, 포커스를 잃는 것은 blur()로 그 정리 함수를 부른다(언마운트 없이)
const mockFocus: { effect: (() => void | (() => void)) | null; cleanups: (() => void)[] } = { effect: null, cleanups: [] };
function blur() {
  mockFocus.cleanups.splice(0).forEach((cleanup) => cleanup());
}
/** 다시 보이게 한다(마지막 '보일 때' 효과를 다시 부른다). */
function focus() {
  const cleanup = mockFocus.effect?.();
  if (typeof cleanup === "function") mockFocus.cleanups.push(cleanup);
}
jest.mock("@react-navigation/native", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useFocusEffect: (effect: () => void | (() => void)) =>
      useEffect(() => {
        mockFocus.effect = effect;
        const cleanup = effect();
        if (typeof cleanup === "function") mockFocus.cleanups.push(cleanup);
        return cleanup;
      }, [effect])
  };
});
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({ getAppearance: jest.fn(), saveAppearanceLook: jest.fn() }));
jest.mock("@/lib/item-catalog", () => ({ refreshItemCatalog: jest.fn(() => Promise.resolve()) }));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/components/lobby-hud/use-hud-motion", () => ({ useReduceMotion: () => true }));
// 3D 미리보기는 그리지 않는 대역(넘겨받은 외모만 글로 보인다)
jest.mock("@/components/home/closet-preview", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ appearance, focus }: { appearance: Record<string, string>; focus?: string }) => (
      <>
        <Text testID="preview-look">{JSON.stringify(appearance)}</Text>
        <Text testID="preview-focus">{focus ?? "full"}</Text>
      </>
    )
  };
});

function item(slot: string, part: string, tier: "basic" | "special", name: string, price: number | null = null): CatalogItem {
  return { id: `look-${slot}-${part}`, kind: "appearance", name, shopName: name, description: "", category: null, slot, price, draw: null, assets: null, part, tier, isDefault: false } as unknown as CatalogItem;
}

const look = { ...DEFAULT_APPEARANCE, hair: "side-part" };

beforeEach(() => {
  mockFocus.cleanups = [];
  mockFocus.effect = null;
  jest.mocked(useSession).mockReturnValue({ currentUser: { id: 7 }, isHydrating: false } as never);
  jest.mocked(getAppearance).mockReset().mockResolvedValue({ look, owned: [], needsFirstPick: true });
  jest.mocked(saveAppearanceLook).mockReset();
  jest.mocked(router.back).mockReset();
  jest.mocked(router.replace).mockReset();
  setPlayerAppearance(null);
  setItemCatalog({
    version: "t",
    items: [
      item("hair", "buzz-cut", "basic", "짧은 머리"),
      item("hair", "side-part", "basic", "단정한 머리"),
      item("hair", "wolf-cut", "special", "울프컷", 120),
      item("hairColor", "ink", "basic", "먹빛"),
      item("hairColor", "mint", "basic", "민트")
    ]
  });
});

describe("처음 고르기 화면", () => {
  it("서버의 지금 외모가 골라진 채로 열리고, 머리 모양 탭에는 기본 모양만 보인다", async () => {
    await render(<AppearanceSetupScreen />);
    await waitFor(() => expect(screen.getByTestId("preview-look")).toBeTruthy());
    expect(JSON.parse(screen.getByTestId("preview-look").props.children)).toMatchObject({ hair: "side-part" });
    expect(screen.getByRole("radio", { name: "머리 모양 단정한 머리" }).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByRole("radio", { name: "머리 모양 짧은 머리" })).toBeTruthy();
    expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual(["머리 모양", "머리색", "눈", "코", "피부색"]);
    expect(screen.queryByText("울프컷")).toBeNull();
    expect(screen.getByText("나중에 마을 미용실과 메이크업 숍에서 바꿀 수 있어요.")).toBeTruthy();
  });

  it("탭에 따라 미리보기 구도가 바뀐다: 머리 모양·눈·코는 얼굴 확대, 머리색·피부색은 상반신", async () => {
    await render(<AppearanceSetupScreen />);
    await waitFor(() => expect(screen.getByTestId("preview-focus")).toBeTruthy());
    const focusOf = () => screen.getByTestId("preview-focus").props.children;
    expect(focusOf()).toBe("face");
    for (const [tab, focus] of [["머리색", "upper"], ["눈", "face"], ["피부색", "upper"], ["코", "face"], ["머리 모양", "face"]] as const) {
      await act(async () => fireEvent.press(screen.getByRole("tab", { name: tab })));
      expect({ tab, focus: focusOf() }).toEqual({ tab, focus });
    }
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
    // 처음 고르기 저장으로 보낸다(그사이 다른 기기가 먼저 마쳤으면 서버가 그 외모를 둔다)
    expect(saveAppearanceLook).toHaveBeenCalledWith(expect.objectContaining({ hair: "buzz-cut", hairColor: "mint", eyes: "button" }), { firstPick: true });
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

  // 2026-12-01 검토 지적 4: 읽지 못하면 처음 값으로 저장해 지금 외모를 덮어쓰지 않게, 저장을 막고 다시 시도하게 한다(그 전: 처음 값으로 고를 수 있었다)
  it("외모를 불러오지 못하면 저장을 막고, 다시 시도해 읽으면 고를 수 있다", async () => {
    jest.mocked(getAppearance).mockRejectedValueOnce(new Error("offline"));
    await render(<AppearanceSetupScreen />);
    await waitFor(() => expect(screen.getByText("내 모습을 불러오지 못했어요.")).toBeTruthy());
    expect(screen.getByTestId("appearance-setup-start").props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => fireEvent.press(screen.getByRole("button", { name: "다시 시도" })));
    await waitFor(() => expect(screen.getByTestId("preview-look")).toBeTruthy());
    expect(screen.getByTestId("appearance-setup-start").props.accessibilityState).toMatchObject({ disabled: false });
  });

  it("이미 고른 계정(다른 기기에서 먼저 골랐거나 링크로 다시 열었음)이면 저장하지 않고 돌아간다", async () => {
    jest.mocked(getAppearance).mockResolvedValue({ look, owned: [], needsFirstPick: false });
    await render(<AppearanceSetupScreen />);
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(saveAppearanceLook).not.toHaveBeenCalled();
  });

  it("세션을 확인하는 동안에는 외모를 읽지도, 홈으로 보내지도 않는다", async () => {
    jest.mocked(useSession).mockReturnValue({ currentUser: null, isHydrating: true } as never);
    await render(<AppearanceSetupScreen />);
    expect(getAppearance).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("로그인하지 않았으면 홈으로 보낸다", async () => {
    jest.mocked(useSession).mockReturnValue({ currentUser: null, isHydrating: false } as never);
    await render(<AppearanceSetupScreen />);
    expect(router.replace).toHaveBeenCalledWith("/");
  });

  it("'다시 시도'로 보낸 조회가 화면을 떠난 뒤 늦게 오면 돌아가기를 하지 않는다(사용자가 간 화면을 닫지 않게)", async () => {
    jest.mocked(getAppearance).mockRejectedValueOnce(new Error("offline"));
    const view = await render(<AppearanceSetupScreen />);
    await waitFor(() => expect(screen.getByText("내 모습을 불러오지 못했어요.")).toBeTruthy());
    let resolve: (value: unknown) => void = () => undefined;
    jest.mocked(getAppearance).mockImplementationOnce(() => new Promise((r) => (resolve = r)) as never);
    await act(async () => fireEvent.press(screen.getByRole("button", { name: "다시 시도" })));
    await view.unmount();
    resolve({ look, owned: [], needsFirstPick: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("'다시 시도' 중 다른 화면을 위에 열어 포커스만 잃은 뒤 늦게 온 '이미 골랐음'으로는 돌아가지 않는다(그 화면을 닫지 않게)", async () => {
    jest.mocked(getAppearance).mockRejectedValueOnce(new Error("offline"));
    await render(<AppearanceSetupScreen />);
    await waitFor(() => expect(screen.getByText("내 모습을 불러오지 못했어요.")).toBeTruthy());
    let resolve: (value: unknown) => void = () => undefined;
    jest.mocked(getAppearance).mockImplementationOnce(() => new Promise((r) => (resolve = r)) as never);
    await act(async () => fireEvent.press(screen.getByRole("button", { name: "다시 시도" })));
    blur();
    resolve({ look, owned: [], needsFirstPick: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("'이대로 시작' 뒤 저장 응답 전에 다른 화면에 갔다 돌아오면, 응답 뒤 바로 다시 읽어 이미 골랐으면 돌아간다(로딩에서 멈추지 않는다)", async () => {
    let resolveSave: (value: unknown) => void = () => undefined;
    jest.mocked(saveAppearanceLook).mockImplementationOnce(() => new Promise((r) => (resolveSave = r)) as never);
    await render(<AppearanceSetupScreen />);
    await waitFor(() => expect(screen.getByTestId("preview-look")).toBeTruthy());
    await act(async () => fireEvent.press(screen.getByTestId("appearance-setup-start")));
    await act(async () => {
      blur();
      focus();
    });
    expect(router.back).not.toHaveBeenCalled();
    jest.mocked(getAppearance).mockResolvedValueOnce({ look, owned: [], needsFirstPick: false });
    await act(async () => {
      resolveSave({ look, owned: [], needsFirstPick: false });
      await new Promise((r) => setTimeout(r, 0));
    });
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
  });

  it("고르는 사이 계정이 바뀌면 앞 계정의 선택안을 저장하지 않고, 새 계정의 외모를 다시 읽어 그것으로 고른다", async () => {
    await render(<AppearanceSetupScreen />);
    await waitFor(() => expect(screen.getByTestId("preview-look")).toBeTruthy());
    jest.mocked(getAppearance).mockResolvedValueOnce({ look: { ...DEFAULT_APPEARANCE, hair: "bob" }, owned: [], needsFirstPick: true });
    jest.mocked(useSession).mockReturnValue({ currentUser: { id: 8 }, isHydrating: false } as never);
    await screen.rerender(<AppearanceSetupScreen />);
    await waitFor(() => expect(JSON.parse(screen.getByTestId("preview-look").props.children)).toMatchObject({ hair: "bob" }));
    jest.mocked(saveAppearanceLook).mockResolvedValue({ look: { ...DEFAULT_APPEARANCE, hair: "bob" }, owned: [], needsFirstPick: false });
    await act(async () => fireEvent.press(screen.getByTestId("appearance-setup-start")));
    expect(saveAppearanceLook).toHaveBeenCalledTimes(1);
    expect(saveAppearanceLook).toHaveBeenCalledWith(expect.objectContaining({ hair: "bob" }), { firstPick: true });
  });

  it("저장 응답을 받는 사이 로그인 세대가 바뀌면 이전 계정의 외모를 반영하지 않고, 지금 계정의 외모를 다시 읽는다", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const auth = require("@/lib/auth-expiry") as typeof import("@/lib/auth-expiry");
    jest.mocked(saveAppearanceLook).mockImplementationOnce(async () => {
      auth.advanceAuthGeneration();
      return { look: { ...look, hair: "side-part" }, owned: [], needsFirstPick: false };
    });
    await render(<AppearanceSetupScreen />);
    await waitFor(() => expect(screen.getByTestId("preview-look")).toBeTruthy());
    const reads = jest.mocked(getAppearance).mock.calls.length;
    await act(async () => fireEvent.press(screen.getByTestId("appearance-setup-start")));
    expect(currentPlayerAppearance()).toBeNull();
    expect(router.back).not.toHaveBeenCalled();
    await waitFor(() => expect(jest.mocked(getAppearance).mock.calls.length).toBe(reads + 1));
  });
});
