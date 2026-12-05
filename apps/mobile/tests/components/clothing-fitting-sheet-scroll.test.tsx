// 피팅 창은 머리 줄(× 피팅룸)과 아래 버튼 줄(취소·피팅 마치기)이 늘 보이고, 가운데 옷 목록 하나만 스크롤한다.
// 전에는 버튼 줄이 판 전체 스크롤 안에 있어 목록이 길면 밀려 사라졌다(2026-12-03 사용자 보고: 장바구니 버튼이 사라짐).
import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import type { TestInstance } from "test-renderer";
import ClothingFittingSheet from "@/components/lobby3d/clothing-fitting-sheet";
import * as catalogStore from "@/lib/item-catalog-store";
import { NO_LOOK, type WearLook } from "@/lib/lobby3d/wear";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

function wearable(id: string, slot: string) {
  const file = { url: `/api/catalog/files/${id}.glb`, sha256: id.padEnd(64, "0").slice(0, 64), size: 1 };
  return {
    id, kind: "wearable" as const, name: id, shopName: id, description: "", category: "clothes" as const, slot, price: 60,
    draw: { attach: "bone", bone: "head", body: 3 }, assets: { model: file, icon: null }
  };
}

async function renderSheet(look = NO_LOOK, equippedLook = NO_LOOK, onWear = jest.fn()) {
  catalogStore.setItemCatalog({ version: "fitting-scroll", items: [wearable("capGreen", "hat"), wearable("shortsBrown", "bottom")] as never });
  await render(
    <ClothingFittingSheet
      visible
      reduceMotion
      equippedLook={equippedLook}
      look={look}
      baseLook={NO_LOOK}
      owned={new Set(["capGreen", "shortsBrown"])}
      onWear={onWear}
      onCancel={jest.fn()}
      onFinish={jest.fn()}
    />
  );
}

function scrollsAbove(node: TestInstance): TestInstance[] {
  const scrolls: TestInstance[] = [];
  for (let n: TestInstance | null = node; n; n = n.parent) if (n.type === "RCTScrollView") scrolls.push(n);
  return scrolls;
}

it("아래 버튼 줄은 스크롤 밖 고정 칸에 있고, 옷 목록 스크롤 하나만 옷 칸을 담는다", async () => {
  await renderSheet();

  // 첫 부위(모자) 옷 칸에서 위로 올라가며 만나는 스크롤은 옷 목록 하나뿐이다(판 전체 스크롤이 없다)
  const scrolls = scrollsAbove(screen.getByText("capGreen"));
  expect(scrolls).toHaveLength(1);
  expect(within(scrolls[0]).queryByText("피팅 마치기")).toBeNull();

  // 버튼 줄은 스크롤 안이 아니라 고정 칸에 있다
  const confirm = screen.getByText("피팅 마치기");
  expect(scrollsAbove(confirm)).toHaveLength(0);
  expect(within(screen.getByTestId("lobby-sheet-footer")).getByText("피팅 마치기")).toBeTruthy();
  expect(within(screen.getByTestId("lobby-sheet-footer")).getByText("취소")).toBeTruthy();
  expect(screen.getByText("새로 담을 옷이 없어요")).toBeTruthy();
});

it("세트 버튼이 없고, 부위 탭만 있다('전체' 탭 없음)", async () => {
  await renderSheet();
  expect(screen.queryByText("항구 산책 · 마린")).toBeNull();
  expect(screen.queryByText("한국군 밀리터리")).toBeNull();
  expect(screen.queryByText("전체")).toBeNull();
  // 옷이 있는 부위만 탭이 된다
  expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual(["모자", "하의"]);
});

it("한 번에 한 부위 옷만 보이고, 탭을 누르면 그 부위 옷으로 바뀐다", async () => {
  await renderSheet();
  expect(screen.getByRole("tab", { name: "모자", selected: true })).toBeTruthy();
  expect(screen.getByText("capGreen")).toBeTruthy();
  expect(screen.queryByText("shortsBrown")).toBeNull();

  await fireEvent.press(screen.getByRole("tab", { name: "하의" }));
  expect(screen.getByRole("tab", { name: "하의", selected: true })).toBeTruthy();
  expect(screen.getByText("shortsBrown")).toBeTruthy();
  expect(screen.queryByText("capGreen")).toBeNull();
});

it("입고 있는 부위가 있으면 그 탭이 먼저 열린다", async () => {
  await renderSheet({ ...NO_LOOK, bottom: "shortsBrown" });
  expect(screen.getByRole("tab", { name: "하의", selected: true })).toBeTruthy();
  expect(screen.getByText("shortsBrown")).toBeTruthy();
});

it("옷 칸을 누르면 입고, 입은 칸을 다시 누르면 벗는다", async () => {
  const onWear = jest.fn();
  await renderSheet(NO_LOOK, NO_LOOK, onWear);
  await fireEvent.press(screen.getByRole("button", { name: "capGreen, 가진 옷" }));
  expect(onWear).toHaveBeenCalledWith("hat", "capGreen");
});

it("머리 줄 닫기·제목도 스크롤 밖에 있다", async () => {
  await renderSheet();
  expect(scrollsAbove(screen.getByText("피팅룸"))).toHaveLength(0);
  expect(scrollsAbove(screen.getByLabelText("닫기"))).toHaveLength(0);
});

it("상품 이름은 한 줄로 줄이고, 입은 옷은 '시착 중' 표시가 붙는다", async () => {
  await renderSheet({ ...NO_LOOK, hat: "capGreen" });
  expect(screen.getAllByText("capGreen").every((node) => node.props.numberOfLines === 1)).toBe(true);
  expect(screen.getAllByText("시착 중")).toHaveLength(1);
});

it("입은 칸을 다시 누르면 벗는다", async () => {
  const onWear = jest.fn();
  await renderSheet({ ...NO_LOOK, hat: "capGreen" }, NO_LOOK, onWear);
  await fireEvent.press(screen.getByRole("button", { name: "capGreen, 가진 옷" }));
  expect(onWear).toHaveBeenCalledWith("hat", null);
});

// 실제 상태로 look을 들고 있는 부모(로비 화면처럼 onWear가 look을 바꾼다)
function StatefulSheet({ initial, visible = true }: { initial: WearLook; visible?: boolean }) {
  const [look, setLook] = useState<WearLook>(initial);
  return (
    <ClothingFittingSheet
      visible={visible}
      reduceMotion
      equippedLook={NO_LOOK}
      look={look}
      baseLook={NO_LOOK}
      owned={new Set(["capGreen", "shortsBrown", "topRed"])}
      onWear={(slot, id) => setLook((current) => ({ ...current, [slot]: id }))}
      onCancel={jest.fn()}
      onFinish={jest.fn()}
    />
  );
}

function setThreeSlotCatalog() {
  catalogStore.setItemCatalog({ version: "fitting-tabs", items: [wearable("capGreen", "hat"), wearable("topRed", "top"), wearable("shortsBrown", "bottom")] as never });
}

it("상의만 입은 채 열면 상의 탭이 열리고, 상의를 벗어 look이 비어도 상의 탭에 머문다", async () => {
  setThreeSlotCatalog();
  await render(<StatefulSheet initial={{ ...NO_LOOK, top: "topRed" }} />);
  expect(screen.getByRole("tab", { name: "상의", selected: true })).toBeTruthy();

  await fireEvent.press(screen.getByRole("button", { name: "topRed, 가진 옷" }));

  // 벗은 뒤: look이 비었지만 첫 탭(모자)이나 다른 부위로 넘어가지 않는다
  expect(screen.getByRole("tab", { name: "상의", selected: true })).toBeTruthy();
  expect(screen.getByRole("button", { name: "topRed, 가진 옷", selected: false })).toBeTruthy();
  expect(screen.queryByText("capGreen")).toBeNull();
});

it("닫았다가 다른 착용 상태로 다시 열면 새로 입은 부위 탭이 열린다", async () => {
  setThreeSlotCatalog();
  const { rerender } = await render(<StatefulSheet initial={{ ...NO_LOOK, top: "topRed" }} />);
  // 상의를 벗고 하의를 입은 뒤, 다른 탭(상의)을 보다가 닫는다
  await fireEvent.press(screen.getByRole("button", { name: "topRed, 가진 옷" }));
  await fireEvent.press(screen.getByRole("tab", { name: "하의" }));
  await fireEvent.press(screen.getByRole("button", { name: "shortsBrown, 가진 옷" }));
  await fireEvent.press(screen.getByRole("tab", { name: "상의" }));
  expect(screen.getByRole("tab", { name: "상의", selected: true })).toBeTruthy();

  await rerender(<StatefulSheet initial={NO_LOOK} visible={false} />);
  await rerender(<StatefulSheet initial={NO_LOOK} visible />);
  // 다시 열면 직접 고른 상의 탭이 아니라 입고 있는 하의 탭이 열린다
  expect(screen.getByRole("tab", { name: "하의", selected: true })).toBeTruthy();
});

it("원래 착용한 아이템은 시착과 구분해 읽는다", async () => {
  const look = { ...NO_LOOK, hat: "capGreen" };
  await renderSheet(look, look);
  expect(screen.getByRole("button", { name: "capGreen, 가진 옷", selected: true, value: { text: "착용 중" } })).toBeTruthy();
});
