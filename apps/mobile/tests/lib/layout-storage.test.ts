import AsyncStorage from "@react-native-async-storage/async-storage";
import { forgetRememberedLayouts, rememberLayout } from "@/lib/lobby3d/layout-storage";
import { DEFAULT_LOBBY_LAYOUT } from "@/lib/lobby3d/lobby-layout";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";

const layoutKey = "writeloop.lobby3d.layout.v1.7";

beforeEach(async () => {
  await AsyncStorage.clear();
  setActiveStorageOwnerScope(7);
});

it.each([null, 8])("저장소 주인이 %s로 바뀌면 앞 계정에 도착한 배치를 쓰지 않는다", async (owner) => {
  setActiveStorageOwnerScope(owner);
  await rememberLayout(7, DEFAULT_LOBBY_LAYOUT);
  expect(await AsyncStorage.getItem(layoutKey)).toBeNull();
});

it("이미 기기에서 쓰기 시작한 배치도 로그아웃 삭제 뒤에 되살아나지 않는다", async () => {
  let releaseWrite!: () => void;
  const paused = new Promise<void>((resolve) => {
    releaseWrite = resolve;
  });
  let writeStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    writeStarted = resolve;
  });
  jest.mocked(AsyncStorage.setItem).mockImplementationOnce(async (key, value) => {
    writeStarted();
    await paused;
    await AsyncStorage.multiSet([[key, value]]);
  });
  const write = rememberLayout(7, DEFAULT_LOBBY_LAYOUT);
  await started;
  setActiveStorageOwnerScope(null);
  const clear = forgetRememberedLayouts();
  releaseWrite();
  await Promise.all([write, clear]);
  expect(await AsyncStorage.getItem(layoutKey)).toBeNull();
});

it("삭제 전에 대기하던 쓰기는 건너뛰고 같은 계정의 새 배치는 기억한다", async () => {
  jest.mocked(AsyncStorage.setItem).mockClear();
  const oldWrite = rememberLayout(7, DEFAULT_LOBBY_LAYOUT);
  const clear = forgetRememberedLayouts();
  const nextWrite = rememberLayout(7, { ...DEFAULT_LOBBY_LAYOUT, stored: [{ id: "bed-1", type: "bed" }] });
  await Promise.all([oldWrite, clear, nextWrite]);
  expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
  expect(await AsyncStorage.getItem(layoutKey)).toContain("bed-1");
});
