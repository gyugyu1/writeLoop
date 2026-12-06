// 인테리어 공방 창(components/interior-shop/interior-shop-sheet): 집 증축(한 번에 결제·나눠 갚기), 무이자 잔금 갚기, 공사 중 안내,
// 외관·벽지·바닥재 구매·장착, 잔금·공사 중 잠금 규칙, 한 번에 하나만 보내기(중복 탭), 실패·비로그인 처리.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { useState } from "react";
import InteriorShopSheet from "@/components/interior-shop/interior-shop-sheet";
import { BASIC_HOUSE_STYLES, DEFAULT_HOUSE_STATE, HOUSE_LEVELS } from "@/lib/house-upgrade";
import type { HouseRepayment, HouseUpgradeOrder, HouseUpgradeState } from "@/lib/types/house-upgrade";

jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/components/lobby-hud/use-hud-motion", () => ({ useReduceMotion: () => true }));

function makeState(overrides: Partial<HouseUpgradeState> = {}): HouseUpgradeState {
  return { ...DEFAULT_HOUSE_STATE, balance: 5000, equippedStyles: { ...BASIC_HOUSE_STYLES }, ownedStyles: [...DEFAULT_HOUSE_STATE.ownedStyles], ...overrides };
}

function withLevel(level: number, overrides: Partial<HouseUpgradeState> = {}): HouseUpgradeState {
  return makeState({ currentLevel: level, house: HOUSE_LEVELS[level - 1], ...overrides });
}

interface Api {
  refresh: jest.Mock;
  upgrade: jest.Mock;
  repay: jest.Mock;
  buyStyle: jest.Mock;
  equipStyle: jest.Mock;
}

function makeApi(): Api {
  return {
    refresh: jest.fn(),
    upgrade: jest.fn(),
    repay: jest.fn(),
    buyStyle: jest.fn(),
    equipStyle: jest.fn()
  };
}

// 홈의 useHouseUpgrade처럼 응답을 상태로 두는 틀
function Harness({ initial, api, signedIn = true, onClose }: { initial: HouseUpgradeState; api: Api; signedIn?: boolean; onClose: (changed: boolean) => void }) {
  const [state, setState] = useState(initial);
  const keep = <A extends unknown[]>(fn: jest.Mock) => async (...args: A) => {
    const next = (await fn(...args)) as HouseUpgradeState;
    setState(next);
    return next;
  };
  const house = {
    state,
    refresh: async () => {
      const next = (await api.refresh()) as HouseUpgradeState | null;
      if (next) setState(next);
      return next;
    },
    upgrade: keep<[HouseUpgradeOrder]>(api.upgrade),
    repay: keep<[HouseRepayment]>(api.repay),
    buyStyle: keep<[string]>(api.buyStyle),
    equipStyle: keep<[string]>(api.equipStyle)
  };
  return <InteriorShopSheet visible signedIn={signedIn} house={house} onClose={onClose} />;
}

async function open(initial: HouseUpgradeState, options: { api?: Api; signedIn?: boolean } = {}) {
  const api = options.api ?? makeApi();
  if (!api.refresh.getMockImplementation()) api.refresh.mockResolvedValue(initial);
  const onClose = jest.fn();
  await render(<Harness initial={initial} api={api} signedIn={options.signedIn} onClose={onClose} />);
  if (options.signedIn !== false) await waitFor(() => expect(screen.getByTestId("house-summary")).toBeTruthy());
  return { api, onClose };
}

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
}

describe("인테리어 공방 창", () => {
  it("브루노 인사, 집 단계·방 크기·보관함, 잔액, 로드맵을 보인다", async () => {
    await open(makeState({ balance: 1234 }));
    expect(screen.getByText("인테리어 공방")).toBeTruthy();
    expect(within(screen.getByTestId("bruno-bubble")).getByText(/어서 와요/)).toBeTruthy();
    const summary = within(screen.getByTestId("house-summary"));
    expect(summary.getByText("Lv.1 아담한 시작 집")).toBeTruthy();
    expect(summary.getByText("방 8×11칸 · 보관함 40칸")).toBeTruthy();
    expect(screen.getByLabelText("1,234룹 있어요")).toBeTruthy();
    const roadmap = within(screen.getByTestId("roadmap"));
    expect(roadmap.getByText("1,040룹 · 바로 완공")).toBeTruthy();
    expect(roadmap.getByText("2,340룹 · 다음 날 아침 완공")).toBeTruthy();
    expect(roadmap.getByText("4,550룹 · 다음 날 아침 완공")).toBeTruthy();
    expect(roadmap.getByText("방 9×12칸 · 보관함 60칸")).toBeTruthy();
    expect(roadmap.getByText("방 11×15칸 · 보관함 110칸")).toBeTruthy();
  });

  it("한 번에 결제로 다음 단계를 신청하면 새 단계가 보이고 닫을 때 바꿨다고 알린다", async () => {
    const api = makeApi();
    api.upgrade.mockResolvedValue(withLevel(2, { balance: 3960, justCompletedLevel: 2 }));
    const { onClose } = await open(makeState(), { api });
    expect(screen.getByText("1,040룹으로 증축하기")).toBeTruthy();
    await press("order-submit");
    expect(api.upgrade).toHaveBeenCalledWith({ targetLevel: 2, paymentMode: "UPFRONT" });
    await waitFor(() => expect(within(screen.getByTestId("house-summary")).getByText("Lv.2 아늑한 확장 집")).toBeTruthy());
    expect(within(screen.getByTestId("bruno-bubble")).getByText(/새 집이 벌써 완성/)).toBeTruthy();
    // 다음은 Lv.3 신청
    expect(screen.getByText("Lv.3 넉넉한 가든 하우스 신청")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("닫기"));
    expect(onClose).toHaveBeenCalledWith(true);
  });

  it("아무것도 바꾸지 않고 닫으면 바뀌지 않았다고 알린다", async () => {
    const { onClose } = await open(makeState());
    await fireEvent.press(screen.getByLabelText("닫기"));
    expect(onClose).toHaveBeenCalledWith(false);
  });

  it("Android 뒤로 가기 키도 같게 닫는다", async () => {
    const { onClose } = await open(makeState());
    await fireEvent(screen.root!, "requestClose");
    expect(onClose).toHaveBeenCalledWith(false);
  });

  it("나눠 갚기는 계약금 0룹이 기본이다(이자·기한 없음 안내)", async () => {
    const api = makeApi();
    api.upgrade.mockResolvedValue(withLevel(1, { balance: 5000, pendingLevel: 2, debtTotal: 1040, debtRemaining: 1040, debtTargetLevel: 2 }));
    await open(makeState(), { api });
    await press("mode-installment");
    expect(screen.getByText("이자도 기한도 없어요. 갚고 싶은 만큼 천천히 내요.")).toBeTruthy();
    expect(screen.getByTestId("down-summary").props.children).toBe("계약금 0룹 · 나눠 갚을 잔금 1,040룹");
    expect(screen.getByText("먼저 증축하기")).toBeTruthy();
    await press("order-submit");
    expect(api.upgrade).toHaveBeenCalledWith({ targetLevel: 2, paymentMode: "INSTALLMENT", downPayment: 0 });
  });

  it("일부를 먼저 내는 계약금(빠른 선택·직접 입력)을 보낸다", async () => {
    const api = makeApi();
    api.upgrade.mockResolvedValue(withLevel(1, { balance: 4700, pendingLevel: 2, debtTotal: 740, debtRemaining: 740, debtTargetLevel: 2 }));
    await open(makeState(), { api });
    await press("mode-installment");
    await press("down-300");
    expect(screen.getByTestId("down-summary").props.children).toBe("계약금 300룹 · 나눠 갚을 잔금 740룹");
    await fireEvent.changeText(screen.getByTestId("down-input"), "250");
    expect(screen.getByTestId("down-summary").props.children).toBe("계약금 250룹 · 나눠 갚을 잔금 790룹");
    await fireEvent.changeText(screen.getByTestId("down-input"), "300");
    await press("order-submit");
    expect(api.upgrade).toHaveBeenCalledWith({ targetLevel: 2, paymentMode: "INSTALLMENT", downPayment: 300 });
  });

  it("계약금이 룹보다 많거나 증축비 이상이면 보내지 않는다", async () => {
    const api = makeApi();
    await open(makeState({ balance: 200 }), { api });
    await press("mode-installment");
    await fireEvent.changeText(screen.getByTestId("down-input"), "500");
    expect(screen.getByText("300룹이 더 필요해요.")).toBeTruthy();
    expect(screen.getByTestId("order-submit").props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByTestId("down-input"), "1040");
    expect(screen.getByText("계약금은 1,039룹까지 낼 수 있어요.")).toBeTruthy();
    await press("order-submit");
    expect(api.upgrade).not.toHaveBeenCalled();
  });

  it("룹이 모자라면 한 번에 결제 버튼이 막히고 모자란 룹을 알린다", async () => {
    const api = makeApi();
    await open(makeState({ balance: 1000 }), { api });
    expect(screen.getByText("40룹 더 필요해요")).toBeTruthy();
    await press("order-submit");
    expect(api.upgrade).not.toHaveBeenCalled();
  });

  it("잔금은 일부만 갚을 수 있고 진행률·잔금이 바로 바뀐다", async () => {
    const api = makeApi();
    const owing = withLevel(1, { balance: 1000, pendingLevel: 3, debtTotal: 2340, debtRemaining: 2340, debtTargetLevel: 3 });
    api.repay.mockResolvedValue({ ...owing, balance: 700, debtRemaining: 2040 });
    await open(owing, { api });
    expect(within(screen.getByTestId("repay-panel")).getByText("남은 잔금 2,340룹")).toBeTruthy();
    expect(screen.getByTestId("debt-badge")).toBeTruthy();
    await press("repay-300");
    expect(api.repay).toHaveBeenCalledWith({ amount: 300 });
    await waitFor(() => expect(within(screen.getByTestId("repay-panel")).getByText("남은 잔금 2,040룹")).toBeTruthy());
    expect(within(screen.getByTestId("repay-panel")).getByText("300룹 갚았어요 · 전체 2,340룹")).toBeTruthy();
    expect(within(screen.getByTestId("bruno-bubble")).getByText(/차근차근 갚아/)).toBeTruthy();
    expect(screen.getByLabelText("700룹 있어요")).toBeTruthy();
  });

  it("직접 입력한 금액을 갚고, 남은 잔금보다 많으면 막는다", async () => {
    const api = makeApi();
    const owing = withLevel(2, { balance: 1000, debtTotal: 1000, debtRemaining: 1000, debtTargetLevel: 3 });
    api.repay.mockResolvedValue({ ...owing, debtRemaining: 750, balance: 750 });
    await open(owing, { api });
    await fireEvent.changeText(screen.getByTestId("repay-custom-input"), "1200");
    expect(screen.getByText("남은 잔금은 1,000룹이에요.")).toBeTruthy();
    expect(screen.getByTestId("repay-custom").props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByTestId("repay-custom-input"), "250");
    await press("repay-custom");
    expect(api.repay).toHaveBeenCalledWith({ amount: 250 });
    await waitFor(() => expect(screen.getByTestId("repay-custom-input").props.value).toBe(""));
  });

  it("전액 완납하면 잔금 판이 사라지고 브루노가 축하한다", async () => {
    const api = makeApi();
    const owing = withLevel(2, { balance: 800, debtTotal: 700, debtRemaining: 600, debtTargetLevel: 3 });
    api.repay.mockResolvedValue(withLevel(2, { balance: 200, debtTotal: 0, debtRemaining: 0, debtTargetLevel: null }));
    await open(owing, { api });
    await press("repay-full");
    expect(api.repay).toHaveBeenCalledWith({ payInFull: true });
    await waitFor(() => expect(screen.queryByTestId("repay-panel")).toBeNull());
    expect(screen.queryByTestId("debt-badge")).toBeNull();
    expect(within(screen.getByTestId("bruno-bubble")).getByText(/모두 갚았어요/)).toBeTruthy();
  });

  it("전액 완납은 룹이 모자라면 막힌다", async () => {
    const owing = withLevel(2, { balance: 100, debtTotal: 700, debtRemaining: 600, debtTargetLevel: 3 });
    await open(owing);
    expect(screen.getByTestId("repay-full").props.accessibilityState.disabled).toBe(true);
    expect(screen.getByText("전액 완납은 500룹이 더 필요해요.")).toBeTruthy();
    expect(screen.getByTestId("repay-100").props.accessibilityState.disabled).toBe(false);
    expect(screen.getByTestId("repay-300").props.accessibilityState.disabled).toBe(true);
  });

  it("잔금이 남으면 다음 단계 증축 신청만 잠기고 외관·벽지는 살 수 있다", async () => {
    const api = makeApi();
    const owing = withLevel(2, { balance: 1000, debtTotal: 700, debtRemaining: 600, debtTargetLevel: 3 });
    api.buyStyle.mockResolvedValue({ ...owing, balance: 740, ownedStyles: [...owing.ownedStyles, "roof-terracotta"] });
    await open(owing, { api });
    expect(screen.getByTestId("order-locked")).toBeTruthy();
    expect(screen.getByText("잔금을 모두 갚으면 다음 단계를 신청할 수 있어요.")).toBeTruthy();
    expect(screen.getByTestId("order-submit").props.accessibilityState.disabled).toBe(true);
    await press("tab-exterior");
    await press("style-buy-roof-terracotta");
    expect(api.buyStyle).toHaveBeenCalledWith("roof-terracotta");
    await waitFor(() => expect(screen.getByTestId("style-equip-roof-terracotta")).toBeTruthy());
  });

  it("공사 중이면 '내일 아침 완공돼요!' 안내와 잠금을 보이고 잔금·스타일은 쓸 수 있다", async () => {
    const api = makeApi();
    const building = withLevel(2, { balance: 1000, pendingLevel: 3, pendingCompleteDate: "2026-12-07", debtTotal: 2340, debtRemaining: 2000, debtTargetLevel: 3 });
    api.equipStyle.mockResolvedValue({ ...building, equippedStyles: { ...building.equippedStyles, wallpaper: "wallpaper-linen" } });
    await open({ ...building, ownedStyles: [...building.ownedStyles, "wallpaper-linen"] }, { api });
    const card = within(screen.getByTestId("construction-card"));
    expect(card.getByText("Lv.3 넉넉한 가든 하우스 공사 중")).toBeTruthy();
    expect(card.getByText("내일 아침 완공돼요!")).toBeTruthy();
    expect(screen.getByTestId("pending-badge")).toBeTruthy();
    expect(screen.getByText("공사가 끝나고 잔금을 모두 갚으면 다음 단계를 신청할 수 있어요.")).toBeTruthy();
    expect(screen.getByTestId("repay-panel")).toBeTruthy();
    expect(screen.getByTestId("repay-100").props.accessibilityState.disabled).toBe(false);
    await press("tab-interior");
    await press("style-equip-wallpaper-linen");
    expect(api.equipStyle).toHaveBeenCalledWith("wallpaper-linen");
  });

  it("공사만 하고 잔금이 없으면 다음 신청 잠김 이유가 공사 때문이라고 알린다", async () => {
    await open(withLevel(1, { balance: 1000, pendingLevel: 2 }));
    expect(screen.getByText("공사가 끝나면 다음 단계를 신청할 수 있어요.")).toBeTruthy();
    expect(screen.queryByTestId("repay-panel")).toBeNull();
  });

  it("가장 큰 집이면 더 넓힐 곳이 없다고 알린다", async () => {
    await open(withLevel(4));
    expect(screen.getByTestId("order-max")).toBeTruthy();
    expect(screen.getByText("가장 큰 집이에요")).toBeTruthy();
  });

  it("외관 칸에 지붕·외벽·현관문 스타일의 값과 보유·장착 표시를 보인다", async () => {
    await open(makeState({ ownedStyles: [...DEFAULT_HOUSE_STATE.ownedStyles, "wall-cream"] }));
    await press("tab-exterior");
    for (const id of ["roof", "wall", "door"]) expect(screen.getByTestId(`style-section-${id}`)).toBeTruthy();
    expect(screen.queryByTestId("style-section-wallpaper")).toBeNull();
    expect(within(screen.getByTestId("style-row-roof-terracotta")).getByText("200룹")).toBeTruthy();
    expect(within(screen.getByTestId("style-row-wall-brick")).getByText("330룹")).toBeTruthy();
    expect(within(screen.getByTestId("style-badge-roof-basic")).getByText("장착 중")).toBeTruthy();
    expect(within(screen.getByTestId("style-badge-wall-cream")).getByText("보유")).toBeTruthy();
    expect(screen.queryByTestId("style-badge-roof-slate")).toBeNull();
    expect(screen.getByTestId("swatch-roof-slate", { includeHiddenElements: true })).toBeTruthy();
  });

  it("벽지·바닥 칸에서 사고 장착한다(산 것은 자동으로 장착하지 않는다)", async () => {
    const api = makeApi();
    const bought = makeState({ balance: 4840, ownedStyles: [...DEFAULT_HOUSE_STATE.ownedStyles, "wallpaper-linen"] });
    api.buyStyle.mockResolvedValue(bought);
    api.equipStyle.mockResolvedValue({ ...bought, equippedStyles: { ...bought.equippedStyles, wallpaper: "wallpaper-linen" } });
    await open(makeState(), { api });
    await press("tab-interior");
    expect(screen.getByText("리넨 벽지")).toBeTruthy();
    expect(within(screen.getByTestId("style-row-floor-herringbone")).getByText("330룹")).toBeTruthy();
    await press("style-buy-wallpaper-linen");
    expect(api.buyStyle).toHaveBeenCalledWith("wallpaper-linen");
    await waitFor(() => expect(screen.getByTestId("style-equip-wallpaper-linen")).toBeTruthy());
    expect(api.equipStyle).not.toHaveBeenCalled();
    expect(screen.getByLabelText("4,840룹 있어요")).toBeTruthy();
    await press("style-equip-wallpaper-linen");
    expect(api.equipStyle).toHaveBeenCalledWith("wallpaper-linen");
    await waitFor(() => expect(screen.getByTestId("style-equipped-wallpaper-linen")).toBeTruthy());
    expect(within(screen.getByTestId("style-badge-wallpaper-linen")).getByText("장착 중")).toBeTruthy();
  });

  it("룹이 모자라면 스타일 구매가 막히고 모자란 룹을 알린다", async () => {
    const api = makeApi();
    await open(makeState({ balance: 100 }), { api });
    await press("tab-interior");
    expect(screen.getByTestId("style-buy-floor-pine").props.accessibilityState.disabled).toBe(true);
    expect(within(screen.getByTestId("style-row-floor-pine")).getByText("60룹이 더 필요해요")).toBeTruthy();
    await press("style-buy-floor-pine");
    expect(api.buyStyle).not.toHaveBeenCalled();
  });

  it("요청이 도는 동안 다시 눌러도 한 번만 보내고 다른 버튼도 막는다", async () => {
    const api = makeApi();
    let finish: (state: HouseUpgradeState) => void = () => undefined;
    api.buyStyle.mockReturnValue(new Promise<HouseUpgradeState>((resolve) => { finish = resolve; }));
    await open(makeState(), { api });
    await press("tab-exterior");
    await press("style-buy-roof-terracotta");
    await press("style-buy-roof-terracotta");
    await press("style-buy-wall-cream");
    expect(api.buyStyle).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("style-buy-wall-cream").props.accessibilityState.disabled).toBe(true);
    // 도는 동안 닫기도 막는다
    await fireEvent.press(screen.getByLabelText("닫기"));
    await act(async () => finish(makeState({ ownedStyles: [...DEFAULT_HOUSE_STATE.ownedStyles, "roof-terracotta"] })));
    await waitFor(() => expect(screen.getByTestId("style-equip-roof-terracotta")).toBeTruthy());
    expect(screen.getByTestId("style-buy-wall-cream").props.accessibilityState.disabled).toBe(false);
  });

  it("증축 요청도 도는 동안 한 번만 보낸다", async () => {
    const api = makeApi();
    api.upgrade.mockReturnValue(new Promise(() => undefined));
    await open(makeState(), { api });
    await press("order-submit");
    await press("order-submit");
    expect(api.upgrade).toHaveBeenCalledTimes(1);
  });

  it("요청이 실패하면 서버 안내를 그대로 보이고 창은 그대로 둔다", async () => {
    const api = makeApi();
    api.buyStyle.mockRejectedValue(new Error("룹이 부족해요."));
    const { onClose } = await open(makeState(), { api });
    await press("tab-exterior");
    await press("style-buy-roof-terracotta");
    await waitFor(() => expect(screen.getByTestId("shop-notice")).toBeTruthy());
    expect(screen.getByTestId("shop-notice").props.children).toBe("룹이 부족해요.");
    expect(screen.getByTestId("style-buy-roof-terracotta").props.accessibilityState.disabled).toBe(false);
    await fireEvent.press(screen.getByLabelText("닫기"));
    expect(onClose).toHaveBeenCalledWith(false);
  });

  it("서버 안내가 없는 실패는 기본 안내를 보인다", async () => {
    const api = makeApi();
    api.upgrade.mockRejectedValue(new Error(""));
    await open(makeState(), { api });
    await press("order-submit");
    await waitFor(() => expect(screen.getByText("집을 넓히지 못했어요.")).toBeTruthy());
  });

  it("로그인하지 않았으면 안내만 보이고 집 정보를 부르지 않는다", async () => {
    const api = makeApi();
    await open(makeState(), { api, signedIn: false });
    expect(screen.getByText("로그인하면 집을 넓히고 꾸밀 수 있어요.")).toBeTruthy();
    expect(screen.queryByTestId("tab-upgrade")).toBeNull();
    expect(api.refresh).not.toHaveBeenCalled();
  });

  it("집 정보를 불러오지 못하면 다시 시도할 수 있다", async () => {
    const api = makeApi();
    api.refresh.mockResolvedValueOnce(null).mockResolvedValue(makeState());
    await render(<Harness initial={makeState()} api={api} onClose={jest.fn()} />);
    await waitFor(() => expect(screen.getByText("집 정보를 불러오지 못했어요.")).toBeTruthy());
    await press("shop-retry");
    await waitFor(() => expect(screen.getByTestId("house-summary")).toBeTruthy());
    expect(api.refresh).toHaveBeenCalledTimes(2);
  });
});
