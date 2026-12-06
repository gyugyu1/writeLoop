// 내정보의 가구 버프 적용 중 표시: 적용 중이면 제목과 버프 줄, 없으면 짧은 안내 한 줄, 모르면 아무것도 그리지 않는다.
import { render, screen } from "@testing-library/react-native";
import FurnitureBuffStatus, { FURNITURE_BUFF_ACTIVE_TITLE, FURNITURE_BUFF_EMPTY_NOTICE } from "@/components/me/furniture-buff-status";
import type { FurnitureBuff, FurnitureBuffCategory } from "@/lib/types";

const LABELS: Record<FurnitureBuffCategory, [string, string]> = {
  BED: ["꿀잠 버프", "질문 답변"], DESK: ["집중 버프", "일기 첫 피드백"], LIGHT: ["아늑한 불빛 버프", "지금 영어로"], PLANT: ["싱그러운 돌봄 버프", "NPC 활동"]
};
const buff = (category: FurnitureBuffCategory, patch: Partial<FurnitureBuff> = {}): FurnitureBuff => ({
  category, status: "NONE", furnitureType: null, furnitureItemId: null, bonusAmount: 0, buffLabel: LABELS[category][0], targetActivityLabel: LABELS[category][1],
  activatedAt: null, consumedAt: null, ...patch
});
const four = (patches: Partial<Record<FurnitureBuffCategory, Partial<FurnitureBuff>>> = {}) =>
  (["BED", "DESK", "LIGHT", "PLANT"] as const).map((category) => buff(category, patches[category]));

test("적용 중인 버프가 있으면 제목과 버프마다 한 줄(이름 · 활동 +N룹)만 보이고, 미발동 항목은 나열하지 않는다", async () => {
  await render(<FurnitureBuffStatus buffs={four({ BED: { status: "ACTIVE", bonusAmount: 20 }, DESK: { status: "ACTIVE", bonusAmount: 15 } })} />);
  expect(screen.getByText(FURNITURE_BUFF_ACTIVE_TITLE)).toBeOnTheScreen();
  expect(screen.getByText("꿀잠 버프 · 질문 답변 +20룹")).toBeOnTheScreen();
  expect(screen.getByText("집중 버프 · 일기 첫 피드백 +15룹")).toBeOnTheScreen();
  expect(screen.queryByText(/아늑한 불빛 버프/)).toBeNull();
  expect(screen.queryByText(/싱그러운 돌봄 버프/)).toBeNull();
  expect(screen.queryByText(/미발동/)).toBeNull();
  expect(screen.queryByText(FURNITURE_BUFF_EMPTY_NOTICE)).toBeNull();
});

test("오늘 이미 쓴 버프는 작은 글로 곁들인다", async () => {
  await render(<FurnitureBuffStatus buffs={four({ BED: { status: "ACTIVE", bonusAmount: 20 }, PLANT: { status: "CONSUMED", bonusAmount: 8 } })} />);
  expect(screen.getByText(FURNITURE_BUFF_ACTIVE_TITLE)).toBeOnTheScreen();
  expect(screen.getByText("오늘 사용한 버프 · 싱그러운 돌봄 버프")).toBeOnTheScreen();
});

test("적용 중인 것이 없고 오늘 쓴 버프만 있으면 쓴 버프를 작게 보이고 제목은 없다", async () => {
  await render(<FurnitureBuffStatus buffs={four({ BED: { status: "CONSUMED" }, DESK: { status: "CONSUMED" } })} />);
  expect(screen.getByText("오늘 사용한 버프 · 꿀잠 버프, 집중 버프")).toBeOnTheScreen();
  expect(screen.queryByText(FURNITURE_BUFF_ACTIVE_TITLE)).toBeNull();
});

test("아무 버프도 없으면 짧은 안내 한 줄만 보인다", async () => {
  await render(<FurnitureBuffStatus buffs={four()} />);
  expect(screen.getByText("적용 중인 가구 버프가 없어요 · 방 가구를 눌러 켜 보세요")).toBeOnTheScreen();
  expect(screen.queryByText(FURNITURE_BUFF_ACTIVE_TITLE)).toBeNull();
});

test("서버가 이름을 주지 않았으면 앱 기본 이름으로 보인다", async () => {
  await render(<FurnitureBuffStatus buffs={four({ LIGHT: { status: "ACTIVE", bonusAmount: 10, buffLabel: "", targetActivityLabel: "" } })} />);
  expect(screen.getByText("아늑한 불빛 버프 · 지금 영어로 +10룹")).toBeOnTheScreen();
});

test("상태를 모르면(불러오기 전·실패·비로그인) 아무것도 그리지 않는다", async () => {
  await render(<FurnitureBuffStatus buffs={null} />);
  expect(screen.queryByTestId("me-furniture-buff-status")).toBeNull();
  expect(screen.queryByText(FURNITURE_BUFF_EMPTY_NOTICE)).toBeNull();
});
