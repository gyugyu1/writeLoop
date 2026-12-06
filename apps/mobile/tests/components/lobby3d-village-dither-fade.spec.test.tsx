// [spec] qa 테스트(작업 108 건물 옅게 디더링, 기능 변경, 모바일): 라룹이를 가리는 마을 건물이 옅어지는 방식.
// 기대값은 명세(private 작업 폴더 108-2026-11-18-건물-옅게-디더링/01-main-spec.md)의 바뀌는 동작 1·2와 그대로여야 할 동작에서만 가져온다.
// 그대로 둘 동작의 값(옅어지는 빠르기, 유리 불투명도·불빛 세기)은 기준 커밋 753d340의 지금 동작(lobby3d-village.tsx의 FADED_OPACITY 0.35,
// FADE_SECONDS 0.25, GLASS_DAY_OPACITY 0.3, GLASS_NIGHT_OPACITY 0.8, GLASS_NIGHT_GLOW 0.85)에서 가져왔다.
// 구현 코드는 부르는 방법(VillageModel 속성 sim·daylight·pickTargets, 모델을 require해 react-three-fiber useLoader(GLTFLoader)로 읽는 것,
// 프레임마다 useFrame으로 가리기·불빛을 바꾸는 것, 장면을 <primitive object>로 넘기는 것)을 알려고만 읽었다.
//
// 어떻게 보나(106 qa 테스트 lobby3d-village-shops-glass.spec.test.tsx와 같은 방법에 꼭짓점 색 알파와 그림 형식을 더했다):
// - react-three-fiber만 가짜로 둔다. 가짜 useLoader는 저장소의 진짜 마을 모델(lobby-village.glb)을 이 테스트가 직접 풀어 만든 장면을 준다.
//   재질은 GLTFLoader처럼 이름, 바탕색, 바탕색 알파(opacity), 알파 방식 BLEND이면 transparent·depthWrite false, 색 그림 유무를 옮긴다.
//   색 그림은 픽셀을 풀지 않고 빈 THREE.Texture로 두되, glb에 적힌 그림 형식(mimeType)을 그림의 userData.mimeType에 적어 둔다.
//   꼭짓점 색(COLOR_0)은 glb의 값을 그대로(정규화해서) 옮긴다(알파가 점무늬에 들어가므로).
// - 가짜 useFrame은 마지막으로 받은 프레임 함수를 적어 두고, 테스트가 delta 0.1초로 부른다. 낮 = 천장 조명(ceiling) 0, 밤 = 1.
// - "건물 재질" = 그린 장면 뿌리의 bld-* 묶음 아래 메시 가운데 유리가 아닌 메시의 재질. "유리" = 도형이 모델의 유리 재질(이름이 glass로 시작) 메시와 같은 메시.
// - "셰이더가 바뀐다" = three.js가 재질의 셰이더를 다시 고르는 때. 재질의 version이 오르면(needsUpdate, alphaTest가 0을 넘나듦 등) 다시 고르고,
//   transparent·alphaHash 값이 셰이더를 가른다. 그래서 프레임마다 transparent·alphaHash·version이 그대로인지 본다.
// - 명세 2 "불투명도 1일 때는 점이 빠지지 않는다": three.js의 alphaHash는 바탕 알파(재질 opacity × 꼭짓점 색 알파(vertexColors이고 색이 4성분일 때)
//   × 색 그림 알파 × alphaMap)가 0보다 크고 1 이하인 문턱보다 작은 점을 버린다. 그래서 불투명도 1일 때 바탕 알파가 모든 점에서 1이면 점이 빠지지 않는다.
//   색 그림 알파는 그림 형식이 JPEG(알파 없음)이면 1로 보고, 그 밖의 형식이면 잴 수 없어 실패로 둔다. alphaMap이 있으면 잴 수 없어 실패로 둔다.
//
// 바뀔 동작(구현 전 실패): D1, D2, D3. 그대로 둘 동작(구현 전·뒤 통과): D4, D5, D6.
// 명세의 "그 때문에 고칠 기존 테스트"는 lobby3d-village-home-model.spec.test.tsx R4와 lobby3d-village-shops-glass.spec.test.tsx G3을 고쳤다(바뀔 동작).
//
// 작업 109(건물 옅게 재질 교체, 기능 변경) 명세의 "그 때문에 고칠 기존 테스트"와 바뀌는 동작 1·2(건물은 평소 디더링 없는 불투명 재질로 그리고, 가리면
// 미리 만든 반투명 재질(transparent)로 바꿔 끼워 불투명도를 1→0.35로 낮추며, 벗어나면 1까지 올린 뒤 불투명 재질로 되돌린다. 두 재질의 transparent는 바꾸지 않는다)로
// qa가 D1~D3을 고쳤다(109 qa 보고). 재질을 바꿔 끼우므로 처음 꺼낸 재질을 들고 있지 않고 그 프레임에 메시가 가진 재질을 본다.
// - D1: 건물 재질 { alphaHash true, transparent false, 불투명도 1 } → { alphaHash false, transparent false, 불투명도 1 }.
// - D2: "프레임마다 모든 건물 재질의 transparent(false)·alphaHash(true)·version이 첫 프레임 그대로이고 불투명도만 바뀐다" →
//   "프레임마다 건물 메시의 재질은 첫 프레임의 불투명 재질(transparent false·alphaHash false·version 그대로)이거나 그 메시의 반투명 재질
//   (transparent true·alphaHash false·version 처음 본 때 그대로) 둘 중 하나이고, 두 재질 모두 그 값이 프레임마다 그대로다. 메시가 가진 재질의 불투명도가
//   0.35까지 내려갔다가 끝에는 불투명 재질(불투명도 1)로 돌아온다". 다니는 자리와 프레임 수는 그대로다.
// - D3: "불투명도 1이면 디더링 점이 빠지지 않는다" → "집이 옅어지면 집 건물 메시는 첫 프레임 재질이 아닌 반투명 재질(transparent true, 불투명도 0.35,
//   alphaHash false, 같은 재질 종류·그림·꼭짓점 색)을 갖고, 다른 건물은 첫 프레임 재질 그대로이며, 돌아오면 첫 프레임 재질(transparent false, 불투명도 1)이다".
// - D4(그대로 둘 동작, 109 결정 03 "qa가 D4를 고침"): 그린 직후 꺼낸 재질 객체를 들고 그 불투명도를 보던 것을, 프레임마다 메시가 그때 가진 재질의
//   불투명도를 보게 고쳤다. 기대 빠르기 값(0.74 → 0.48 → 0.35 → 0.35, 0.61 → 0.87 → 1 → 1, 다른 건물 1), 자리, 프레임 수는 그대로다.
// D5·D6은 고치지 않았다(명세의 "고칠 기존 테스트"에 없다).
import { act, render } from "@testing-library/react-native";
import { type MutableRefObject } from "react";
import type { TestInstance } from "test-renderer";
import * as THREE from "three";
import { VillageModel } from "@/components/lobby3d/lobby3d-village";
import type { DaylightState } from "@/components/lobby3d/lobby3d-daylight";
import type { LobbySim } from "@/lib/lobby3d/engine";

import { OCCLUSION_DITHER, resetOcclusionView, updateOcclusionView } from "@/lib/lobby3d/occlusion-dither";
import { occlusionFadeOf, occlusionWholeFadeOf } from "@/lib/lobby3d/occlusion-dither-shader";
import { accessorValues, nowVillageGlb, sceneRoots, type Glb } from "../__fixtures__/village-glb-098";
import { GLASS_MATERIAL, clothingId } from "../__fixtures__/village-shops-106";
// 2026-12-05 마을 시청·중앙 광장 개편: 이 명세는 개편 전 배치(tests/__fixtures__/village-pre-town-hall)를 테스트 데이터로 본다. 새 배치는 village-generator·village-town-hall-plaza 테스트가 본다.
import { PRE_TOWN_HALL_DATA } from "../__fixtures__/village-pre-town-hall";
import { PRE_VILLAGE_BUILDINGS as VILLAGE_BUILDINGS, PRE_VILLAGE_START as VILLAGE_START } from "../__fixtures__/village-pre-town-hall";

type FramePart = (state: unknown, delta: number) => void;

const mockFrame: { current: FramePart | null } = { current: null };
// 118: 분수도 프레임 함수를 더한다(분수 믹서). 받은 프레임 함수를 모두 적어 두고 한 번에 부른다(마을 모델 프레임 함수의 동작은 그대로다)
const mockFrameEntries: { current: FramePart }[] = [];
const mockFrameAll: FramePart = (state, delta) => {
  for (const entry of [...mockFrameEntries]) entry.current(state, delta);
};
const mockGltf: { value: unknown } = { value: null };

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
jest.mock("@/assets/models/lobby-village.glb", () => "lobby-village.glb");
// 118: 새 분수 모델 파일(village-fountain.glb)도 마을·미리 읽기가 읽으므로 파일 이름 글자로 가짜로 바꾼다(파일이 아직 없어도 되는 가상 모듈이다. 단언은 그대로다)
jest.mock("../../assets/models/village-fountain.glb", () => "village-fountain.glb", { virtual: true });
// 120: 새 가로등 모델 파일(village-streetlamp.glb)도 마을·미리 읽기가 읽으므로 파일 이름 글자로 가짜로 바꾼다(파일이 아직 없어도 되는 가상 모듈이다. 단언은 그대로다)
jest.mock("../../assets/models/village-streetlamp.glb", () => "village-streetlamp.glb", { virtual: true });
jest.mock("@react-three/fiber/native", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const loader = { clear: () => {} };
  return {
    Canvas: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
    useThree: () => ({ camera: null, scene: null, size: { width: 400, height: 800 } }),
    useFrame: (callback: FramePart) => {
      const entry = React.useRef(callback);
      entry.current = callback;
      React.useEffect(() => {
        mockFrameEntries.push(entry);
        return () => {
          const at = mockFrameEntries.indexOf(entry);
          if (at >= 0) mockFrameEntries.splice(at, 1);
        };
      }, []);
      mockFrame.current = mockFrameAll;
    },
    useLoader: Object.assign((_loader: unknown, url: unknown) => {
      /* eslint-disable @typescript-eslint/no-require-imports */
      const fountain = require("../__fixtures__/village-fountain-118") as typeof import("../__fixtures__/village-fountain-118");
      const model = require("../__fixtures__/village-fountain-model-118") as typeof import("../__fixtures__/village-fountain-model-118");
      const lamp = require("../__fixtures__/village-streetlamp-120") as typeof import("../__fixtures__/village-streetlamp-120");
      const lampModel = require("../__fixtures__/village-streetlamp-model-120") as typeof import("../__fixtures__/village-streetlamp-model-120");
      /* eslint-enable @typescript-eslint/no-require-imports */
      // 118: 분수 모델 파일에는 그 파일을 GLTFLoader처럼 푼 모양을 준다(마을 모델 장면이 아니다)
      // 120: 가로등 모델 파일에는 그 파일을 GLTFLoader처럼 푼 모양을 준다(마을 모델 장면이 아니다)
      if (lamp.isLampUrl(url)) return lampModel.sharedLampGltf();
      return fountain.isFountainUrl(url) ? model.sharedFountainGltf() : mockGltf.value;
    }, loader)
  };
});

// ---------- 진짜 마을 모델을 장면으로 ----------

type GltfMaterial = {
  name?: string;
  alphaMode?: string;
  emissiveFactor?: number[];
  pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: { index: number } };
};
type GltfAccessor = { componentType: number; normalized?: boolean };

/** 정규화한 accessor 값(GLTFLoader처럼 normalized 정수는 0~1로). */
function normalizedValues(glb: Glb, index: number): number[][] {
  const accessor = glb.json.accessors[index] as unknown as GltfAccessor;
  const raw = accessorValues(glb, index);
  if (!accessor.normalized) return raw;
  const max: Record<number, number> = { 5121: 255, 5123: 65535, 5125: 4294967295, 5120: 127, 5122: 32767 };
  return raw.map((item) => item.map((v) => Math.max(v / max[accessor.componentType], -1)));
}

function sceneFromGlb(glb: Glb): THREE.Group {
  const textures = new Map<number, THREE.Texture>();
  const json = glb.json;
  const materials = ((json.materials ?? []) as GltfMaterial[]).map((m) => {
    const material = new THREE.MeshStandardMaterial();
    material.name = m.name ?? "";
    const factor = m.pbrMetallicRoughness?.baseColorFactor;
    if (factor) {
      material.color.setRGB(factor[0], factor[1], factor[2]);
      material.opacity = factor[3] ?? 1;
    }
    if (m.alphaMode === "BLEND") {
      material.transparent = true;
      material.depthWrite = false;
    }
    if (m.emissiveFactor) material.emissive.setRGB(m.emissiveFactor[0], m.emissiveFactor[1], m.emissiveFactor[2]);
    const ref = m.pbrMetallicRoughness?.baseColorTexture;
    if (ref) {
      if (!textures.has(ref.index)) {
        const texture = new THREE.Texture();
        const source = json.textures?.[ref.index]?.source;
        texture.userData.mimeType = source !== undefined ? json.images?.[source]?.mimeType ?? "" : "";
        textures.set(ref.index, texture);
      }
      material.map = textures.get(ref.index)!;
    }
    return material;
  });
  const build = (index: number): THREE.Object3D => {
    const node = json.nodes[index];
    let object: THREE.Object3D;
    if (node.mesh !== undefined) {
      const mesh = json.meshes[node.mesh];
      const parts = mesh.primitives.map((p) => {
        const geometry = new THREE.BufferGeometry();
        const points = accessorValues(glb, p.attributes.POSITION);
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(points.flat(), 3));
        if (p.attributes.COLOR_0 !== undefined) {
          const colors = normalizedValues(glb, p.attributes.COLOR_0);
          geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors.flat(), colors[0]?.length ?? 4));
        }
        if (p.indices !== undefined) geometry.setIndex(accessorValues(glb, p.indices).flat());
        return new THREE.Mesh(geometry, p.material !== undefined ? materials[p.material] : new THREE.MeshStandardMaterial());
      });
      if (parts.length === 1) object = parts[0];
      else {
        object = new THREE.Group();
        parts.forEach((part, i) => {
          part.name = `${mesh.name ?? node.name}_${i}`;
          object.add(part);
        });
      }
    } else object = new THREE.Group();
    object.name = node.name ?? "";
    if (node.matrix) new THREE.Matrix4().fromArray(node.matrix).decompose(object.position, object.quaternion, object.scale);
    if (node.translation) object.position.fromArray(node.translation);
    if (node.rotation) object.quaternion.fromArray(node.rotation);
    if (node.scale) object.scale.fromArray(node.scale);
    (node.children ?? []).forEach((c) => object.add(build(c)));
    return object;
  };
  const scene = new THREE.Group();
  scene.name = "Scene";
  sceneRoots(glb).forEach((r) => scene.add(build(r)));
  return scene;
}

// ---------- 그리기 ----------

type Drawn = { root: THREE.Object3D; sim: { x: number; z: number; reduceMotion: boolean }; light: { ceiling: number; target: { season: string } } };

async function draw(at: { x: number; z: number }, ceiling = 0): Promise<Drawn> {
  const pick: MutableRefObject<THREE.Object3D[]> = { current: [] };
  const simState = { x: at.x, z: at.z, reduceMotion: true };
  const light = { ceiling, target: { season: "summer" } };
  const view = await render(<VillageModel villageData={PRE_TOWN_HALL_DATA} sim={simState as unknown as LobbySim} daylight={light as unknown as DaylightState} pickTargets={pick} />);
  const primitives = view.container.queryAll((instance: TestInstance) => instance.type === "primitive").filter(
    // 118: 분수를 따로 그리는 구현이면 분수 모델의 그림 조각도 있다. 마을 모델의 뿌리(건물 bld-home이 든 것)만 본다
    (p) => !!(p.props as { object: THREE.Object3D }).object.getObjectByName("bld-home")
  );
  expect(primitives).toHaveLength(1);
  const root = (primitives[0].props as { object: THREE.Object3D }).object;
  return { root, sim: simState, light };
}

function moveTo(view: Drawn, at: { x: number; z: number }) {
  view.sim.x = at.x;
  view.sim.z = at.z;
}

const materialsOf = (meshes: THREE.Mesh[]) => meshes.flatMap((m) => (Array.isArray(m.material) ? m.material : [m.material]));

/** 모델의 유리 재질 메시의 도형(그린 장면은 원본을 복제해 도형을 함께 쓴다). */
function glassGeometries(): Set<THREE.BufferGeometry> {
  const out = new Set<THREE.BufferGeometry>();
  (mockGltf.value as { scene: THREE.Object3D }).scene.traverse((o) => {
    if (o instanceof THREE.Mesh && GLASS_MATERIAL.test((o.material as THREE.Material).name)) out.add(o.geometry);
  });
  return out;
}

const BUILDING_GROUPS = () => ["bld-home", "bld-furnitureShop", `bld-${clothingId()}`];

/** 그린 장면 뿌리의 bld-* 묶음마다 유리 메시와 건물 메시. 집·가구점·옷집 묶음이 모두 있어야 한다. */
function buildingGroups(root: THREE.Object3D): Map<string, { glass: THREE.Mesh[]; building: THREE.Mesh[] }> {
  const names = root.children.filter((c) => c.name.startsWith("bld-")).map((c) => c.name);
  expect(BUILDING_GROUPS().every((n) => names.includes(n))).toBe(true);
  const glassSet = glassGeometries();
  const out = new Map<string, { glass: THREE.Mesh[]; building: THREE.Mesh[] }>();
  for (const name of names) {
    const glass: THREE.Mesh[] = [];
    const building: THREE.Mesh[] = [];
    root.children.find((c) => c.name === name)!.traverse((o) => {
      if (o instanceof THREE.Mesh) (glassSet.has(o.geometry) ? glass : building).push(o);
    });
    expect({ name, building: building.length > 0 }).toEqual({ name, building: true });
    out.set(name, { glass, building });
  }
  return out;
}

const glassMaterials = (root: THREE.Object3D, name: string) => materialsOf(buildingGroups(root).get(name)!.glass);

/** bld-* 묶음 밖의 메시(소품·생울타리·울타리·풍차·나무·불빛 판·옛 길 조각). */
function otherMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  for (const child of root.children) {
    if (child.name.startsWith("bld-")) continue;
    child.traverse((o) => {
      if (o instanceof THREE.Mesh) out.push(o);
    });
  }
  return out;
}

const home = () => VILLAGE_BUILDINGS.find((b) => b.id === "home")!;
/** 집 바로 뒤(뒷면에서 0.5칸): 098 qa R4와 같은 자리. */
const behindHome = () => ({ x: home().doorX, z: home().rect[1] - 0.5 });
/** 106 qa G3과 같은 자리. */
const BEHIND_FURNITURE = { x: 11, z: 24.5 };
const BEHIND_CLOTHING = { x: 47, z: 15.5 };

const round = (v: number) => Math.round(v * 1e6) / 1e6;

beforeEach(() => {
  mockFrame.current = null;
  mockFrameEntries.length = 0;
  mockGltf.value = { scene: sceneFromGlb(nowVillageGlb()) };
});

// 2026-12-05 카메라 가림 디더(occlusion-dither)로 바꿈: 건물은 재질을 바꿔 끼우거나 반투명(transparent)으로 그리지 않고, 불투명 패스 그대로
// 스크린 도어 디더(OCCLUSION_DITHER define + 건물마다 남길 비율 유니폼)로 옅어진다. 가림은 3D 화면이 고친 카메라 시점(occlusionView)으로 판정한다.
// 그래서 108·109의 D1~D5(반투명 재질 교체·0.35·0.25초)를 아래 새 동작으로 고쳤다. D6(그 밖의 마을 그리기)은 그대로다.

/** 3D 화면처럼 이번 프레임 카메라 시점을 고친다: 라룹이 앞(+z) 위에서 낮게(약 18도) 내려다본다. */
function aim(at: { x: number; z: number }, active = true) {
  updateOcclusionView(active, { x: at.x, y: 10, z: at.z + 30 }, { x: at.x, y: 0, z: at.z + 1 }, at, 0.1);
}

/** 프레임마다 3D 화면처럼 먼저 카메라 시점을 고치고 마을 프레임을 부른다. */
async function aimedFrames(view: Drawn, count: number, each?: () => void, active = true) {
  await act(async () => {
    for (let i = 0; i < count; i += 1) {
      aim(view.sim, active);
      mockFrame.current!({}, 0.1);
      each?.();
    }
  });
}

/** 건물 메시 재질의 남길 비율(건물마다 하나). */
const keepOf = (meshes: THREE.Mesh[]) => [...new Set(materialsOf(meshes).map((m) => round(occlusionFadeOf(m))))];
const definesOf = (m: THREE.Material) => (m as THREE.Material & { defines?: Record<string, unknown> }).defines ?? {};

afterEach(() => resetOcclusionView());

describe("[spec] 카메라 가림 디더: 건물은 불투명 패스 그대로 스크린 도어 디더로 옅어진다", () => {
  it("D1 처음부터: 가리지 않는 자리에서 그리면 집·가구점·옷집의 건물 재질은 반투명이 아닌 불투명 재질(transparent·alphaHash false, 불투명도 1)이고, 디더 define을 갖되 남길 비율은 1이다. 한 건물의 재질은 유니폼 하나를 함께 쓰고 건물끼리는 다르다", async () => {
    const view = await draw(VILLAGE_START);
    await aimedFrames(view, 1);
    const uniforms = new Map<string, unknown>();
    for (const [name, { building }] of buildingGroups(view.root)) {
      const shared = new Set(materialsOf(building).map((m) => m.userData.occlusionFade));
      expect({ name, shared: shared.size }).toEqual({ name, shared: 1 });
      uniforms.set(name, [...shared][0]);
      for (const m of materialsOf(building)) {
        expect({ name, alphaHash: m.alphaHash, transparent: m.transparent, opacity: m.opacity, dither: "OCCLUSION_DITHER" in definesOf(m), keep: occlusionFadeOf(m) }).toEqual({
          name,
          alphaHash: false,
          transparent: false,
          opacity: 1,
          dither: true,
          keep: 1
        });
      }
    }
    expect(new Set(BUILDING_GROUPS().map((n) => uniforms.get(n))).size).toBe(BUILDING_GROUPS().length);
  });

  it("D2 재질은 바꿔 끼우지 않는다: 집·가구점·옷집 뒤를 차례로 오가는 동안 건물 메시는 첫 프레임 재질 그대로(transparent·alphaHash·version 그대로)이고, 가린 건물의 남길 비율만 0.16까지 내려갔다가 끝에는 1로 돌아온다", async () => {
    const view = await draw(VILLAGE_START);
    await aimedFrames(view, 1);
    const entries = [...buildingGroups(view.root)].flatMap(([name, { building }]) => building.map((mesh) => ({ name, mesh, first: mesh.material as THREE.Material, version: (mesh.material as THREE.Material).version })));
    const lowest = new Map(BUILDING_GROUPS().map((n) => [n, 1]));
    const broken: string[] = [];
    const track = () => {
      for (const e of entries) {
        const now = e.mesh.material as THREE.Material;
        if (now !== e.first || now.transparent || now.alphaHash || now.version !== e.version) broken.push(`${e.name}/${e.mesh.name}`);
        if (lowest.has(e.name)) lowest.set(e.name, Math.min(lowest.get(e.name)!, occlusionFadeOf(now)));
      }
    };
    for (const at of [behindHome(), VILLAGE_START, BEHIND_FURNITURE, BEHIND_CLOTHING, VILLAGE_START]) {
      moveTo(view, at);
      await aimedFrames(view, 10, track);
    }
    expect(broken.slice(0, 5)).toEqual([]);
    expect(Object.fromEntries([...lowest].map(([n, v]) => [n, round(v)]))).toEqual(Object.fromEntries(BUILDING_GROUPS().map((n) => [n, OCCLUSION_DITHER.blockedKeep])));
    for (const name of BUILDING_GROUPS()) expect({ name, keep: keepOf(buildingGroups(view.root).get(name)!.building) }).toEqual({ name, keep: [1] });
  });

  it("D3 집 뒤에 서면 집만 옅어지고 다른 건물은 그대로다", async () => {
    const view = await draw(VILLAGE_START);
    await aimedFrames(view, 1);
    const groups = buildingGroups(view.root);
    moveTo(view, behindHome());
    await aimedFrames(view, 10);
    expect(keepOf(groups.get("bld-home")!.building)).toEqual([OCCLUSION_DITHER.blockedKeep]);
    for (const name of BUILDING_GROUPS().filter((n) => n !== "bld-home")) expect({ name, keep: keepOf(groups.get(name)!.building) }).toEqual({ name, keep: [1] });
  });

  it("D4 빠르기: 0.1초 프레임마다 남길 비율이 한 번에 뛰지 않고 1에서 0.16 쪽으로 줄곧 내려가 0.6초 안에 0.16에 닿고, 벗어나면 같은 빠르기로 1에 돌아온다", async () => {
    const view = await draw(VILLAGE_START);
    await aimedFrames(view, 1);
    const homeMeshes = buildingGroups(view.root).get("bld-home")!.building;
    const seen: number[] = [];
    const record = () => seen.push(keepOf(homeMeshes)[0]);
    moveTo(view, behindHome());
    await aimedFrames(view, 6, record);
    const down = [...seen];
    seen.length = 0;
    moveTo(view, VILLAGE_START);
    await aimedFrames(view, 6, record);
    const up = [...seen];
    expect(down[0]).toBeGreaterThan(OCCLUSION_DITHER.blockedKeep);
    expect(down[0]).toBeLessThan(1);
    for (let i = 1; i < down.length; i += 1) expect(down[i]).toBeLessThanOrEqual(down[i - 1]);
    expect(down[down.length - 1]).toBe(OCCLUSION_DITHER.blockedKeep);
    expect(up[0]).toBeGreaterThan(OCCLUSION_DITHER.blockedKeep);
    expect(up[0]).toBeLessThan(1);
    for (let i = 1; i < up.length; i += 1) expect(up[i]).toBeGreaterThanOrEqual(up[i - 1]);
    expect(up[up.length - 1]).toBe(1);
  });

  it("D5 실내·피팅·꾸미기·NPC 대화(시점 비활성)에서는 집 뒤에 서 있어도 디더가 꺼져 남길 비율이 1(버리는 점 없음)로 돌아온다", async () => {
    const view = await draw(behindHome());
    await aimedFrames(view, 10);
    const homeMeshes = buildingGroups(view.root).get("bld-home")!.building;
    expect(keepOf(homeMeshes)).toEqual([OCCLUSION_DITHER.blockedKeep]);
    await aimedFrames(view, 10, undefined, false);
    expect(keepOf(homeMeshes)).toEqual([1]);
  });

  it("D6 가게 유리·밤 불빛 판: 유리는 반투명(transparent) 그대로이고 그 건물과 같은 디더 유니폼으로 함께 옅어진다(유리 불투명도는 낮 0.3·밤 0.8, 불빛 0.85 그대로). 건물 안의 밤 불빛 판도 그 건물 유니폼을 쓴다", async () => {
    const view = await draw(BEHIND_FURNITURE, 0);
    await aimedFrames(view, 10);
    const groups = buildingGroups(view.root);
    const furniture = glassMaterials(view.root, "bld-furnitureShop") as THREE.MeshLambertMaterial[];
    const clothing = glassMaterials(view.root, `bld-${clothingId()}`) as THREE.MeshLambertMaterial[];
    expect({ furniture: furniture.length > 0, clothing: clothing.length > 0 }).toEqual({ furniture: true, clothing: true });
    const buildingUniform = materialsOf(groups.get("bld-furnitureShop")!.building)[0].userData.occlusionFade;
    expect(furniture.every((m) => m.userData.occlusionFade === buildingUniform)).toBe(true);
    const state = (ms: THREE.MeshLambertMaterial[]) => ms.map((m) => ({ transparent: m.transparent, alphaHash: m.alphaHash, opacity: round(m.opacity), glow: round(m.emissiveIntensity), keep: round(occlusionFadeOf(m)) }));
    expect(state(furniture)).toEqual(furniture.map(() => ({ transparent: true, alphaHash: false, opacity: 0.3, glow: 0, keep: OCCLUSION_DITHER.blockedKeep })));
    expect(state(clothing)).toEqual(clothing.map(() => ({ transparent: true, alphaHash: false, opacity: 0.3, glow: 0, keep: 1 })));
    view.light.ceiling = 1;
    await aimedFrames(view, 1);
    expect(state(furniture)).toEqual(furniture.map(() => ({ transparent: true, alphaHash: false, opacity: 0.8, glow: 0.85, keep: OCCLUSION_DITHER.blockedKeep })));
    moveTo(view, VILLAGE_START);
    await aimedFrames(view, 10);
    expect(state([...furniture, ...clothing])).toEqual([...furniture, ...clothing].map(() => ({ transparent: true, alphaHash: false, opacity: 0.8, glow: 0.85, keep: 1 })));
    // 건물 안(bld-* 묶음 아래)의 밤 불빛 판은 그 건물 유니폼을 쓴다
    view.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !/^glow-/.test(o.name)) return;
      let bld: THREE.Object3D | null = o;
      while (bld && !/^bld-/.test(bld.name)) bld = bld.parent;
      if (!bld) return;
      const owner = materialsOf(groups.get(bld.name)?.building ?? [])[0]?.userData.occlusionFade;
      expect({ glow: o.name, same: (o.material as THREE.Material).userData.occlusionFade === owner }).toEqual({ glow: o.name, same: true });
    });
  });

  it("D7 그 밖의 마을 그리기: bld-* 묶음 밖의 메시(소품·생울타리·울타리·풍차·불빛 판) 재질은 디더·alphaHash를 켜지 않고, 건물이 옅어졌다 돌아오는 동안 transparent·불투명도·version이 첫 프레임 그대로다", async () => {
    const view = await draw(VILLAGE_START);
    await aimedFrames(view, 1);
    const meshes = otherMeshes(view.root);
    expect(meshes.length).toBeGreaterThan(0);
    const mats = [...new Set(materialsOf(meshes))];
    const snap = () => mats.map((m) => ({ name: m.name, uuid: m.uuid, alphaHash: m.alphaHash, transparent: m.transparent, opacity: m.opacity, version: m.version, dither: "OCCLUSION_DITHER" in definesOf(m) }));
    const first = snap();
    expect(first.filter((x) => x.alphaHash || x.dither)).toEqual([]);
    for (const at of [behindHome(), BEHIND_FURNITURE, BEHIND_CLOTHING, VILLAGE_START]) {
      moveTo(view, at);
      await aimedFrames(view, 10);
      expect(snap()).toEqual(first);
    }
  });
  it("D8 큰 건물이 라룹이보다 통째로 카메라 쪽에 있으면(라룹이가 집 뒤 멀리) 원뿔 밖까지 건물 전체(벽·지붕·유리)가 통째 디더 비율로 서서히 옅어지고, 벗어나면 1로 돌아온다(2차 QA N-1)", async () => {
    const view = await draw(VILLAGE_START);
    await aimedFrames(view, 1);
    const group = buildingGroups(view.root).get("bld-home")!;
    const wholeOf = (meshes: THREE.Mesh[]) => [...new Set(materialsOf(meshes).map((m) => round(occlusionWholeFadeOf(m))))];
    const before = wholeOf(group.building);
    expect(before).toEqual([1]);
    // 집 뒷면에서 3칸 뒤: 집 땅 전체가 라룹이보다 카메라 쪽이고 화면 가운데 띠에 걸린다
    moveTo(view, { x: home().doorX, z: home().rect[1] - 3 });
    const seen: number[] = [];
    await aimedFrames(view, 12, () => seen.push(wholeOf(group.building)[0]));
    expect(seen[0]).toBeGreaterThan(OCCLUSION_DITHER.foregroundKeep);
    expect(seen[0]).toBeLessThan(1);
    for (let i = 1; i < seen.length; i += 1) expect(seen[i]).toBeLessThanOrEqual(seen[i - 1]);
    expect(wholeOf(group.building)).toEqual([OCCLUSION_DITHER.foregroundKeep]);
    if (group.glass.length > 0) expect(wholeOf(group.glass)).toEqual([OCCLUSION_DITHER.foregroundKeep]);
    // 시점이 꺼지면(대화·실내 등) 통째 디더도 1로 돌아온다
    await aimedFrames(view, 12, undefined, false);
    expect(wholeOf(group.building)).toEqual([1]);
    moveTo(view, VILLAGE_START);
    await aimedFrames(view, 12);
    expect(wholeOf(group.building)).toEqual([1]);
  });
});
