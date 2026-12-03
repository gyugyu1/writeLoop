import * as THREE from "three";
import { AppState } from "react-native";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { AssetCache, disposeModel, modelCache, nameplateCache } from "@/lib/lobby3d/asset-cache";

jest.mock("three", () => {
  const file = require.resolve("three");
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  return nodeModule.createRequire(file)(file);
});
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({ GLTFLoader: jest.fn() }));
jest.mock("react-native", () => ({ AppState: { currentState: "active", addEventListener: jest.fn() } }));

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
