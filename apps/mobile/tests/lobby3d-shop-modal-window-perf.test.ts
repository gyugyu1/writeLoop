import * as THREE from "three";
import { renderHook } from "@testing-library/react-native";
import { useLayoutEffect } from "react";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildClothingFloor } from "@/components/lobby3d/lobby3d-clothing-shop";
import { useLobbyWindowFrames, WindowRenderPass } from "@/components/lobby3d/window-render-pass";
import { daylightAt } from "@/lib/lobby3d/daylight";
import { CLOTHING_OFFSET } from "@/lib/lobby3d/clothing-shop";
import { clothingProductsOnFloor } from "@/lib/lobby3d/clothing-stock";

jest.mock("three", () => {
  const modules = process.getBuiltinModule("module") as typeof import("module");
  const file = require.resolve("three");
  return modules.createRequire(file)(file);
});
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({ GLTFLoader: class {} }));
jest.mock("@react-three/fiber/native", () => ({}));
jest.mock("../assets/models/clothing-shop/clothing-shop-interior-1f.glb", () => 1);
jest.mock("../assets/models/clothing-shop/clothing-shop-interior-2f.glb", () => 2);
jest.mock("../assets/models/clothing-shop/clothing-display-samples.glb", () => 3);
jest.mock("../assets/models/clothing-shop/yeoul.glb", () => 4);
jest.mock("@/components/lobby3d/lobby3d-shop", () => ({ convertMaterials: jest.fn() }));
jest.mock("@/components/lobby3d/lobby3d-npc", () => ({}));

afterEach(() => jest.restoreAllMocks());

it("오프스크린 패스는 프레임 제출을 건너뛰고 그리기 실패 뒤에도 메인 제출을 복원한다", () => {
  const present = jest.fn();
  const context = { isContextLost: () => false, endFrameEXP: present };
  const gl = {
    getContext: () => context, getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    initRenderTarget: jest.fn(), properties: { get: () => ({ __webglFramebuffer: {} }) }, setRenderTarget: jest.fn(),
    render: () => context.endFrameEXP()
  };
  const pass = new WindowRenderPass(new THREE.MeshBasicMaterial());
  const renderer = gl as unknown as THREE.WebGLRenderer;
  pass.render(renderer, gl.render);
  expect(present).not.toHaveBeenCalled();
  gl.render();
  expect(present).toHaveBeenCalledTimes(1);
  jest.spyOn(console, "warn").mockImplementation(() => {});
  pass.render(renderer, () => { throw new Error("그리기 실패"); });
  expect(context.endFrameEXP).toBe(present);
  gl.render();
  expect(present).toHaveBeenCalledTimes(2);
  pass.dispose();
});

it("상품 좌표는 층을 지을 때만 구하고 다른 층·다시 지은 층의 좌표와 섞이지 않는다", () => {
  function floorAt(floor: 1 | 2, x: number) {
    const product = clothingProductsOnFloor(floor)[0];
    const scene = new THREE.Group();
    const anchor = new THREE.Group();
    anchor.name = product.textAnchor;
    anchor.position.set(x, 3, 4);
    scene.position.y = 2;
    scene.add(anchor);
    return buildClothingFloor(floor, { scene } as GLTF);
  }
  const first = floorAt(1, 2);
  const second = floorAt(2, 8);
  const rebuilt = floorAt(1, 12);
  const id = clothingProductsOnFloor(1)[0].id;
  const search = jest.spyOn(THREE.Object3D.prototype, "getObjectByName");
  const update = jest.spyOn(first.root, "updateMatrixWorld");
  for (let i = 0; i < 60; i++) {
    expect(first.textAnchorPoint(id)?.toArray()).toEqual([CLOTHING_OFFSET.x + 2, 5, CLOTHING_OFFSET.z + 4]);
  }
  expect(second.textAnchorPoint(id)).toBeNull();
  expect(second.textAnchorPoint(clothingProductsOnFloor(2)[0].id)?.x).toBe(CLOTHING_OFFSET.x + 8);
  expect(rebuilt.textAnchorPoint(id)?.x).toBe(CLOTHING_OFFSET.x + 12);
  expect(rebuilt.textAnchorPoint(clothingProductsOnFloor(1)[1].id)).toBeNull();
  expect(search).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
});

it("창밖은 진입·시간대 변경·복귀 시 즉시 그리고 연속 요청은 50ms 간격으로 제한한다", async () => {
  let now = 0;
  jest.spyOn(performance, "now").mockImplementation(() => now);
  const context = { isContextLost: () => false };
  const gl = {
    getContext: () => context, getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    initRenderTarget: jest.fn(), properties: { get: () => ({ __webglFramebuffer: {} }) }, setRenderTarget: jest.fn()
  } as unknown as THREE.WebGLRenderer;
  const material = new THREE.MeshBasicMaterial();
  const pass = new WindowRenderPass(material);
  const draws: number[] = [];
  const draw = () => draws.push(now);
  const day = daylightAt(new Date(2026, 11, 3, 12));
  const night = daylightAt(new Date(2026, 11, 3, 23));
  const subscriptions: boolean[] = [];
  const mounted = await renderHook(({ visible, daylight }: { visible: boolean; daylight: typeof day }) => {
    const active = useLobbyWindowFrames(gl, visible, daylight);
    useLayoutEffect(() => { subscriptions.push(active); }, [active]);
    return active;
  }, { initialProps: { visible: true, daylight: day } });
  for (; now <= 120; now += 5) pass.render(gl, draw);
  expect(draws).toEqual([0, 50, 100]);
  const original = material.map;
  await mounted.rerender({ visible: true, daylight: night });
  pass.render(gl, draw);
  pass.render(gl, draw);
  expect(draws).toEqual([0, 50, 100, 125]);
  await mounted.rerender({ visible: false, daylight: night });
  expect(mounted.result.current).toBe(false);
  await mounted.rerender({ visible: true, daylight: night });
  now++;
  pass.render(gl, draw);
  expect(draws).toEqual([0, 50, 100, 125, 126]);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  plane.position.set(2, 0, -2);
  expect(pass.isVisible(camera, plane)).toBe(false);
  plane.position.x = 1.4; // 중심은 화면 밖이지만 창 가장자리는 보인다.
  expect(pass.isVisible(camera, plane)).toBe(true);
  now++;
  pass.render(gl, draw);
  pass.render(gl, draw);
  expect(draws).toEqual([0, 50, 100, 125, 126, 127]);
  expect(subscriptions).toEqual([true, false, true, false, true]);
  expect(material.map).toBe(original);
  await mounted.unmount();
  pass.dispose();
});
