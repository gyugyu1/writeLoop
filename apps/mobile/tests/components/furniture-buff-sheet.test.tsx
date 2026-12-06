// 오늘의 가구 버프 알약과 시트: 알약은 켠 개수(N/4)를 보이고 누를 수 있으며, 시트는 네 카테고리의 상태·사용한 가구·안내를 보인다.
import { fireEvent, render, screen } from "@testing-library/react-native";
import FurnitureBuffPill from "@/components/lobby-hud/furniture-buff-pill";
import FurnitureBuffSheet from "@/components/home/furniture-buff-sheet";
import { emptyFurnitureBuffs } from "@/lib/furniture-buffs";
import type { FurnitureBuff } from "@/lib/types";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const withStatus = (): FurnitureBuff[] => {
  const [bed, desk, light, plant] = emptyFurnitureBuffs();
  return [
    { ...bed, status: "ACTIVE", furnitureType: "bed", furnitureItemId: "bed-1", bonusAmount: 15 },
    { ...desk, status: "CONSUMED", furnitureType: "desk", furnitureItemId: "desk", bonusAmount: 5 },
    light,
    plant
  ];
};

describe("알약", () => {
  test("켠 버프가 없으면 0/4, 켜진·사용한 버프는 센다", async () => {
    await render(<FurnitureBuffPill buffs={emptyFurnitureBuffs()} onPress={jest.fn()} />);
    expect(screen.getByText("가구 버프 0/4")).toBeTruthy();
    await screen.rerender(<FurnitureBuffPill buffs={withStatus()} onPress={jest.fn()} />);
    expect(screen.getByText("가구 버프 2/4")).toBeTruthy();
  });

  test("누르면 열기를 부르고, 화면 읽기 이름이 상태를 말한다", async () => {
    const onPress = jest.fn();
    await render(<FurnitureBuffPill buffs={withStatus()} onPress={onPress} />);
    const pill = screen.getByLabelText("오늘의 가구 버프, 켜진 버프 1개, 사용 완료 1개, 자세히 보기");
    await fireEvent.press(pill);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("시트", () => {
  test("네 카테고리의 이름·활동·상태와 업그레이드 안내를 보인다", async () => {
    await render(<FurnitureBuffSheet visible buffs={withStatus()} onClose={jest.fn()} />);
    expect(screen.getByText("오늘의 가구 버프")).toBeTruthy();
    expect(screen.getByText("꿀잠 버프 · 질문 답변")).toBeTruthy();
    expect(screen.getByText("집중 버프 · 일기 첫 피드백")).toBeTruthy();
    expect(screen.getByText("아늑한 불빛 버프 · 지금 영어로")).toBeTruthy();
    expect(screen.getByText("싱그러운 돌봄 버프 · NPC 활동")).toBeTruthy();
    expect(screen.getByText("켜짐 +15룹")).toBeTruthy();
    expect(screen.getByText("오늘 사용 완료")).toBeTruthy();
    expect(screen.getAllByText("미발동")).toHaveLength(2);
    expect(screen.getByText("침대")).toBeTruthy();
    expect(screen.getByText("더 좋은 가구를 놓으면 미사용 버프가 업그레이드돼요")).toBeTruthy();
  });

  test("닫기 버튼과 어두운 막을 누르면 닫는다", async () => {
    const onClose = jest.fn();
    await render(<FurnitureBuffSheet visible buffs={emptyFurnitureBuffs()} onClose={onClose} />);
    await fireEvent.press(screen.getByLabelText("닫기"));
    await fireEvent.press(screen.getByLabelText("오늘의 가구 버프 닫기", { includeHiddenElements: true }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test("닫혀 있으면 아무것도 보이지 않는다", async () => {
    await render(<FurnitureBuffSheet visible={false} buffs={emptyFurnitureBuffs()} onClose={jest.fn()} />);
    expect(screen.queryByText("오늘의 가구 버프")).toBeNull();
  });
});
