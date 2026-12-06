// 집 완공 축하 창(components/interior-shop/house-completion-modal): 새 단계 이름·방 크기·보관함 늘어난 만큼을 알리고,
// 확인·Android 뒤로 가기 모두 onClose를 한 번 부른다. 소식이 없으면 아무것도 그리지 않는다.
import { fireEvent, render, screen } from "@testing-library/react-native";
import HouseCompletionModal from "@/components/interior-shop/house-completion-modal";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/components/lobby-hud/use-hud-motion", () => ({ useReduceMotion: () => true }));

describe("집 완공 축하 창", () => {
  it.each([
    [2, "Lv.2 아늑한 확장 집", "방 8×11칸 → 9×12칸", "보관함 40칸 → 60칸"],
    [3, "Lv.3 넉넉한 가든 하우스", "방 9×12칸 → 10×14칸", "보관함 60칸 → 80칸"],
    [4, "Lv.4 꿈의 드림 하우스", "방 10×14칸 → 11×15칸", "보관함 80칸 → 110칸"]
  ])("Lv.%i 완공을 축하하고 늘어난 방·보관함을 알린다", async (level, name, room, capacity) => {
    await render(<HouseCompletionModal visible level={level} onClose={jest.fn()} />);
    expect(screen.getByText("새 집이 완성됐어요!")).toBeOnTheScreen();
    expect(screen.getByText(name)).toBeOnTheScreen();
    expect(screen.getByTestId("completion-room").props.children).toBe(room);
    expect(screen.getByTestId("completion-capacity").props.children).toBe(capacity);
  });

  it("'좋아요'를 누르면 닫는다", async () => {
    const onClose = jest.fn();
    await render(<HouseCompletionModal visible level={2} onClose={onClose} />);
    await fireEvent.press(screen.getByTestId("completion-ok"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Android 뒤로 가기 키로도 닫는다", async () => {
    const onClose = jest.fn();
    await render(<HouseCompletionModal visible level={3} onClose={onClose} />);
    await fireEvent(screen.root!, "requestClose");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("소식이 없으면 그리지 않는다", async () => {
    await render(<HouseCompletionModal visible level={null} onClose={jest.fn()} />);
    expect(screen.queryByText("새 집이 완성됐어요!")).toBeNull();
  });

  it("보이지 않는 동안에는 창이 열리지 않는다", async () => {
    await render(<HouseCompletionModal visible={false} level={2} onClose={jest.fn()} />);
    expect(screen.queryByText("새 집이 완성됐어요!")).toBeNull();
  });
});
