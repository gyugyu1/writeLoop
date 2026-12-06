// 내 방 로비의 '오늘의 가구 버프' 알약과 가구 상호작용 알림: 알약은 방이 한가할 때만 보이고, 가구 알림의 안내 글은 로비 알림(토스트)에 뜬다.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { LobbySim } from "@/lib/lobby3d/engine/sim";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import type { FurnitureInteractionEvent } from "@/lib/lobby3d/furniture-interactions";
import { emptyFurnitureBuffs } from "@/lib/furniture-buffs";
import type { FurnitureBuff } from "@/lib/types";

let mockCanvas: Lobby3dCanvasProps;
jest.mock("@/components/lobby3d/lobby3d-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    __esModule: true,
    default: (props: Lobby3dCanvasProps) => {
      mockCanvas = props;
      React.useEffect(() => { props.onRoomShown?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
      return React.createElement("Lobby3dCanvasMock");
    }
  };
});
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const buffs = (): FurnitureBuff[] => {
  const [bed, ...rest] = emptyFurnitureBuffs();
  return [{ ...bed, status: "ACTIVE", furnitureType: "bed", furnitureItemId: "bed-1", bonusAmount: 15 }, ...rest];
};
const bedEvent: FurnitureInteractionEvent = { itemId: "bed-1", type: "bed", kind: "lie", category: "BED", bonus: 15 };

async function renderLobby(props: Partial<Parameters<typeof Lobby3dScreen>[0]> = {}) {
  const view = await render(<Lobby3dScreen devPanel={false} showFps={false} {...props} />);
  await act(async () => { await Promise.resolve(); });
  return view;
}

afterEach(() => jest.restoreAllMocks());

it("내 방이 한가하면 켠 개수 알약이 보이고, 누르면 시트 열기를 부른다", async () => {
  const open = jest.fn();
  await renderLobby({ furnitureBuffs: buffs(), onOpenFurnitureBuffs: open });
  expect(screen.getByText("가구 버프 1/4")).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId("furniture-buff-pill"));
  expect(open).toHaveBeenCalledTimes(1);
});

it("상태를 모르거나(null) 열기 처리기가 없으면 알약이 없다(개발 화면·불러오기 전)", async () => {
  await renderLobby({ furnitureBuffs: null, onOpenFurnitureBuffs: jest.fn() });
  expect(screen.queryByTestId("furniture-buff-pill")).toBeNull();
  await screen.unmount();
  await renderLobby({ furnitureBuffs: buffs() });
  expect(screen.queryByTestId("furniture-buff-pill")).toBeNull();
});

it("입력이 막힌 동안(시트·창이 떠 있을 때)은 알약이 숨는다", async () => {
  await renderLobby({ furnitureBuffs: buffs(), onOpenFurnitureBuffs: jest.fn(), inputBlocked: true });
  expect(screen.queryByTestId("furniture-buff-pill")).toBeNull();
});

it("가구 상호작용 알림을 화면 밖에 알리고, 돌아온 안내 글을 로비 알림에 띄운다", async () => {
  jest.spyOn(LobbySim.prototype, "consumeFurnitureEvents").mockReturnValueOnce([bedEvent]);
  const interact = jest.fn(async (_event: FurnitureInteractionEvent) => "꿀잠 버프가 켜졌어요! 오늘 질문 답변 완료 시 +15룹");
  await renderLobby({ onFurnitureInteract: interact });
  await act(async () => { mockCanvas.onFrame(0.016, Date.now()); await Promise.resolve(); });
  expect(interact).toHaveBeenCalledWith(bedEvent);
  expect(await screen.findByText("꿀잠 버프가 켜졌어요! 오늘 질문 답변 완료 시 +15룹")).toBeOnTheScreen();
});

it("안내가 null이거나 알림 처리기가 값을 돌려주지 않으면 알림을 띄우지 않는다", async () => {
  jest.spyOn(LobbySim.prototype, "consumeFurnitureEvents").mockReturnValueOnce([bedEvent]);
  const interact = jest.fn(async () => null);
  await renderLobby({ onFurnitureInteract: interact });
  await act(async () => { mockCanvas.onFrame(0.016, Date.now()); await Promise.resolve(); });
  expect(interact).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("처리기가 동기로 끝나거나(void) 던져도 3D 장면은 멈추지 않는다", async () => {
  jest.spyOn(LobbySim.prototype, "consumeFurnitureEvents").mockReturnValueOnce([bedEvent]).mockReturnValueOnce([bedEvent]);
  const interact = jest.fn<Promise<string | null>, [FurnitureInteractionEvent]>().mockRejectedValueOnce(new Error("boom"));
  await renderLobby({ onFurnitureInteract: interact });
  await act(async () => { mockCanvas.onFrame(0.016, Date.now()); await Promise.resolve(); });
  await screen.rerender(<Lobby3dScreen devPanel={false} showFps={false} onFurnitureInteract={() => undefined} />);
  await act(async () => { mockCanvas.onFrame(0.016, Date.now()); await Promise.resolve(); });
  expect(screen.queryByRole("alert")).toBeNull();
});
