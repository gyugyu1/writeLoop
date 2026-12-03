// 피팅 창은 머리 줄(× 피팅룸)과 아래 버튼 줄(취소·피팅 마치기)이 늘 보이고, 가운데 옷 목록 하나만 스크롤한다.
// 전에는 버튼 줄이 판 전체 스크롤 안에 있어 목록이 길면 밀려 사라졌다(2026-12-03 사용자 보고: 장바구니 버튼이 사라짐).
import { render, screen, within } from "@testing-library/react-native";
import type { TestInstance } from "test-renderer";
import ClothingFittingSheet from "@/components/lobby3d/clothing-fitting-sheet";
import * as catalogStore from "@/lib/item-catalog-store";
import { NO_LOOK } from "@/lib/lobby3d/wear";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

function wearable(id: string, slot: string) {
  const file = { url: `/api/catalog/files/${id}.glb`, sha256: id.padEnd(64, "0").slice(0, 64), size: 1 };
  return {
    id, kind: "wearable" as const, name: id, shopName: id, description: "", category: "clothes" as const, slot, price: 60,
    draw: { attach: "bone", bone: "head", body: 3 }, assets: { model: file, icon: null }
  };
}

async function renderSheet(look = NO_LOOK, equippedLook = NO_LOOK) {
  catalogStore.setItemCatalog({ version: "fitting-scroll", items: [wearable("capGreen", "hat"), wearable("shortsBrown", "bottom")] as never });
  await render(
    <ClothingFittingSheet
      visible
      reduceMotion
      equippedLook={equippedLook}
      look={look}
      baseLook={NO_LOOK}
      owned={new Set(["capGreen", "shortsBrown"])}
      onWear={jest.fn()}
      onOutfit={jest.fn()}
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

it("아래 버튼 줄은 스크롤 밖 고정 칸에 있고, 옷 목록 스크롤 하나만 부위를 담는다", async () => {
  await renderSheet();

  // '모자' 부위 이름에서 위로 올라가며 만나는 스크롤은 옷 목록 하나뿐이다(판 전체 스크롤이 없다)
  const scrolls = scrollsAbove(screen.getByText("모자"));
  expect(scrolls).toHaveLength(1);
  const [list] = scrolls;
  expect(within(list).getByText("하의")).toBeTruthy();
  expect(within(list).queryByText("피팅 마치기")).toBeNull();

  // 버튼 줄은 스크롤 안이 아니라 고정 칸에 있다
  const confirm = screen.getByText("피팅 마치기");
  expect(scrollsAbove(confirm)).toHaveLength(0);
  expect(within(screen.getByTestId("lobby-sheet-footer")).getByText("피팅 마치기")).toBeTruthy();
  expect(within(screen.getByTestId("lobby-sheet-footer")).getByText("취소")).toBeTruthy();
});

it("머리 줄 닫기·제목도 스크롤 밖에 있다", async () => {
  await renderSheet();
  expect(scrollsAbove(screen.getByText("피팅룸"))).toHaveLength(0);
  expect(scrollsAbove(screen.getByLabelText("닫기"))).toHaveLength(0);
});

it("상품 이름은 두 줄까지 보이고, 입은 옷은 '시착 중' 표시가 붙는다", async () => {
  await renderSheet({ ...NO_LOOK, hat: "capGreen" });
  expect(screen.getAllByText("capGreen").every((node) => node.props.numberOfLines === 2)).toBe(true);
  expect(screen.getAllByText("시착 중")).toHaveLength(1);
});

it("원래 착용한 아이템은 시착과 구분해 읽는다", async () => {
  const look = { ...NO_LOOK, hat: "capGreen" };
  await renderSheet(look, look);
  expect(screen.getByRole("button", { name: "capGreen, 가진 옷", selected: true, value: { text: "착용 중" } })).toBeTruthy();
});
