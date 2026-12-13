// 마을 소지품(동물의 숲 방식) 화면 통합 테스트: 마을 HUD '소지품' 열기·분류 칩·×개수, 캐릭터 앞 미리 보기(걸으면 따라옴),
// ✓ 여기에 놓기(개수 -1·즉시 저장·마을 데이터 반영), 놓을 수 없는 자리 알림, 놓인 소품 누르기(가까우면 바로·멀면 걸어가서) → 돌리기·줍기,
// 바닥 소품 위 소품 보호, 저장된 소지품·소품 복원.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { canPlaceOutdoorProp, pocketFrontSpot, starterPocket } from "@/lib/lobby3d/village-outdoor-edit";
import {
  VILLAGE_OUTDOOR_STORAGE_PREFIX,
  clearVillageOutdoorProps,
  loadVillageOutdoorState,
  saveVillageOutdoorState
} from "@/lib/lobby3d/village-outdoor-storage";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";

let mockCanvas: Lobby3dCanvasProps;
jest.mock("@/components/lobby3d/lobby3d-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    __esModule: true,
    default: (props: Lobby3dCanvasProps) => {
      mockCanvas = props;
      React.useEffect(() => {
        props.onRoomShown?.();
      }, []); // eslint-disable-line react-hooks/exhaustive-deps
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

function findOpenSpot(): { x: number; z: number } {
  for (let z = -30; z <= 45; z += 1) {
    for (let x = -30; x <= 60; x += 1) {
      if (
        [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([dx, dz]) =>
          canPlaceOutdoorProp(DEFAULT_VILLAGE_DATA, { part: "cobble-pad", x: x + dx, z: z + dz, rotationY: 0 })
        )
      ) {
        return { x, z };
      }
    }
  }
  throw new Error("빈자리 없음");
}
const OPEN = findOpenSpot();

beforeEach(async () => {
  await AsyncStorage.clear();
  await clearVillageOutdoorProps();
  setActiveStorageOwnerScope(null);
});

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function renderInVillage() {
  await render(<Lobby3dScreen devPanel showFps={false} />);
  await flush();
  // 시험판으로 마을 구역 전환
  await fireEvent.press(screen.getByText("시험판 펴기"));
  await fireEvent.press(screen.getByText("마을"));
  await fireEvent.press(screen.getByText("시험판 접기"));
  await flush();
}

/** 캐릭터를 세우고 한 프레임 돌린다(든 소품이 따라오는지 본다). */
async function standAt(x: number, z: number, heading = 0) {
  await act(() => {
    mockCanvas.sim.placeAt({ x, z }, heading, Date.now());
    mockCanvas.onFrame(0.016, Date.now());
  });
}

async function tapGround(x: number, z: number) {
  await act(() => {
    mockCanvas.onPointer("down", { point: { x, z }, mark: null, onCharacter: false }, 100, 100);
    mockCanvas.onPointer("up", null, 100, 100);
  });
}

const playerProps = () => mockCanvas.villageData!.enrichment!.props.filter((p) => p.source === "player");

it("마을 HUD에는 '꾸미기' 대신 '소지품'이 있고, 열면 분류 칩과 ×개수 카드가 보인다", async () => {
  await renderInVillage();
  expect(mockCanvas.area).toBe("village");
  expect(screen.queryByRole("button", { name: "꾸미기" })).toBeNull();

  await fireEvent.press(screen.getByRole("button", { name: "소지품" }));
  expect(screen.getByTestId("outdoor-pocket-sheet")).toBeOnTheScreen();
  expect(screen.getByText("마을 소품 0/80")).toBeOnTheScreen();
  expect(screen.getByTestId("outdoor-category-landmark")).toHaveTextContent("명소·해변");
  expect(screen.getByTestId("outdoor-count-camp-chair")).toHaveTextContent("×3");
  expect(screen.getByTestId("outdoor-count-cobble-pad")).toHaveTextContent("×6");
  // 편집 모드 상단 취소·완료는 없다
  expect(screen.queryByRole("button", { name: "완료" })).toBeNull();

  // 명소·해변: 돌샘 온천은 보이고 캠핑 의자는 숨는다
  await fireEvent.press(screen.getByTestId("outdoor-category-landmark"));
  expect(screen.getByTestId("outdoor-prop-rock-spring-pool")).toBeOnTheScreen();
  expect(screen.queryByTestId("outdoor-prop-camp-chair")).toBeNull();

  await fireEvent.press(screen.getByTestId("outdoor-pocket-close"));
  expect(screen.queryByTestId("outdoor-pocket-sheet")).toBeNull();
});

it("꺼내면 캐릭터 앞 미리 보기가 걸음을 따라오고, ✓ 여기에 놓기로 놓으면 개수가 줄고 바로 저장된다", async () => {
  await renderInVillage();
  await standAt(OPEN.x, OPEN.z - 1);
  await fireEvent.press(screen.getByRole("button", { name: "소지품" }));
  await fireEvent.press(screen.getByTestId("outdoor-prop-camp-chair"));
  expect(screen.queryByTestId("outdoor-pocket-sheet")).toBeNull();
  expect(screen.getByTestId("outdoor-hold-bar")).toBeOnTheScreen();
  const first = pocketFrontSpot({ x: OPEN.x, z: OPEN.z - 1, heading: 0 }, "camp-chair");
  expect(mockCanvas.outdoorPreview).toMatchObject({ part: "camp-chair", x: first.x, z: first.z, valid: true });

  // 캐릭터가 걸으면(다른 자리에 서면) 미리 보기도 앞자리로 따라온다
  await standAt(OPEN.x + 1, OPEN.z - 1, Math.PI / 2);
  const moved = pocketFrontSpot({ x: OPEN.x + 1, z: OPEN.z - 1, heading: Math.PI / 2 }, "camp-chair");
  expect(mockCanvas.outdoorPreview).toMatchObject({ x: moved.x, z: moved.z });
  expect(mockCanvas.outdoorPreview!.rotationY).toBeCloseTo(moved.rotationY, 6);

  // 빈 땅을 누르면 든 채로 걸어간다
  await tapGround(OPEN.x + 2, OPEN.z + 2);
  expect(mockCanvas.sim.walking).toBe(true);
  expect(screen.getByTestId("outdoor-hold-bar")).toBeOnTheScreen();

  // ↻ 방향 → 90° 돌아간다
  await standAt(OPEN.x, OPEN.z - 1);
  const before = mockCanvas.outdoorPreview!.rotationY;
  await fireEvent.press(screen.getByTestId("outdoor-rotate-button"));
  expect(mockCanvas.outdoorPreview!.rotationY).not.toBeCloseTo(before, 3);
  await fireEvent.press(screen.getByTestId("outdoor-rotate-button"));
  await fireEvent.press(screen.getByTestId("outdoor-rotate-button"));
  await fireEvent.press(screen.getByTestId("outdoor-rotate-button"));
  expect(mockCanvas.outdoorPreview!.rotationY).toBeCloseTo(before, 6);

  await fireEvent.press(screen.getByTestId("outdoor-confirm-button"));
  await flush();
  expect(mockCanvas.outdoorPreview).toBeNull();
  expect(screen.queryByTestId("outdoor-hold-bar")).toBeNull();
  expect(playerProps()).toHaveLength(1);
  expect(playerProps()[0]).toMatchObject({ part: "camp-chair", x: first.x, z: first.z });
  const stored = await loadVillageOutdoorState("guest");
  expect(stored.placed).toHaveLength(1);
  expect(stored.pocket["camp-chair"]).toBe(2);

  await fireEvent.press(screen.getByRole("button", { name: "소지품" }));
  expect(screen.getByTestId("outdoor-count-camp-chair")).toHaveTextContent("×2");
  expect(screen.getByText("마을 소품 1/80")).toBeOnTheScreen();
});

it("놓을 수 없는 자리에서 ✓를 누르면 '여기는 놓을 수 없어요'를 띄우고 놓지 않는다", async () => {
  await renderInVillage();
  const pond = DEFAULT_VILLAGE_DATA.terrain!.spec.pond!;
  await standAt(pond.x, pond.z - 1);
  await fireEvent.press(screen.getByRole("button", { name: "소지품" }));
  await fireEvent.press(screen.getByTestId("outdoor-prop-outdoor-lantern"));
  expect(mockCanvas.outdoorPreview?.valid).toBe(false);
  await fireEvent.press(screen.getByTestId("outdoor-confirm-button"));
  expect(screen.getByText("여기는 놓을 수 없어요")).toBeOnTheScreen();
  expect(playerProps()).toHaveLength(0);
  expect(screen.getByTestId("outdoor-hold-bar")).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId("outdoor-cancel-button"));
  expect(mockCanvas.outdoorPreview).toBeNull();
});

it("놓인 소품을 누르면 가까우면 바로, 멀면 걸어가 동작 막대를 띄우고 돌리기·줍기가 저장된다", async () => {
  await saveVillageOutdoorState("guest", {
    placed: [{ id: "chair-1", part: "camp-chair", x: OPEN.x, z: OPEN.z, rotationY: 0, source: "player" as const }],
    pocket: { ...starterPocket(), "camp-chair": 2 }
  });
  await renderInVillage();
  await flush();
  expect(playerProps()).toHaveLength(1);

  // 가까이에서 누르면 바로 막대
  await standAt(OPEN.x, OPEN.z - 1.5);
  await tapGround(OPEN.x + 0.1, OPEN.z + 0.1);
  expect(screen.getByTestId("outdoor-action-bar")).toBeOnTheScreen();
  expect(screen.getByText("캠핑 의자")).toBeOnTheScreen();
  expect(mockCanvas.sim.walking).toBe(false);

  await fireEvent.press(screen.getByTestId("outdoor-prop-rotate-button"));
  await flush();
  expect(playerProps()[0].rotationY).toBeCloseTo(Math.PI / 2, 6);
  expect((await loadVillageOutdoorState("guest")).placed[0].rotationY).toBeCloseTo(Math.PI / 2, 6);

  // 닫고, 멀리서 누르면 소품 앞으로 걸어간 뒤 막대가 뜬다
  await fireEvent.press(screen.getByTestId("outdoor-action-close"));
  expect(screen.queryByTestId("outdoor-action-bar")).toBeNull();
  await standAt(OPEN.x - 2, OPEN.z - 5);
  await tapGround(OPEN.x, OPEN.z);
  expect(mockCanvas.sim.walking).toBe(true);
  expect(screen.queryByTestId("outdoor-action-bar")).toBeNull();
  const dest = mockCanvas.sim.walkDestination!;
  expect(Math.hypot(dest.x - OPEN.x, dest.z - OPEN.z)).toBeLessThan(1.6);
  await act(() => {
    mockCanvas.sim.placeAt({ x: dest.x, z: dest.z }, mockCanvas.sim.heading, Date.now());
    mockCanvas.onFrame(0.016, Date.now());
  });
  expect(screen.getByTestId("outdoor-action-bar")).toBeOnTheScreen();

  // 줍기 → 소지품 +1, 마을에서 사라지고 저장
  await fireEvent.press(screen.getByTestId("outdoor-pickup-button"));
  await flush();
  expect(screen.queryByTestId("outdoor-action-bar")).toBeNull();
  expect(playerProps()).toHaveLength(0);
  const stored = await loadVillageOutdoorState("guest");
  expect(stored.placed).toEqual([]);
  expect(stored.pocket["camp-chair"]).toBe(3);
});

it("바닥 소품 위에 소품이 있으면 위 소품이 먼저 잡히고, 바닥은 위 소품부터 주워야 한다", async () => {
  await saveVillageOutdoorState("guest", {
    placed: [
      { id: "pad", part: "cobble-pad", x: OPEN.x, z: OPEN.z, rotationY: 0, source: "player" as const },
      { id: "chair", part: "camp-chair", x: OPEN.x, z: OPEN.z, rotationY: 0, source: "player" as const }
    ],
    pocket: starterPocket()
  });
  await renderInVillage();
  await flush();
  await standAt(OPEN.x, OPEN.z - 2);
  await tapGround(OPEN.x, OPEN.z);
  expect(screen.getByText("캠핑 의자")).toBeOnTheScreen();

  // 바닥 가장자리를 누르면 포장석
  await standAt(OPEN.x, OPEN.z - 2);
  await tapGround(OPEN.x + 0.8, OPEN.z - 0.8);
  expect(screen.getByText("포장석")).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId("outdoor-pickup-button"));
  expect(screen.getByText("위에 놓인 소품부터 주워 주세요")).toBeOnTheScreen();
  expect(playerProps()).toHaveLength(2);
});
