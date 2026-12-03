// [spec] qa 테스트(작업 134 ① 플레이어 교체, 기능 변경, 모바일): 앱 시작 때 미리 읽는 로비 모델 목록에서 사람형 플레이어는 들고, 라룹이 파일은 빠진다.
// 기대값은 명세(private 작업 폴더 134-2026-11-22-사람형-플레이어-교체/02-플레이어-교체/01-main-spec.md)의 바뀌는 동작 1에서만 가져온다:
// "미리 읽는 목록(lobby3d-preload.ts)이 player-human.glb를 쓴다. 미리 읽는 목록에서 라룹이 writeloop.glb와 라룹이 고글 wear-goggles.glb는 뺀다."
// 테스트 이름 앞의 [바뀔]은 구현 전에 실패해야 하는 테스트, [그대로]는 구현 전·뒤 모두 통과해야 하는 테스트다(02-qa-tests.md의 분류와 같다).
//
// 방 모델을 즉시 읽고 마을 자산을 방 표시 뒤에 읽는지는 가짜 타이머와 useLoader.preload로 확인한다.
// 모델 파일은 Jest가 읽지 못하므로 파일 이름 글자로 바꾼다(다른 미리 읽기 테스트와 같다). 사람형 파일은 아직 없을 수 있어 가상 모듈로 바꾼다.
/* eslint-disable @typescript-eslint/no-require-imports */
import { mockTreeAssets } from "../__fixtures__/tree-files-113";

const mockGltfPreloads: unknown[] = [];
const mockTexturePreloads: unknown[] = [];

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});
jest.mock("@react-three/fiber/native", () => {
  const useLoader = Object.assign(jest.fn(), {
    preload: (loader: { isGltf?: boolean; name?: string }, input: unknown) => {
      if (loader.isGltf) mockGltfPreloads.push(input);
      if (loader.name === "TextureLoader") mockTexturePreloads.push(input);
    }
  });
  return { useLoader };
});
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({ GLTFLoader: { isGltf: true } }));
jest.mock("expo-file-system", () => require("../__fixtures__/wear-files-090").fakeExpoFileSystem());
jest.mock("@/lib/lobby3d/texture-file-loader", () => ({ removeOldEmbeddedImageFiles: () => Promise.resolve() }));
jest.mock("@/lib/lobby3d/hermes-polyfills", () => ({}));
jest.mock("@/lib/lobby3d/model-file-loader", () => ({}));
jest.mock("@/assets/models/lobby-room.glb", () => "lobby-room.glb");
jest.mock("@/assets/models/writeloop.glb", () => "writeloop.glb");
jest.mock("@/assets/models/wear-goggles.glb", () => "wear-goggles.glb");
jest.mock("../../assets/models/player-human.glb", () => "player-human.glb", { virtual: true });
jest.mock("@/assets/models/furniture/desk.glb", () => "furniture/desk.glb");
jest.mock("@/assets/models/furniture/bookcase.glb", () => "furniture/bookcase.glb");
jest.mock("@/assets/models/furniture/board.glb", () => "furniture/board.glb");
jest.mock("@/assets/models/furniture/window.glb", () => "furniture/window.glb");
jest.mock("@/assets/models/furniture/wardrobe.glb", () => "furniture/wardrobe.glb");
jest.mock("@/assets/models/furniture/rug.glb", () => "furniture/rug.glb");
jest.mock("@/assets/models/furniture/lamp.glb", () => "furniture/lamp.glb");
jest.mock("@/assets/models/lobby-village.glb", () => "lobby-village.glb");
jest.mock("../../assets/models/village-fountain.glb", () => "village-fountain.glb", { virtual: true });
jest.mock("../../assets/models/village-streetlamp.glb", () => "village-streetlamp.glb", { virtual: true });
jest.mock("@/assets/models/village-flowers.glb", () => "village-flowers.glb");
jest.mock("@/assets/textures/village/season-scatter.png", () => "village/season-scatter.png");
jest.mock("@/assets/textures/village/dirt.jpg", () => "village/dirt.jpg");
jest.mock("@/assets/textures/village/dirt-b.jpg", () => "village/dirt-b.jpg");
jest.mock("@/assets/textures/village/ground-grass-short.jpg", () => "village/ground-grass-short.jpg");
jest.mock("@/assets/textures/village/ground-grass-lush.jpg", () => "village/ground-grass-lush.jpg");
jest.mock("@/assets/textures/village/ground-clover.jpg", () => "village/ground-clover.jpg");
jest.mock("@/assets/textures/village/ground-moss.jpg", () => "village/ground-moss.jpg");
jest.mock("@/assets/textures/village/ground-bare.jpg", () => "village/ground-bare.jpg");
mockTreeAssets((_name, rel) => rel);

function loadPreloadModule() {
  let preload!: typeof import("@/components/lobby3d/lobby3d-preload");
  jest.isolateModules(() => {
    preload = require("@/components/lobby3d/lobby3d-preload");
  });
  return preload;
}

beforeEach(() => {
  jest.useFakeTimers();
  mockGltfPreloads.length = 0;
  mockTexturePreloads.length = 0;
});

afterEach(() => {
  jest.useRealTimers();
});

describe("[spec] 134-① 앱 시작 때 미리 읽는 로비 모델 목록", () => {
  it("[바뀔] 사람형 플레이어(player-human.glb)를 즉시 미리 읽는다", () => {
    loadPreloadModule().preloadLobbyModels();
    expect(mockGltfPreloads).toContain("player-human.glb");
  });

  it("[바뀔] 라룹이(writeloop.glb)와 라룹이 고글(wear-goggles.glb)은 미리 읽지 않는다", () => {
    loadPreloadModule().preloadLobbyModels();
    jest.advanceTimersByTime(500);
    const files = mockGltfPreloads.flat();
    expect(files).not.toContain("writeloop.glb");
    expect(files).not.toContain("wear-goggles.glb");
  });

  it("방 껍데기와 기본 가구는 즉시 읽고 마을 모델과 땅 텍스처는 방 표시 뒤에 읽는다", () => {
    const { preloadLobbyModels, preloadVillageModels } = loadPreloadModule();
    preloadLobbyModels();
    const roomFiles = [
      "lobby-room.glb", "player-human.glb", "furniture/desk.glb", "furniture/bookcase.glb",
      "furniture/board.glb", "furniture/window.glb", "furniture/wardrobe.glb", "furniture/rug.glb", "furniture/lamp.glb"
    ];
    expect(mockGltfPreloads.flat().sort()).toEqual(roomFiles.sort());
    expect(mockTexturePreloads).toEqual([]);

    jest.advanceTimersByTime(15000);
    expect(mockGltfPreloads.flat().sort()).toEqual(roomFiles);
    expect(mockTexturePreloads).toEqual([]);

    preloadVillageModels();
    expect(mockGltfPreloads.flat()).toEqual(expect.arrayContaining([
      "lobby-village.glb", "village-fountain.glb", "village-streetlamp.glb", "village-flowers.glb"
    ]));
    expect(mockTexturePreloads).toHaveLength(1);
    expect(mockTexturePreloads.flat()).toHaveLength(8);
  });

  it("앱 시작 프리로드를 여러 번 호출해도 마을 프리로드를 예약하지 않는다", () => {
    const { preloadLobbyModels, preloadVillageModels } = loadPreloadModule();
    preloadLobbyModels();
    jest.advanceTimersByTime(200);
    preloadLobbyModels();
    expect(jest.getTimerCount()).toBe(0);

    jest.advanceTimersByTime(300);
    preloadLobbyModels();
    preloadVillageModels();
    expect(jest.getTimerCount()).toBe(0);
    expect(mockGltfPreloads.flat().filter((file) => file === "lobby-village.glb")).toEqual(["lobby-village.glb"]);
    expect(mockTexturePreloads).toHaveLength(1);
  });

  it.each([false, true])("명시 호출로 마을을 즉시 한 번 읽는다 (방 프리로드 선행: %s)", (scheduled) => {
    const { preloadLobbyModels, preloadVillageModels } = loadPreloadModule();
    if (scheduled) {
      preloadLobbyModels();
    }
    preloadVillageModels();
    preloadVillageModels();
    expect(mockGltfPreloads).toContain("lobby-village.glb");
    expect(mockTexturePreloads).toHaveLength(1);
    expect(jest.getTimerCount()).toBe(0);

    preloadLobbyModels();
    jest.advanceTimersByTime(500);
    expect(mockGltfPreloads.flat().filter((file) => file === "lobby-village.glb")).toEqual(["lobby-village.glb"]);
    expect(mockTexturePreloads).toHaveLength(1);
  });
});
