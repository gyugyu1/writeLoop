// 마을 야외 꾸미기 화면 통합 테스트: 마을 HUD '꾸미기' → '마을 꾸미기', 카테고리 필터, 꺼내기·이동·회전·놓기·치우기,
// 미선택 시 라룹이 걷기 공존, 완료 시 AsyncStorage 저장 및 마을 데이터 즉시 반영, 취소 시 복원.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { canPlaceOutdoorProp } from "@/lib/lobby3d/village-outdoor-edit";
import { VILLAGE_OUTDOOR_STORAGE_PREFIX, clearVillageOutdoorProps, loadVillageOutdoorProps } from "@/lib/lobby3d/village-outdoor-storage";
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
          canPlaceOutdoorProp(DEFAULT_VILLAGE_DATA, { part: "camp-chair", x: x + dx, z: z + dz, rotationY: 0 })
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

async function renderInVillage() {
  await render(<Lobby3dScreen devPanel showFps={false} />);
  await act(async () => {
    await Promise.resolve();
  });
  // 시험판으로 마을 구역 전환
  await fireEvent.press(screen.getByText("시험판 펴기"));
  await fireEvent.press(screen.getByText("마을"));
  await fireEvent.press(screen.getByText("시험판 접기"));
  await act(async () => {
    await Promise.resolve();
  });
}

it("마을에서도 오른쪽 HUD '꾸미기' 버튼이 보이고, 메뉴에서 '마을 꾸미기'로 진입한다", async () => {
  await renderInVillage();
  expect(mockCanvas.area).toBe("village");

  await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
  expect(screen.getByText("마을 꾸미기")).toBeOnTheScreen();
  expect(screen.getByText("소품을 옮기고 놓아요")).toBeOnTheScreen();
  expect(screen.queryByText("방 꾸미기")).toBeNull();
  expect(screen.queryByText("홈쇼핑")).toBeNull();

  await fireEvent.press(screen.getByText("마을 꾸미기"));
  expect(mockCanvas.outdoorEditing).toBe(true);
  expect(screen.getByRole("button", { name: "취소" })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "완료" })).toBeOnTheScreen();
  expect(screen.getByText("마을 소품 0/80")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "꾸미기" })).toBeNull();
});

it("카테고리 필터·꺼내기·0.5칸 이동·90도 회전·놓기·이동 공존·완료를 거쳐 로컬에 저장된다", async () => {
  await renderInVillage();
  await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
  await fireEvent.press(screen.getByText("마을 꾸미기"));

  // 카테고리 필터: '좌석' 선택 시 캠핑 의자는 보이고 디딤돌은 숨는다
  await fireEvent.press(screen.getByTestId("outdoor-category-seat"));
  expect(screen.getByTestId("outdoor-prop-camp-chair")).toBeOnTheScreen();
  expect(screen.queryByTestId("outdoor-prop-stepping-stones")).toBeNull();

  // 캠핑 의자 꺼내기 → 3D 프리뷰 활성화 및 액션 버튼 표시
  await fireEvent.press(screen.getByTestId("outdoor-prop-camp-chair"));
  expect(mockCanvas.outdoorPreview).not.toBeNull();
  expect(mockCanvas.outdoorPreview?.part).toBe("camp-chair");
  expect(screen.getByTestId("outdoor-confirm-button")).toBeOnTheScreen();
  expect(screen.getByTestId("outdoor-rotate-button")).toBeOnTheScreen();
  expect(screen.getByTestId("outdoor-remove-button")).toBeOnTheScreen();

  // 선택 상태에서 땅 탭/드래그 → 0.5칸 스냅 이동
  await act(() => {
    mockCanvas.onPointer("down", { point: { x: OPEN.x + 0.12, z: OPEN.z + 0.38 }, mark: null, onCharacter: false }, 100, 100);
    mockCanvas.onPointer("up", null, 100, 100);
  });
  expect(mockCanvas.outdoorPreview?.x).toBe(OPEN.x);
  expect(mockCanvas.outdoorPreview?.z).toBe(OPEN.z + 0.5);
  expect(mockCanvas.outdoorPreview?.valid).toBe(true);

  // ↻ 돌리기 → 90도 회전
  await fireEvent.press(screen.getByTestId("outdoor-rotate-button"));
  expect(mockCanvas.outdoorPreview?.rotationY).toBeCloseTo(Math.PI / 2, 6);

  // ✓ 놓기 → 정적 병합(villageData.enrichment.props)에 즉시 반영되고 프리뷰는 해제
  await fireEvent.press(screen.getByTestId("outdoor-confirm-button"));
  expect(mockCanvas.outdoorPreview).toBeNull();
  const placedAfterConfirm = mockCanvas.villageData!.enrichment!.props.filter((p) => p.source === "player");
  expect(placedAfterConfirm).toHaveLength(1);
  expect(placedAfterConfirm[0].part).toBe("camp-chair");

  // 미선택 상태에서 빈 땅 탭 → 라룹이가 걸어가며 카메라 추적
  await act(() => {
    const far = { x: OPEN.x + 2, z: OPEN.z + 2 };
    mockCanvas.onPointer("down", { point: far, mark: null, onCharacter: false }, 50, 50);
    mockCanvas.onPointer("up", null, 50, 50);
  });
  expect(mockCanvas.sim.walking).toBe(true);

  // 미선택 상태에서 이미 놓인 소품 탭 → 다시 선택되어 프리뷰로 올라온다
  await act(() => {
    mockCanvas.onPointer("down", { point: { x: OPEN.x, z: OPEN.z + 0.5 }, mark: null, onCharacter: false }, 100, 100);
    mockCanvas.onPointer("up", null, 100, 100);
  });
  expect(mockCanvas.outdoorPreview?.part).toBe("camp-chair");

  // 완료 → 로컬 저장소에 저장되고 편집 모드 종료, villageData에 유지
  await fireEvent.press(screen.getByRole("button", { name: "완료" }));
  expect(mockCanvas.outdoorEditing).toBe(false);
  expect(mockCanvas.villageData!.enrichment!.props.filter((p) => p.source === "player")).toHaveLength(1);
  const stored = await loadVillageOutdoorProps("guest");
  expect(stored).toHaveLength(1);
  expect(stored[0].part).toBe("camp-chair");
  expect(await AsyncStorage.getItem(`${VILLAGE_OUTDOOR_STORAGE_PREFIX}guest`)).not.toBeNull();
});

it("취소를 누르면 편집 중 추가한 소품이 저장되지 않고 원복된다", async () => {
  await renderInVillage();
  await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
  await fireEvent.press(screen.getByText("마을 꾸미기"));
  await fireEvent.press(screen.getByTestId("outdoor-prop-outdoor-lantern"));
  await act(() => {
    mockCanvas.onPointer("down", { point: { x: OPEN.x, z: OPEN.z }, mark: null, onCharacter: false }, 100, 100);
    mockCanvas.onPointer("up", null, 100, 100);
  });
  await fireEvent.press(screen.getByTestId("outdoor-confirm-button"));
  expect(mockCanvas.villageData!.enrichment!.props.filter((p) => p.source === "player")).toHaveLength(1);

  await fireEvent.press(screen.getByRole("button", { name: "취소" }));
  expect(mockCanvas.outdoorEditing).toBe(false);
  expect(mockCanvas.villageData!.enrichment!.props.filter((p) => p.source === "player")).toHaveLength(0);
  expect(await loadVillageOutdoorProps("guest")).toEqual([]);
});
