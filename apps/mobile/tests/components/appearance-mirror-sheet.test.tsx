// 미용실·메이크업 숍 거울 창(components/appearance/mirror-sheet): 가게마다 칸이 다르고(미용실 머리 모양·머리색, 메이크업 숍 눈·코·피부색),
// 기본·산 모양은 무료로 바꾸며, 아직 사지 않은 특별 모양을 고르면 'N룹에 사고 바꾸기'로 사고 나서 바꾼다. 룹이 모자라면 서버 안내를 보이고 바꾸지 않는다.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Dimensions } from "react-native";
import MirrorSheet from "@/components/appearance/mirror-sheet";
import { ApiError, getAppearance, getLoopPoints, purchaseAppearance, saveAppearanceLook } from "@/lib/api";
import { setItemCatalog, type CatalogItem } from "@/lib/item-catalog-store";
import { currentPlayerAppearance, DEFAULT_APPEARANCE, setPlayerAppearance } from "@/lib/lobby3d/appearance";
import { playSfx } from "@/lib/audio/sfx";

jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => {
  class ApiError extends Error {
    status: number;
    code?: string;
    constructor(message: string, status: number, code?: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
  return { ApiError, getAppearance: jest.fn(), getLoopPoints: jest.fn(), purchaseAppearance: jest.fn(), saveAppearanceLook: jest.fn() };
});
jest.mock("@/lib/audio/sfx", () => ({ playSfx: jest.fn() }));
jest.mock("@/components/lobby-hud/use-hud-motion", () => ({ useReduceMotion: () => true }));
jest.mock("@/components/home/closet-preview", () => {
  const { Text } = jest.requireActual("react-native");
  return { __esModule: true, default: ({ appearance }: { appearance: Record<string, string> }) => <Text testID="preview-look">{JSON.stringify(appearance)}</Text> };
});

function item(slot: string, part: string, tier: "basic" | "special", name: string, price: number | null = null): CatalogItem {
  return { id: `look-${slot}-${part}`, kind: "appearance", name, shopName: name, description: "", category: null, slot, price, draw: null, assets: null, part, tier, isDefault: false } as unknown as CatalogItem;
}

beforeEach(() => {
  setPlayerAppearance(null);
  setItemCatalog({
    version: "t",
    items: [
      item("hair", "buzz-cut", "basic", "짧은 머리"),
      item("hair", "wolf-cut", "special", "울프컷", 120),
      item("hair", "quiff", "special", "올린 앞머리", 120),
      item("hairColor", "ink", "basic", "먹빛"),
      item("eyes", "button", "basic", "단추 눈"),
      item("eyes", "starry", "special", "반짝 눈", 80),
      item("skin", "peach", "basic", "복숭아빛")
    ]
  });
  jest.mocked(getAppearance).mockReset().mockResolvedValue({ look: DEFAULT_APPEARANCE, owned: [{ slot: "hair", id: "quiff", acquiredAt: "2026-12-01T00:00:00Z" }], needsFirstPick: false });
  jest.mocked(purchaseAppearance).mockReset();
  jest.mocked(getLoopPoints).mockReset().mockResolvedValue({ balance: 380 } as never);
  jest.mocked(saveAppearanceLook).mockReset();
  jest.mocked(playSfx).mockClear();
});

async function open(shop: "salon" | "makeup", balance: number | null = null) {
  const onClose = jest.fn();
  const onBalance = jest.fn();
  const onApplied = jest.fn();
  await render(<MirrorSheet visible shop={shop} balance={balance} onClose={onClose} onBalance={onBalance} onApplied={onApplied} />);
  await waitFor(() => expect(screen.getByTestId("preview-look")).toBeTruthy());
  return { onClose, onBalance, onApplied };
}

describe("거울 창", () => {
  it("좁은 화면에서는 구매 전후 잔액을 줄이되 전체 금액을 읽는다", async () => {
    const window = { ...Dimensions.get("window"), width: 390 };
    const dimensions = jest.spyOn(Dimensions, "get").mockReturnValue(window);
    try {
      await open("salon", 12345);
      await fireEvent.press(screen.getByRole("radio", { name: "머리 모양 울프컷, 120룹" }));
      expect(screen.getByText("잔액 1.2만룹 → 구매 후 1.2만룹")).toBeTruthy();
      expect(screen.getByLabelText("잔액 12,345룹 → 구매 후 12,225룹")).toBeTruthy();
    } finally {
      dimensions.mockRestore();
    }
  });

  it("여러 부위의 합계가 잔액을 넘으면 구매를 막고, 한 부위만 고르면 남는 룹을 다시 계산한다", async () => {
    setItemCatalog({ version: "multi", items: [
      item("hair", "wolf-cut", "special", "울프컷", 2500),
      item("hairColor", "ink", "basic", "먹빛"),
      item("hairColor", "mint", "special", "민트", 1500)
    ] });
    await open("salon", 3000);
    await fireEvent.press(screen.getByRole("radio", { name: "머리 모양 울프컷, 2,500룹" }));
    expect(screen.getByText("잔액 3,000룹 → 구매 후 500룹")).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "머리색" }));
    await fireEvent.press(screen.getByRole("radio", { name: "머리색 민트, 1,500룹" }));
    const blocked = screen.getByRole("button", { name: "1,000룹 더 필요해요" });
    expect(blocked).toBeDisabled();
    await fireEvent.press(blocked);
    expect(purchaseAppearance).not.toHaveBeenCalled();
    expect(saveAppearanceLook).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("radio", { name: "머리색 먹빛" }));
    expect(screen.getByRole("button", { name: "2,500룹에 사고 바꾸기" })).toBeEnabled();
  });

  it("닫기 확인에서 계속 꾸미면 선택이 남고, 나가기를 눌러야 저장 없이 닫힌다", async () => {
    const { onClose } = await open("salon");
    await fireEvent.press(screen.getByRole("radio", { name: "머리 모양 울프컷, 120룹" }));
    await fireEvent.press(screen.getByLabelText("닫기"));
    expect(screen.getByText("저장하지 않고 나갈까요?")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "계속 꾸미기" }));
    expect(screen.getByRole("radio", { name: "머리 모양 울프컷, 120룹" })).toBeChecked();
    await fireEvent.press(screen.getByLabelText("닫기"));
    await fireEvent.press(screen.getByRole("button", { name: "나가기" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(purchaseAppearance).not.toHaveBeenCalled();
    expect(saveAppearanceLook).not.toHaveBeenCalled();
  });
  it("미용실은 머리 모양·머리색 탭이다", async () => {
    await open("salon");
    expect(screen.getAllByRole("tab").map((t) => t.props.accessibilityLabel)).toEqual(["머리 모양", "머리색"]);
    expect(screen.getByRole("header", { name: "미용실" })).toBeTruthy();
  });

  it("메이크업 숍은 눈·코·피부색 탭이다", async () => {
    await open("makeup");
    expect(screen.getAllByRole("tab").map((t) => t.props.accessibilityLabel)).toEqual(["눈", "코", "피부색"]);
    expect(screen.getByRole("header", { name: "메이크업 숍" })).toBeTruthy();
  });

  it("특별 모양은 가격을, 산 모양은 '가진 모양'을 보이고, 바뀐 것이 없으면 버튼이 꺼져 있다", async () => {
    await open("salon");
    expect(screen.getByRole("radio", { name: "머리 모양 울프컷, 120룹" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "머리 모양 올린 앞머리, 가진 모양" })).toBeTruthy();
    expect(screen.getByTestId("mirror-apply").props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("산 특별 모양으로는 사지 않고 무료로 바꾸고 창을 닫는다", async () => {
    const saved = { ...DEFAULT_APPEARANCE, hair: "quiff" };
    jest.mocked(saveAppearanceLook).mockResolvedValue({ look: saved, owned: [], needsFirstPick: false });
    const { onClose, onApplied } = await open("salon");
    await act(async () => fireEvent.press(screen.getByRole("radio", { name: "머리 모양 올린 앞머리, 가진 모양" })));
    expect(screen.getByText("이대로 바꾸기")).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByTestId("mirror-apply")));
    expect(purchaseAppearance).not.toHaveBeenCalled();
    // 바꾼 부위(머리 모양)만 보낸다
    expect(saveAppearanceLook).toHaveBeenCalledWith({ hair: "quiff" });
    expect(currentPlayerAppearance()).toEqual(saved);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onApplied).toHaveBeenCalledTimes(1);
    expect(playSfx).toHaveBeenCalledTimes(1);
    expect(playSfx).toHaveBeenCalledWith("makeoverHair");
  });

  it("메이크업 숍에서 저장하면 메이크업 소리를 낸다(저장하기 전에는 소리가 없다)", async () => {
    const saved = { ...DEFAULT_APPEARANCE, eyes: "starry" };
    jest.mocked(purchaseAppearance).mockResolvedValue({
      slot: "eyes", id: "starry", price: 80, balance: 300,
      appearance: { look: DEFAULT_APPEARANCE, owned: [{ slot: "eyes", id: "starry", acquiredAt: "x" }], needsFirstPick: false }
    });
    jest.mocked(saveAppearanceLook).mockResolvedValue({ look: saved, owned: [], needsFirstPick: false });
    await open("makeup");
    await act(async () => fireEvent.press(screen.getByRole("radio", { name: "눈 반짝 눈, 80룹" })));
    expect(playSfx).not.toHaveBeenCalled();
    await act(async () => fireEvent.press(screen.getByTestId("mirror-apply")));
    expect(playSfx).toHaveBeenCalledTimes(1);
    expect(playSfx).toHaveBeenCalledWith("makeoverMakeup");
  });

  it("사지 않은 특별 모양을 고르면 'N룹에 사고 바꾸기'로 사고 나서 바꾸고, 잔액을 알린다", async () => {
    const saved = { ...DEFAULT_APPEARANCE, hair: "wolf-cut" };
    jest.mocked(purchaseAppearance).mockResolvedValue({
      slot: "hair",
      id: "wolf-cut",
      price: 120,
      balance: 380,
      appearance: { look: DEFAULT_APPEARANCE, owned: [{ slot: "hair", id: "wolf-cut", acquiredAt: "x" }], needsFirstPick: false }
    });
    jest.mocked(saveAppearanceLook).mockResolvedValue({ look: saved, owned: [], needsFirstPick: false });
    const { onClose, onBalance, onApplied } = await open("salon");
    await act(async () => fireEvent.press(screen.getByRole("radio", { name: "머리 모양 울프컷, 120룹" })));
    expect(screen.getByText("120룹에 사고 바꾸기")).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByTestId("mirror-apply")));
    expect(purchaseAppearance).toHaveBeenCalledWith({ slot: "hair", id: "wolf-cut", price: 120 });
    expect(onBalance).toHaveBeenCalledWith(380);
    expect(saveAppearanceLook).toHaveBeenCalledWith({ hair: "wolf-cut" });
    expect(currentPlayerAppearance()).toEqual(saved);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onApplied).toHaveBeenCalledTimes(1);
  });

  it("룹이 모자라면 서버 안내를 보이고 바꾸지 않으며 창에 머문다", async () => {
    jest.mocked(purchaseAppearance).mockRejectedValue(new ApiError("룹이 모자라요", 409, "NOT_ENOUGH_LOOP_POINTS"));
    const { onClose, onApplied } = await open("makeup");
    await act(async () => fireEvent.press(screen.getByRole("radio", { name: "눈 반짝 눈, 80룹" })));
    await act(async () => fireEvent.press(screen.getByTestId("mirror-apply")));
    expect(screen.getByText("룹이 모자라요")).toBeTruthy();
    expect(saveAppearanceLook).not.toHaveBeenCalled();
    expect(currentPlayerAppearance()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(onApplied).not.toHaveBeenCalled();
    expect(playSfx).not.toHaveBeenCalled();
  });

  it("외모를 불러오지 못하면 다시 시도할 수 있다", async () => {
    jest.mocked(getAppearance).mockRejectedValueOnce(new Error("offline"));
    await render(<MirrorSheet visible shop="salon" balance={null} onClose={jest.fn()} />);
    await waitFor(() => expect(screen.getByText("거울을 불러오지 못했어요.")).toBeTruthy());
    await act(async () => fireEvent.press(screen.getByRole("button", { name: "다시 시도" })));
    await waitFor(() => expect(screen.getByTestId("preview-look")).toBeTruthy());
  });

  it("로그인하지 않았으면 로그인 안내를 보이고 바꿀 수 없다", async () => {
    jest.mocked(getAppearance).mockResolvedValueOnce(null);
    await render(<MirrorSheet visible shop="makeup" balance={null} onClose={jest.fn()} />);
    await waitFor(() => expect(screen.getByText("로그인하면 내 모습을 바꿀 수 있어요.")).toBeTruthy());
    expect(screen.getByTestId("mirror-apply").props.accessibilityState).toMatchObject({ disabled: true });
  });

  it.each([
    ["응답을 받지 못함(연결 끊김)", new TypeError("Network request failed")],
    ["게이트웨이 오류(504)", new ApiError("잠시 뒤 다시 시도해 주세요", 504)],
    ["이미 가졌다는 응답", new ApiError("이미 가진 모양이에요.", 409, "ALREADY_OWNED")]
  ])("구매 결과가 %s이면 외모를 다시 읽어, 가졌으면 그대로 무료로 바꾸고 서버 잔액으로 홈 잔액을 맞춘다", async (_name, failure) => {
    const saved = { ...DEFAULT_APPEARANCE, hair: "wolf-cut" };
    jest.mocked(purchaseAppearance).mockRejectedValue(failure);
    jest.mocked(getAppearance)
      .mockResolvedValueOnce({ look: DEFAULT_APPEARANCE, owned: [], needsFirstPick: false })
      .mockResolvedValueOnce({ look: DEFAULT_APPEARANCE, owned: [{ slot: "hair", id: "wolf-cut", acquiredAt: "x" }], needsFirstPick: false });
    jest.mocked(saveAppearanceLook).mockResolvedValue({ look: saved, owned: [], needsFirstPick: false });
    const { onClose, onBalance, onApplied } = await open("salon");
    await act(async () => fireEvent.press(screen.getByRole("radio", { name: "머리 모양 울프컷, 120룹" })));
    await act(async () => fireEvent.press(screen.getByTestId("mirror-apply")));
    expect(saveAppearanceLook).toHaveBeenCalledWith({ hair: "wolf-cut" });
    expect(currentPlayerAppearance()).toEqual(saved);
    expect(onBalance).toHaveBeenCalledWith(380);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onApplied).toHaveBeenCalledTimes(1);
  });

  it("응답을 받지 못했고 다시 읽어도 가지지 않았으면 바꾸지 않고 안내한다", async () => {
    jest.mocked(purchaseAppearance).mockRejectedValue(new TypeError("Network request failed"));
    jest.mocked(getAppearance).mockResolvedValue({ look: DEFAULT_APPEARANCE, owned: [], needsFirstPick: false });
    const { onClose, onApplied } = await open("salon");
    await act(async () => fireEvent.press(screen.getByRole("radio", { name: "머리 모양 울프컷, 120룹" })));
    await act(async () => fireEvent.press(screen.getByTestId("mirror-apply")));
    expect(saveAppearanceLook).not.toHaveBeenCalled();
    expect(screen.getByText("바꾸지 못했어요. 잠시 뒤 다시 눌러 주세요.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(onApplied).not.toHaveBeenCalled();
  });

  it("룹 부족처럼 처리 결과가 분명한 거절은 다시 읽지 않고 안내한다", async () => {
    jest.mocked(purchaseAppearance).mockRejectedValue(new ApiError("룹이 모자라요", 409, "NOT_ENOUGH_LOOP_POINTS"));
    await open("salon");
    const calls = jest.mocked(getAppearance).mock.calls.length;
    await act(async () => fireEvent.press(screen.getByRole("radio", { name: "머리 모양 울프컷, 120룹" })));
    await act(async () => fireEvent.press(screen.getByTestId("mirror-apply")));
    expect(jest.mocked(getAppearance).mock.calls.length).toBe(calls);
    expect(getLoopPoints).not.toHaveBeenCalled();
    expect(screen.getByText("룹이 모자라요")).toBeTruthy();
  });

  it("구매를 복구했지만 잔액을 읽지 못하면 잔액을 모른다(null)고 알려 홈이 다시 읽게 한다", async () => {
    const saved = { ...DEFAULT_APPEARANCE, hair: "wolf-cut" };
    jest.mocked(purchaseAppearance).mockRejectedValue(new TypeError("Network request failed"));
    jest.mocked(getAppearance)
      .mockResolvedValueOnce({ look: DEFAULT_APPEARANCE, owned: [], needsFirstPick: false })
      .mockResolvedValueOnce({ look: DEFAULT_APPEARANCE, owned: [{ slot: "hair", id: "wolf-cut", acquiredAt: "x" }], needsFirstPick: false });
    jest.mocked(getLoopPoints).mockRejectedValue(new TypeError("Network request failed"));
    jest.mocked(saveAppearanceLook).mockResolvedValue({ look: saved, owned: [], needsFirstPick: false });
    const { onBalance } = await open("salon");
    await act(async () => fireEvent.press(screen.getByRole("radio", { name: "머리 모양 울프컷, 120룹" })));
    await act(async () => fireEvent.press(screen.getByTestId("mirror-apply")));
    expect(onBalance).toHaveBeenCalledWith(null);
    expect(currentPlayerAppearance()).toEqual(saved);
  });

  it("구매를 복구하는 사이 계정이 바뀌면(ACCOUNT_CHANGED) 외모를 저장하지 않고 멈춘다", async () => {
    jest.mocked(purchaseAppearance).mockRejectedValue(new TypeError("Network request failed"));
    jest.mocked(getAppearance)
      .mockResolvedValueOnce({ look: DEFAULT_APPEARANCE, owned: [], needsFirstPick: false })
      .mockRejectedValueOnce(new ApiError("로그인한 계정이 바뀌어 이 요청을 마치지 않았어요.", 409, "ACCOUNT_CHANGED"));
    const { onClose, onBalance, onApplied } = await open("salon");
    await act(async () => fireEvent.press(screen.getByRole("radio", { name: "머리 모양 울프컷, 120룹" })));
    await act(async () => fireEvent.press(screen.getByTestId("mirror-apply")));
    expect(saveAppearanceLook).not.toHaveBeenCalled();
    expect(getLoopPoints).not.toHaveBeenCalled();
    expect(onBalance).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(onApplied).not.toHaveBeenCalled();
    expect(currentPlayerAppearance()).toBeNull();
  });

  it("구매한 뒤 저장하기 전에 로그인 세대가 바뀌면 저장하지 않는다", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const auth = require("@/lib/auth-expiry") as typeof import("@/lib/auth-expiry");
    jest.mocked(purchaseAppearance).mockImplementation(async () => {
      auth.advanceAuthGeneration();
      return { slot: "hair", id: "wolf-cut", price: 120, balance: 380, appearance: { look: DEFAULT_APPEARANCE, owned: [], needsFirstPick: false } };
    });
    const { onClose, onBalance, onApplied } = await open("salon");
    await act(async () => fireEvent.press(screen.getByRole("radio", { name: "머리 모양 울프컷, 120룹" })));
    await act(async () => fireEvent.press(screen.getByTestId("mirror-apply")));
    expect(saveAppearanceLook).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(onApplied).not.toHaveBeenCalled();
    // 이전 계정의 잔액·외모를 반영하지 않는다
    expect(onBalance).not.toHaveBeenCalled();
    expect(currentPlayerAppearance()).toBeNull();
    expect(screen.getByText("로그인한 계정이 바뀌어 이 요청을 마치지 않았어요.")).toBeTruthy();
  });

  it("저장 응답을 받는 사이 로그인 세대가 바뀌면 이전 계정의 외모를 반영하지 않고 창도 닫지 않는다", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const auth = require("@/lib/auth-expiry") as typeof import("@/lib/auth-expiry");
    jest.mocked(saveAppearanceLook).mockImplementation(async () => {
      auth.advanceAuthGeneration();
      return { look: { ...DEFAULT_APPEARANCE, hair: "quiff" }, owned: [], needsFirstPick: false };
    });
    const { onClose, onApplied } = await open("salon");
    await act(async () => fireEvent.press(screen.getByRole("radio", { name: "머리 모양 올린 앞머리, 가진 모양" })));
    await act(async () => fireEvent.press(screen.getByTestId("mirror-apply")));
    expect(currentPlayerAppearance()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(onApplied).not.toHaveBeenCalled();
  });
});
