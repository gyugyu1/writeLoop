// 피팅 창 옷 목록은 아래에서 올라오는 판(LobbySheet)의 세로 스크롤 안에 든 또 하나의 세로 스크롤이다.
// Android는 안쪽 스크롤에 nestedScrollEnabled가 없으면 끌기를 바깥 판이 가져가 목록이 내려가지 않는다
// (2026-11-30 사용자 보고: 피팅룸에서 모자 줄만 보이고 스크롤이 안 됨).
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

it("옷 목록 스크롤은 바깥 판 스크롤 안에서도 끌리게 nestedScrollEnabled를 켠다", async () => {
  catalogStore.setItemCatalog({ version: "fitting-scroll", items: [wearable("capGreen", "hat"), wearable("shortsBrown", "bottom")] as never });
  await render(
    <ClothingFittingSheet
      visible
      look={NO_LOOK}
      owned={new Set(["capGreen", "shortsBrown"])}
      onWear={jest.fn()}
      onOutfit={jest.fn()}
      onCancel={jest.fn()}
      onFinish={jest.fn()}
    />
  );

  // '모자' 부위 이름에서 위로 올라가며 만나는 스크롤 둘: 먼저 옷 목록, 다음 바깥 판
  const scrolls: TestInstance[] = [];
  for (let node: TestInstance | null = screen.getByText("모자"); node; node = node.parent) {
    if (node.type === "RCTScrollView") scrolls.push(node);
  }
  expect(scrolls).toHaveLength(2);
  const [list, panel] = scrolls;
  // 옷 목록 스크롤에는 아래 부위(하의)까지 들어 있고 아래 버튼은 없다. 바깥 판 스크롤에는 버튼이 있다
  expect(within(list).getByText("하의")).toBeTruthy();
  expect(within(list).queryByText("장바구니에 넣기")).toBeNull();
  expect(within(panel).getByText("장바구니에 넣기")).toBeTruthy();
  expect(list.props.nestedScrollEnabled).toBe(true);
});
