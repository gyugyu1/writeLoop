// 로그인 계정의 마을 소지품 화면: 0개부터·상점 안내, 서버 보유·배치, 놓기 저장, 실패 되돌리기, 상점 구매 반영, 게스트 체험.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import { getVillageOutdoor, purchaseVillageOutdoor, saveVillageOutdoorPlaced } from "@/lib/api";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { purchaseOutdoorProp, resetVillageOutdoorAccounts } from "@/lib/lobby3d/village-outdoor-account";
import { canPlaceOutdoorProp } from "@/lib/lobby3d/village-outdoor-edit";
import { clearVillageOutdoorProps } from "@/lib/lobby3d/village-outdoor-storage";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";
import { outdoorState } from "../__fixtures__/village-outdoor";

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
jest.mock("@/lib/api", () => ({
  ...jest.requireActual<typeof import("@/lib/api")>("@/lib/api"),
  getVillageOutdoor: jest.fn(),
  purchaseVillageOutdoor: jest.fn(),
  saveVillageOutdoorPlaced: jest.fn()
}));

const get = getVillageOutdoor as jest.Mock;
const buy = purchaseVillageOutdoor as jest.Mock;
const put = saveVillageOutdoorPlaced as jest.Mock;
const HINT = "브루노 공방이나 홈쇼핑에서 야외 소품을 구할 수 있어요";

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
  jest.clearAllMocks();
  resetVillageOutdoorAccounts();
  await AsyncStorage.clear();
  await clearVillageOutdoorProps();
  setActiveStorageOwnerScope(7);
});
afterAll(() => setActiveStorageOwnerScope(null));

async function flush() {
  await act(async () => {
    await new Promise((done) => setTimeout(done, 0));
  });
}

async function renderInVillage(signedIn = true) {
  await render(<Lobby3dScreen devPanel showFps={false} signedIn={signedIn} />);
  await flush();
  await fireEvent.press(screen.getByText("시험판 펴기"));
  await fireEvent.press(screen.getByText("마을"));
  await fireEvent.press(screen.getByText("시험판 접기"));
  await flush();
}

const openPocket = () => fireEvent.press(screen.getByRole("button", { name: "소지품" }));

async function placeChair() {
  await act(() => {
    mockCanvas.sim.placeAt({ x: OPEN.x, z: OPEN.z - 1 }, 0, Date.now());
    mockCanvas.onFrame(0.016, Date.now());
  });
  await openPocket();
  await fireEvent.press(screen.getByTestId("outdoor-prop-camp-chair"));
  await fireEvent.press(screen.getByTestId("outdoor-confirm-button"));
  await flush();
}

const playerProps = () => mockCanvas.villageData!.enrichment!.props.filter((p) => p.source === "player");

it("보유가 없는 계정은 0개로 시작하고 어디서 구하는지 알린다", async () => {
  get.mockResolvedValue(outdoorState());
  await renderInVillage();
  await openPocket();
  expect(screen.getByTestId("outdoor-count-camp-chair")).toHaveTextContent("×0");
  expect(screen.getByTestId("outdoor-count-cobble-pad")).toHaveTextContent("×0");
  expect(screen.getByTestId("outdoor-pocket-shop-hint")).toHaveTextContent(HINT);
  expect(put).not.toHaveBeenCalled();
});

it("서버의 보유·배치를 불러오고, 놓으면 전체 배치를 저장한다", async () => {
  const placed = [{ id: "a", propId: "camp-chair", x: OPEN.x + 2, z: OPEN.z + 2, rotationY: 0 }];
  get.mockResolvedValue(outdoorState({ owned: { "camp-chair": 2 }, placed }));
  put.mockImplementation(async (next: typeof placed) => outdoorState({ owned: { "camp-chair": 2 }, placed: next }));
  await renderInVillage();
  expect(playerProps()).toHaveLength(1);
  await placeChair();
  expect(put).toHaveBeenCalledTimes(1);
  expect(put.mock.calls[0][0]).toHaveLength(2);
  expect(put.mock.calls[0][0][1]).toMatchObject({ propId: "camp-chair" });
  expect(playerProps()).toHaveLength(2);
  await openPocket();
  expect(screen.getByTestId("outdoor-count-camp-chair")).toHaveTextContent("×0");
});

it("저장에 실패하면 놓기 전으로 되돌리고 알린다", async () => {
  get.mockResolvedValue(outdoorState({ owned: { "camp-chair": 1 } }));
  put.mockRejectedValue(new Error("offline"));
  await renderInVillage();
  await placeChair();
  expect(screen.getByText("저장하지 못해 이전 배치로 되돌렸어요")).toBeOnTheScreen();
  expect(playerProps()).toHaveLength(0);
  await openPocket();
  expect(screen.getByTestId("outdoor-count-camp-chair")).toHaveTextContent("×1");
});

it("상점에서 산 소품은 열어 둔 마을 소지품에 바로 보인다", async () => {
  get.mockResolvedValue(outdoorState());
  buy.mockResolvedValue(outdoorState({ owned: { "camp-chair": 3 } }));
  await renderInVillage();
  await openPocket();
  await act(async () => {
    await purchaseOutdoorProp("user:7", "camp-chair", 3);
  });
  expect(screen.getByTestId("outdoor-count-camp-chair")).toHaveTextContent("×3");
  expect(screen.queryByTestId("outdoor-pocket-shop-hint")).toBeNull();
});

it("비로그인은 기기의 체험용 소지품을 쓰고 서버를 부르지 않는다", async () => {
  await renderInVillage(false);
  await openPocket();
  expect(screen.getByTestId("outdoor-count-camp-chair")).toHaveTextContent("×3");
  expect(screen.queryByTestId("outdoor-pocket-shop-hint")).toBeNull();
  expect(get).not.toHaveBeenCalled();
});
