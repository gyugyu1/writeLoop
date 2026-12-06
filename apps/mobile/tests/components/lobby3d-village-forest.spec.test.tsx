// [spec] 섬 확장(2026-12-05, 마을 경계 숲 → 모래사장·바다): 바깥 마을 그리기(VillageNature)에서 본 둘레 숲·모래사장·바다.
// 이 파일은 원래 작업 115 ②의 둘레 숲 그루 자리(F1~F4)를 봤다. 사용자 요청으로 둘레 숲을 없애고 섬(풀밭 → 모래사장 → 바다)으로 바꿔,
// 같은 가짜 환경에서 "둘레 숲(LOD2) 그루가 없다", "바깥 풀밭 나무(LOD1)는 섬 풀밭 안이다", "모래사장·바다 판이 있고 바다가 움직이며 하루의 때를 따른다"를 본다.
// 어떻게 보나: react-three-fiber만 가짜로 둔다. 가짜 불러오기는 tests/__fixtures__/village-trees-113.ts의 treeUseLoader(나무 파일은 앱 자산 폴더의 새 나무 모델,
// 그 밖은 101의 가짜)다. Jest가 읽지 못하는 자산은 파일 이름 글자로 바꾼 뒤 마을 그리기 모듈을 require한다.
import { act, render } from "@testing-library/react-native";
import type { TestInstance } from "test-renderer";
import * as THREE from "three";
import type * as VillageModule from "@/components/lobby3d/lobby3d-village";
import type { DaylightState } from "@/components/lobby3d/lobby3d-daylight";
import { daylightAt } from "@/lib/lobby3d/daylight";
import { nowVillageGlb } from "../__fixtures__/village-glb-098";
import { allObjects, loaderState, mockUnreadableAssets, resetFakeLoader, sceneFromGlb } from "../__fixtures__/village-scene-101";
import { allTreeFilesPresent, resetTreeLoader, treePartOf } from "../__fixtures__/village-trees-113";
import { CIRCLE_115_2, centerDistance115b } from "../__fixtures__/village-forest-115-2";
import { grassEdgeRadiusAt, shoreRadiusAt } from "@/lib/lobby3d/village-island";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
// 2026-12-06 동물의 숲식 시드 섬: 기본 배치의 섬 모양(둥근 사각형·반도·하구)
const SHAPE = DEFAULT_VILLAGE_DATA.shape;


type FramePart = (state: unknown, delta: number) => void;

const mockFrames: FramePart[] = [];
const mockScene: { background: unknown } = { background: null };

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});
jest.mock("three/examples/jsm/utils/BufferGeometryUtils.js", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const nodePath = (process as unknown as { getBuiltinModule: (id: string) => typeof import("path") }).getBuiltinModule("path");
  const file = nodePath.join(nodePath.dirname(require.resolve("three")), "..", "examples", "jsm", "utils", "BufferGeometryUtils.js");
  return nodeModule.createRequire(file)(file);
});
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({
  GLTFLoader: class MockGLTFLoader {}
}));
jest.mock("@react-three/fiber/native", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const fake = (loader: unknown, input: unknown) => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const trees = require("../__fixtures__/village-trees-113") as typeof import("../__fixtures__/village-trees-113");
    const scene101 = require("../__fixtures__/village-scene-101") as typeof import("../__fixtures__/village-scene-101");
    /* eslint-enable @typescript-eslint/no-require-imports */
    return trees.treeUseLoader(loader, input, scene101.fakeUseLoader);
  };
  return {
    Canvas: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
    useThree: () => ({ camera: null, scene: mockScene, size: { width: 400, height: 800 }, gl: { capabilities: { getMaxAnisotropy: () => 1 } } }),
    useFrame: (callback: FramePart) => {
      React.useEffect(() => {
        mockFrames.push(callback);
        return () => {
          const at = mockFrames.indexOf(callback);
          if (at >= 0) mockFrames.splice(at, 1);
        };
      });
    },
    useLoader: Object.assign(fake, { clear: () => {}, preload: () => {} })
  };
});

let village: typeof VillageModule;

beforeAll(() => {
  mockUnreadableAssets();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  village = require("@/components/lobby3d/lobby3d-village") as typeof VillageModule;
});

jest.setTimeout(300000);

type Spot = { x: number; z: number; lod: number };
interface Drawn {
  trees: Spot[];
  objects: THREE.Object3D[];
  frame: (delta: number) => void;
  unmount: () => Promise<void>;
}

/** 마을 풀밭·나무·모래사장·바다(VillageNature)를 여름 한낮(또는 주어진 때), 카메라 없이 그리고 나무 잎 인스턴스 자리(단계 포함)를 모은다. */
async function drawNature(when = new Date(2026, 5, 21, 12, 30)): Promise<Drawn> {
  mockFrames.length = 0;
  mockScene.background = null;
  resetFakeLoader();
  resetTreeLoader();
  loaderState.village = { scene: sceneFromGlb(nowVillageGlb()) };
  const d = daylightAt(when);
  const light = { ambience: d.ambience, ceiling: 0, target: d };
  const view = await render(<village.VillageNature daylight={light as unknown as DaylightState} />);
  const frame = (delta: number) => {
    for (const f of [...mockFrames]) f({}, delta);
  };
  await act(async () => {
    for (let i = 0; i < 2; i += 1) frame(0.1);
  });
  const roots = view.container
    .queryAll((instance: TestInstance) => instance.type === "primitive")
    .map((p) => (p.props as { object: THREE.Object3D }).object);
  expect({ treeFilesInApp: allTreeFilesPresent() }).toEqual({ treeFilesInApp: true });
  const trees: Spot[] = [];
  const m = new THREE.Matrix4();
  const objects = allObjects(roots);
  for (const o of objects) {
    if (!(o instanceof THREE.InstancedMesh)) continue;
    const info = treePartOf(o.geometry);
    if (!info || info.part !== "foliage") continue;
    o.updateWorldMatrix(true, false);
    for (let i = 0; i < o.count; i += 1) {
      o.getMatrixAt(i, m);
      const w = new THREE.Matrix4().multiplyMatrices(o.matrixWorld, m);
      trees.push({ x: w.elements[12], z: w.elements[14], lod: info.lod });
    }
  }
  return {
    trees,
    objects,
    frame,
    unmount: async () => {
      await act(async () => view.unmount());
      mockFrames.length = 0;
    }
  };
}

const fmt = (p: Spot) => `${p.x.toFixed(2)},${p.z.toFixed(2)} (가운데에서 ${centerDistance115b(p.x, p.z).toFixed(2)})`;
const angleOf = (p: { x: number; z: number }) => Math.atan2(p.z - CIRCLE_115_2.z, p.x - CIRCLE_115_2.x);

describe("[spec] 섬 확장: 둘레 숲 대신 모래사장과 바다", () => {
  it("F1 둘레 숲(LOD2 그루)이 없다. 경계 원 밖 그루는 모두 LOD1이고 모래사장(풀밭 가장자리)보다 안쪽 풀밭에 선다", async () => {
    const drawn = await drawNature();
    try {
      expect(drawn.trees.filter((t) => t.lod === 2).map(fmt)).toEqual([]);
      const outside = drawn.trees.filter((t) => centerDistance115b(t.x, t.z) > CIRCLE_115_2.radius);
      expect(outside.length).toBeGreaterThanOrEqual(20);
      expect(outside.filter((t) => centerDistance115b(t.x, t.z) >= grassEdgeRadiusAt(angleOf(t), SHAPE) - 1).map(fmt)).toEqual([]);
    } finally {
      await drawn.unmount();
    }
  });

  it("F2 모래사장(불투명 판과 풀로 바래는 반투명 띠)과 바다 판이 있고, 바다는 해안선 너머 멀리까지 덮으며 장면 안개를 받는다", async () => {
    const drawn = await drawNature();
    try {
      const byName = (name: string) => drawn.objects.find((o) => o.name === name) as THREE.Mesh | undefined;
      const sand = byName("village-beach");
      const fade = byName("village-beach-fade");
      const sea = byName("village-sea");
      expect({ sand: !!sand, fade: !!fade, sea: !!sea }).toEqual({ sand: true, fade: true, sea: true });
      expect((sand!.material as THREE.Material).transparent).toBe(false);
      expect((fade!.material as THREE.Material).transparent).toBe(true);
      const seaMaterial = sea!.material as THREE.ShaderMaterial;
      expect(seaMaterial).toBeInstanceOf(THREE.ShaderMaterial);
      expect(seaMaterial.fog).toBe(true);
      // 바다 판: 해안선 안쪽에서 시작해 120칸 넘게 바깥까지
      sea!.geometry.computeBoundingSphere();
      const pos = sea!.geometry.getAttribute("position");
      let inner = Infinity;
      let outer = 0;
      for (let i = 0; i < pos.count; i += 1) {
        const r = Math.hypot(pos.getX(i), pos.getZ(i));
        inner = Math.min(inner, r);
        outer = Math.max(outer, r);
      }
      expect(inner).toBeLessThan(Math.min(...Array.from({ length: 72 }, (_, i) => shoreRadiusAt((i / 72) * Math.PI * 2, SHAPE))));
      expect(outer).toBeGreaterThan(120);
      expect({ x: sea!.position.x, z: sea!.position.z }).toEqual({ x: CIRCLE_115_2.x, z: CIRCLE_115_2.z });
      // 모래는 풀밭 가장자리 안쪽에서 시작해 해안선 너머(물 밑)까지 덮는다
      const radii = (mesh: THREE.Mesh) => {
        const p = mesh.geometry.getAttribute("position");
        let min = Infinity;
        let max = 0;
        for (let i = 0; i < p.count; i += 1) {
          const r = Math.hypot(p.getX(i) - CIRCLE_115_2.x, p.getZ(i) - CIRCLE_115_2.z);
          min = Math.min(min, r);
          max = Math.max(max, r);
        }
        return { min, max };
      };
      expect(radii(fade!).min).toBeLessThan(grassEdgeRadiusAt(0, SHAPE) + 2);
      expect(radii(sand!).max).toBeGreaterThan(shoreRadiusAt(0, SHAPE) + 3);
    } finally {
      await drawn.unmount();
    }
  });

  it("F3 바다는 프레임마다 물결 시계가 흐르고, 밤에는 낮보다 어둡고 하늘빛(지평선 색)을 따른다", async () => {
    const day = await drawNature(new Date(2026, 5, 21, 12, 30));
    const sea = day.objects.find((o) => o.name === "village-sea") as THREE.Mesh;
    const u = (sea.material as THREE.ShaderMaterial).uniforms;
    const t0 = u.uTime.value as number;
    await act(async () => day.frame(0.2));
    expect(u.uTime.value).toBeCloseTo(t0 + 0.2, 6);
    const dayLight = u.uLight.value as number;
    const daySky = (u.uSky.value as THREE.Color).getHex();
    await day.unmount();
    const night = await drawNature(new Date(2026, 5, 21, 23, 30));
    const nightSea = night.objects.find((o) => o.name === "village-sea") as THREE.Mesh;
    const nu = (nightSea.material as THREE.ShaderMaterial).uniforms;
    expect(nu.uLight.value).toBeLessThan(dayLight * 0.7);
    expect((nu.uSky.value as THREE.Color).getHex()).not.toBe(daySky);
    await night.unmount();
  });
});
