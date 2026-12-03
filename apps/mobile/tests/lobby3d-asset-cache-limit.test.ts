import * as THREE from "three";
import { createElement } from "react";
import { render } from "@testing-library/react-native";
import { AppState } from "react-native";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { AssetCache, disposeModel, modelCache, nameplateCache } from "@/lib/lobby3d/asset-cache";
import { BakedFurniture } from "@/components/lobby3d/lobby3d-furniture";
import { buildShop } from "@/components/lobby3d/lobby3d-shop";
import { Wearables, type WearHost } from "@/components/lobby3d/lobby3d-wearables";
import { cachedItemFile, useItemFiles } from "@/lib/item-files";
import { furnitureModelSource } from "@/lib/lobby3d/furniture-files";
import { buildPlacements } from "@/lib/lobby3d/furniture-layout";
import { NO_LOOK, NO_WEAR, wearDraw } from "@/lib/lobby3d/wear";

jest.mock("three", () => {
  const file = require.resolve("three");
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  return nodeModule.createRequire(file)(file);
});
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({ GLTFLoader: jest.fn() }));
jest.mock("react-native/Libraries/AppState/AppState", () => ({ default: { currentState: "active", addEventListener: jest.fn() } }));
jest.mock("@react-three/fiber/native", () => ({ useLoader: (_loader: unknown, modules: unknown[]) => modules }));
jest.mock("@/lib/item-catalog-store", () => ({ useItemCatalog: () => null, catalogItem: jest.fn() }));
jest.mock("@/lib/item-files", () => ({ useItemFiles: jest.fn(() => 0), cachedItemFile: jest.fn() }));
jest.mock("@/lib/lobby3d/engine", () => ({ activeLobbyLayout: () => ({}) }));
jest.mock("@/lib/lobby3d/furniture-layout", () => ({
  currentFurnitureLayout: () => [], buildPlacements: jest.fn(),
  placedItemType: (id: string) => id, placementKey: (place: { item: string }) => place.item
}));
jest.mock("@/lib/lobby3d/furniture-files", () => ({
  BUNDLED_FURNITURE_TYPES: [], bundledFurnitureModels: () => [], furnitureModelSource: jest.fn()
}));
jest.mock("@/lib/lobby3d/wear", () => ({ ...jest.requireActual("@/lib/lobby3d/wear"), wearDraw: jest.fn() }));
jest.mock("@/components/lobby3d/lobby3d-outdoor", () => ({ createOutdoor: () => ({ dispose: jest.fn(), scene: {} }) }));
jest.mock("@/components/lobby3d/lobby3d-npc", () => ({
  buildNpc: () => ({ group: new (jest.requireMock("three").Group)(), dispose: jest.fn() })
}));
jest.mock("@/components/lobby3d/lobby3d-character", () => ({
  characterOutlineMaterial: () => new (jest.requireMock("three").MeshBasicMaterial)()
}));
jest.mock("@/assets/models/shop/furniture-shop-interior.glb", () => "interior");
jest.mock("@/assets/models/shop/beodeul.glb", () => "shopkeeper");

afterEach(() => jest.restoreAllMocks());

test("상한을 넘으면 최근 다시 사용한 키를 남기고 가장 오래된 미사용 에셋만 해제한다", async () => {
  const loads = jest.fn(async (key: string) => ({ key }));
  const dispose = jest.fn();
  const cache = new AssetCache(2, loads, dispose);
  for (const key of ["a", "b", "a", "c"]) {
    const lease = cache.acquire(key);
    await lease.ready;
    lease.release();
  }
  expect(dispose.mock.calls).toEqual([[{ key: "b" }]]);
  const reloaded = cache.acquire("b");
  await reloaded.ready;
  expect(loads.mock.calls.flat()).toEqual(["a", "b", "c", "b"]);
  reloaded.release();
});

test("상한 초과와 백그라운드 정리 중에도 모든 사용자가 놓을 때까지 공유 원본을 보존한다", async () => {
  const dispose = jest.fn();
  const cache = new AssetCache(1, async (key) => key, dispose);
  const first = cache.acquire("shared");
  const second = cache.acquire("shared");
  const other = cache.acquire("other");
  await Promise.all([first.ready, second.ready, other.ready]);
  first.release();
  first.release();
  cache.setBackground(true);
  expect(dispose).not.toHaveBeenCalled();
  second.release();
  expect(dispose.mock.calls).toEqual([["shared"]]);
  other.release();
  expect(dispose.mock.calls).toEqual([["shared"], ["other"]]);
});

test("참조가 사라진 로딩도 재사용하고 백그라운드에서 끝난 미사용 결과만 즉시 해제한다", async () => {
  let finish!: (value: string) => void;
  const load = jest.fn(async (key: string) => {
    if (key === "slow") return new Promise<string>((resolve) => { finish = resolve; });
    return key;
  });
  const dispose = jest.fn();
  const cache = new AssetCache(1, load, dispose);
  const pending = cache.acquire("slow");
  pending.release();
  const competing = cache.acquire("second");
  cache.setBackground(true);
  const again = cache.acquire("slow");
  expect(again.ready).toBe(pending.ready);
  again.release();
  await competing.ready;
  expect(dispose).not.toHaveBeenCalled();
  finish("slow");
  await pending.ready;
  expect(load.mock.calls.flat()).toEqual(["slow", "second"]);
  expect(dispose.mock.calls).toEqual([["slow"]]);
  competing.release();
  expect(dispose.mock.calls).toEqual([["slow"], ["second"]]);
});

test("실패했던 키를 다시 읽고 이전 요청의 release는 새 요청에 영향을 주지 않는다", async () => {
  const load = jest.fn().mockRejectedValueOnce(new Error("failed")).mockResolvedValue("new");
  const dispose = jest.fn();
  const cache = new AssetCache(1, load, dispose);
  const failed = cache.acquire("key");
  await expect(failed.ready).rejects.toThrow("failed");
  const retry = cache.acquire("key");
  await retry.ready;
  failed.release();
  cache.setBackground(true);
  expect(dispose).not.toHaveBeenCalled();
  retry.release();
  expect(dispose.mock.calls).toEqual([["new"]]);
});

test("모든 GLTF 장면의 공유 지오메트리·재질 배열·여러 텍스처 슬롯을 한 번씩 해제한다", () => {
  const map = new THREE.Texture();
  const normalMap = new THREE.Texture();
  const material = new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: map });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), [material, material]);
  const main = new THREE.Group().add(mesh);
  const extra = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  const other = new THREE.Group().add(mesh.clone(), extra);
  const spies = [map, normalMap, mesh.geometry, material, extra.geometry, extra.material].map(
    (resource) => jest.spyOn(resource, "dispose")
  );
  disposeModel({ scene: main, scenes: [main, other] } as GLTF);
  for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
});

test("AppState가 background면 미사용 명패를 비우고, 복제본이 빌린 원본은 마지막 release까지 남긴다", async () => {
  const scene = new THREE.Group().add(new THREE.Mesh());
  const gltf = { scene, scenes: [scene] } as GLTF;
  const loadModel = jest.fn().mockResolvedValue(gltf);
  jest.mocked(GLTFLoader).mockImplementation(() => ({ loadAsync: loadModel }) as unknown as GLTFLoader);
  const texture = new THREE.Texture<HTMLImageElement>();
  const loadTexture = jest.spyOn(THREE.TextureLoader.prototype, "loadAsync").mockResolvedValue(texture);
  const plateDispose = jest.spyOn(texture, "dispose");
  const furniture = modelCache.acquire("file:///table.glb");
  const product = modelCache.acquire("file:///table.glb");
  const plate = nameplateCache.acquire("file:///label.png");
  const clone = (await furniture.ready).scene.clone();
  const geometry = (clone.children[0] as THREE.Mesh).geometry;
  const dispose = jest.spyOn(geometry, "dispose");
  await plate.ready;
  plate.release();
  furniture.release();
  const [event, change] = jest.mocked(AppState.addEventListener).mock.calls[0];
  expect(event).toBe("change");
  change("background");
  expect(plateDispose).toHaveBeenCalledTimes(1);
  expect(dispose).not.toHaveBeenCalled();
  product.release();
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(loadModel).toHaveBeenCalledTimes(1);
  change("active");
  loadTexture.mockRestore();
});

test("같은 틱에 놓은 두 원본을 다시 빌리면 둘 다 보존하고 남은 미사용 원본만 정리한다", async () => {
  const load = jest.fn(async (key: string) => key);
  const dispose = jest.fn();
  const cache = new AssetCache(1, load, dispose);
  const keys = ["a", "b", "c"];
  const leases = keys.map((key) => cache.acquire(key));
  await Promise.all(leases.map((lease) => lease.ready));
  leases.forEach((lease) => lease.release());
  const retained = keys.slice(0, 2).map((key) => cache.acquire(key));
  await Promise.all(retained.map((lease) => lease.ready));
  expect(load.mock.calls.flat()).toEqual(keys);
  expect(dispose.mock.calls.flat()).toEqual(["c"]);
  retained.forEach((lease) => lease.release());
  await Promise.resolve();
  expect(dispose.mock.calls.flat()).toEqual(["c", "a"]);
});

function modelWithMesh(name: string): GLTF {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  mesh.name = name;
  return { scene: new THREE.Group().add(mesh), animations: [] } as unknown as GLTF;
}

test("가구 묶음을 다시 지을 때 받은 모델을 즉시 쓰고 마지막 복제본 교체 뒤 lease를 놓는다", async () => {
  const model = modelWithMesh("chair");
  const geometry = (model.scene.children[0] as THREE.Mesh).geometry;
  const fallback = new THREE.Group();
  const placeholder = new THREE.Mesh();
  placeholder.userData.furnitureOf = "one";
  fallback.add(placeholder);
  const cloneBox = jest.spyOn(placeholder, "clone");
  const places = ["one", "two"].map((item) => ({ item, piece: "chair", mount: "floor" as const, x: 0, y: 0, z: 0, rotY: 0 }));
  jest.mocked(buildPlacements).mockReturnValue(places);
  const wanted = new Set(["one", "two"]);
  jest.mocked(furnitureModelSource).mockImplementation((id) => wanted.has(id) ? { key: "chair", url: "chair.glb", bundled: false } : null);
  let root: THREE.Group;
  const release = jest.fn(() => expect(root.children.some((child) => (child as THREE.Mesh).geometry === geometry)).toBe(false));
  const acquire = jest.spyOn(modelCache, "acquire").mockReturnValue({ ready: Promise.resolve(model), release });
  const room = (daylight: Parameters<typeof BakedFurniture>[0]["daylight"]) =>
    createElement(BakedFurniture, { fallback, daylight, active: false, loadOutdoorTrees: false });
  const view = await render(room({} as never));
  const currentRoot = () => view.container.queryAll((node) => node.type === "primitive")[0].props.object as THREE.Group;
  root = currentRoot();
  expect(root.children.map((child) => (child as THREE.Mesh).geometry)).toEqual([geometry, geometry]);
  cloneBox.mockClear();
  const daylight = {} as Parameters<typeof BakedFurniture>[0]["daylight"];
  await view.rerender(room(daylight));
  expect(currentRoot()).not.toBe(root);
  root = currentRoot();
  expect(cloneBox).not.toHaveBeenCalled();
  expect(acquire).toHaveBeenCalledTimes(1);
  expect(root.children.map((child) => (child as THREE.Mesh).geometry)).toEqual([geometry, geometry]);
  wanted.delete("one");
  jest.mocked(useItemFiles).mockReturnValue(1);
  await view.rerender(room(daylight));
  expect(release).not.toHaveBeenCalled();
  wanted.delete("two");
  jest.mocked(useItemFiles).mockReturnValue(2);
  await view.rerender(room(daylight));
  expect(release).toHaveBeenCalledTimes(1);
  wanted.add("one");
  jest.mocked(useItemFiles).mockReturnValue(3);
  await view.rerender(room(daylight));
  expect(acquire).toHaveBeenCalledTimes(2);
  // 언마운트 시에는 방 전체가 장면에서 떨어진다.
  release.mockImplementation(() => {});
  await view.unmount();
  expect(release).toHaveBeenCalledTimes(2);
});

test("상점에서 다음 상품을 기다리는 동안 현재 진열 상품과 명패를 보존하고 교체한 뒤 놓는다", () => {
  const model = modelWithMesh("product");
  const shop = buildShop(model, model, [], { gradient: new THREE.Texture(), toonMaterials: [] });
  const releaseModel = jest.fn();
  const releasePlate = jest.fn();
  shop.addProduct("cloudDesk", model, releaseModel);
  shop.addNameplate("cloudDesk", new THREE.Texture(), releasePlate);
  shop.setStock(["cloudDesk"]);
  const displayed = shop.slotItems[0];
  expect(displayed?.parent).toBe(shop.slotNodes[0]);
  shop.setStock(["walnutBed"]);
  shop.pruneProducts(new Set(["walnutBed"]));
  expect(shop.slotItems[0]).toBe(displayed);
  expect(shop.hasProduct("cloudDesk")).toBe(true);
  expect(shop.hasNameplateTexture("cloudDesk")).toBe(true);
  expect(releaseModel).not.toHaveBeenCalled();
  expect(releasePlate).not.toHaveBeenCalled();
  shop.addProduct("walnutBed", model);
  shop.setStock(["walnutBed"]);
  shop.pruneProducts(new Set(["walnutBed"]));
  expect(displayed?.parent).toBeNull();
  expect(releaseModel).toHaveBeenCalledTimes(1);
  expect(releasePlate).toHaveBeenCalledTimes(1);
  shop.dispose();
});

test("옷 읽기에 실패하면 파일 변경 때 같은 주소로 재시도하고, 옷을 뗀 뒤 원본을 놓는다", async () => {
  const head = new THREE.Bone();
  head.name = "head";
  const body = new THREE.SkinnedMesh();
  body.bind(new THREE.Skeleton([head]));
  const host: WearHost = { model: body, body, kit: { gradient: new THREE.Texture(), toonMaterials: [] }, uniforms: {} as WearHost["uniforms"] };
  const uri = "hat.glb";
  jest.mocked(cachedItemFile).mockReturnValue(uri);
  jest.mocked(wearDraw).mockImplementation((type) => type ? {
    type, slot: "hat", attach: "bone", bone: "head", mirror: null, color: null, hide: [], model: { url: uri, sha256: "hat", bytes: 1 }
  } : null);
  const model = modelWithMesh("hat");
  const load = jest.fn().mockRejectedValueOnce(new Error("read failed")).mockResolvedValue(model);
  const dispose = jest.fn();
  const cache = new AssetCache<GLTF>(0, load, dispose);
  const release = jest.fn((lease: ReturnType<typeof cache.acquire>) => {
    expect(head.children).toHaveLength(0);
    lease.release();
  });
  jest.spyOn(modelCache, "acquire").mockImplementation((key) => {
    const lease = cache.acquire(key);
    return { ready: lease.ready, release: () => release(lease) };
  });
  jest.spyOn(console, "warn").mockImplementation(() => {});
  const wear = (hat: string) => createElement(Wearables, { host, wear: NO_WEAR, look: { ...NO_LOOK, hat } });
  jest.mocked(useItemFiles).mockReturnValue(0);
  const view = await render(wear("red"));
  expect(head.children).toHaveLength(0);
  jest.mocked(useItemFiles).mockReturnValue(1);
  await view.rerender(wear("red"));
  expect(head.children).toHaveLength(1);
  const attached = head.children[0];
  jest.mocked(useItemFiles).mockReturnValue(2);
  await view.rerender(wear("red"));
  expect(head.children[0]).toBe(attached);
  release.mockClear();
  await view.rerender(wear("blue"));
  expect(release).toHaveBeenCalledTimes(1);
  expect(head.children).toHaveLength(1);
  expect(load.mock.calls.flat()).toEqual([uri, uri]);
  expect(dispose).not.toHaveBeenCalled();
  await view.unmount();
  expect(release).toHaveBeenCalledTimes(2);
  expect(dispose).toHaveBeenCalledTimes(1);
});
