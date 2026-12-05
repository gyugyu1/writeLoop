// [spec] qa 테스트(작업 109 건물 옅게 재질 교체, 기능 변경, 모바일): 라룹이를 가리는 마을 건물을 미리 만든 반투명 재질로 바꿔 끼워 옅게 하는 방식.
// 기대값은 명세(private 작업 폴더 109-2026-11-18-건물-옅게-재질교체/01-main-spec.md)의 바뀌는 동작 2·3과 그대로여야 할 동작에서만 가져온다.
// 그대로 둘 동작의 값(옅어지는 빠르기)은 기준 커밋 4bad985의 지금 동작(lobby3d-village.tsx의 FADED_OPACITY 0.35, FADE_SECONDS 0.25)에서 가져왔다.
// 구현 코드는 부르는 방법(VillageModel 속성 sim·daylight·pickTargets, 모델을 react-three-fiber useLoader(GLTFLoader)로 읽어 복제하는 것,
// 프레임마다 useFrame으로 가리기를 바꾸는 것, 장면을 <primitive object>로 넘기는 것)과 저장소가 셰이더를 미리 만드는 방법
// (lobby3d-canvas.tsx warmUpScenes의 gl.compile)을 알려고만 읽었다.
//
// 어떻게 보나(108 qa 테스트 lobby3d-village-dither-fade.spec.test.tsx와 같은 방법에 가짜 그리개(renderer)를 더했다):
// - react-three-fiber만 가짜로 둔다. 가짜 useLoader는 저장소의 진짜 마을 모델(lobby-village.glb)을 이 테스트가 직접 풀어 만든 장면을 준다(108 qa 테스트와 같은 풀기).
// - 가짜 useThree와 프레임 상태는 같은 상태 { gl, camera, scene, size }를 준다(useThree(선택 함수)도 받는다). gl은 가짜 그리개로,
//   three.js가 셰이더를 미리 만드는 compile(scene, camera, targetScene)·compileAsync(같은 인자)를 부르면 그때 넘긴 장면 아래 메시마다
//   (재질, 꼭짓점 색 성분 수(없으면 0))를 적어 둔다. three.js compile은 넘긴 장면 아래 메시의 재질을 모두 준비하고, 빛·안개는 targetScene(없으면 넘긴 장면)에서 모은다.
//   진짜 앱에서는 마을 뿌리가 react-three-fiber 장면 안에 들어 있으므로, 넘긴 장면이 그 장면(state.scene)이면 마을 모델을 복제한 뿌리도 그 아래로 보고 함께 적는다.
// - 가짜 useFrame은 마지막으로 받은 프레임 함수를 적어 두고, 테스트가 delta 0.1초로 부른다.
// - "건물 메시" = 그린 장면 뿌리의 bld-* 묶음 아래 메시 가운데 유리가 아닌 메시. "유리" = 도형이 모델의 유리 재질(이름이 glass로 시작) 메시와 같은 메시.
// - "불투명 재질" = 라룹이를 가리지 않는 자리에서 첫 프레임 뒤 건물 메시가 가진 재질. "반투명 재질" = 옅어질 때 그 메시에 바꿔 끼운 재질.
// - "보이는 불투명도" = 그 프레임에 메시가 가진 재질의 opacity.
//
// 바뀔 동작(구현 전 실패): S1, S2, P1, P2. 그대로 둘 동작(구현 전·뒤 통과): K1, K2, K3.
// 명세의 "그 때문에 고칠 기존 테스트"는 lobby3d-village-dither-fade.spec.test.tsx D1~D3, lobby3d-village-home-model.spec.test.tsx R4,
// lobby3d-village-shops-glass.spec.test.tsx G3을 고쳤다(바뀔 동작).
import { act, render } from "@testing-library/react-native";
import { type MutableRefObject } from "react";
import type { TestInstance } from "test-renderer";
import * as THREE from "three";
import { VillageModel } from "@/components/lobby3d/lobby3d-village";
import type { DaylightState } from "@/components/lobby3d/lobby3d-daylight";
import type { LobbySim } from "@/lib/lobby3d/engine";
import { VILLAGE_BUILDINGS, VILLAGE_START } from "@/lib/lobby3d/village";
import { resetOcclusionView, updateOcclusionView } from "@/lib/lobby3d/occlusion-dither";
import { accessorValues, nowVillageGlb, sceneRoots, type Glb } from "../__fixtures__/village-glb-098";
import { GLASS_MATERIAL, clothingId } from "../__fixtures__/village-shops-106";

type FramePart = (state: unknown, delta: number) => void;
type CompilePair = { material: THREE.Material; colorSize: number };
type CompileCall = { method: string; target: unknown; pairs: CompilePair[] };

const mockFrame: { current: FramePart | null } = { current: null };
// 118: 분수도 프레임 함수를 더한다(분수 믹서). 받은 프레임 함수를 모두 적어 두고 한 번에 부른다(마을 모델 프레임 함수의 동작은 그대로다)
const mockFrameEntries: { current: FramePart }[] = [];
const mockFrameAll: FramePart = (state, delta) => {
  for (const entry of [...mockFrameEntries]) entry.current(state, delta);
};
const mockGltf: { value: unknown } = { value: null };
const mockThree: { state: Record<string, unknown> } = { state: {} };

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
    useThree: (select?: (state: unknown) => unknown) => (select ? select(mockThree.state) : mockThree.state),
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


// ---------- 가짜 그리개 ----------

const compiles: CompileCall[] = [];
const clones: THREE.Object3D[] = [];
const matsOf = (o: THREE.Mesh) => (Array.isArray(o.material) ? o.material : [o.material]);
const colorSize = (mesh: THREE.Mesh) => mesh.geometry.getAttribute("color")?.itemSize ?? 0;

function fakeRenderer(scene: THREE.Scene) {
  const record = (method: string) => (target: THREE.Object3D, _camera: unknown, targetScene: THREE.Object3D | null = null) => {
    const pairs: CompilePair[] = [];
    const visit = (from: THREE.Object3D) =>
      from.traverse((o) => {
        if (o instanceof THREE.Mesh) for (const m of matsOf(o)) pairs.push({ material: m, colorSize: colorSize(o) });
      });
    visit(target);
    // 진짜 앱에서는 마을 뿌리가 react-three-fiber 장면 안에 있다(머리말)
    if (target === scene) for (const c of clones) if (c.parent === null) visit(c);
    compiles.push({ method, target: targetScene ?? target, pairs });
    return method === "compileAsync" ? Promise.resolve(target) : new Set(pairs.map((p) => p.material));
  };
  return {
    compile: jest.fn(record("compile")),
    compileAsync: jest.fn(record("compileAsync")),
    initTexture: jest.fn(),
    capabilities: { getMaxAnisotropy: () => 1 }
  };
}

// ---------- 그리기 ----------

type Drawn = { root: THREE.Object3D; pick: MutableRefObject<THREE.Object3D[]>; sim: { x: number; z: number; reduceMotion: boolean } };

async function draw(at: { x: number; z: number }): Promise<Drawn> {
  const pick: MutableRefObject<THREE.Object3D[]> = { current: [] };
  const simState = { x: at.x, z: at.z, reduceMotion: true };
  const light = { ceiling: 0, target: { season: "summer" } };
  const view = await render(<VillageModel sim={simState as unknown as LobbySim} daylight={light as unknown as DaylightState} pickTargets={pick} />);
  const primitives = view.container.queryAll((instance: TestInstance) => instance.type === "primitive").filter(
    // 118: 분수를 따로 그리는 구현이면 분수 모델의 그림 조각도 있다. 마을 모델의 뿌리(건물 bld-home이 든 것)만 본다
    (p) => !!(p.props as { object: THREE.Object3D }).object.getObjectByName("bld-home")
  );
  expect(primitives).toHaveLength(1);
  const root = (primitives[0].props as { object: THREE.Object3D }).object;
  return { root, pick, sim: simState };
}

async function frames(count: number, each?: () => void) {
  await act(async () => {
    for (let i = 0; i < count; i += 1) {
      mockFrame.current!(mockThree.state, 0.1);
      each?.();
    }
  });
}

function moveTo(view: Drawn, at: { x: number; z: number }) {
  view.sim.x = at.x;
  view.sim.z = at.z;
}

/** 모델의 유리 재질 메시의 도형(그린 장면은 원본을 복제해 도형을 함께 쓴다). */
function glassGeometries(): Set<THREE.BufferGeometry> {
  const out = new Set<THREE.BufferGeometry>();
  (mockGltf.value as { scene: THREE.Object3D }).scene.traverse((o) => {
    if (o instanceof THREE.Mesh && GLASS_MATERIAL.test((o.material as THREE.Material).name)) out.add(o.geometry);
  });
  return out;
}

const HOME = "bld-home";
const FURNITURE = "bld-furnitureShop";
const CLOTHING = () => `bld-${clothingId()}`;
const BUILDING_GROUPS = () => [HOME, FURNITURE, CLOTHING()];

/** 그린 장면 뿌리의 bld-* 묶음마다 유리 메시와 건물 메시. 집·가구점·옷집 묶음이 모두 있어야 하고, 건물 메시는 재질을 하나씩 가진다. */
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
    expect({ name, building: building.length > 0, oneMaterialEach: building.every((m) => !Array.isArray(m.material)) }).toEqual({ name, building: true, oneMaterialEach: true });
    out.set(name, { glass, building });
  }
  return out;
}

/** 물체가 든 bld-* 묶음 이름(없으면 null). */
function groupNameOf(o: THREE.Object3D): string | null {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) if (n.name.startsWith("bld-") && !n.name.endsWith("-mesh")) return n.name;
  return null;
}

const home = () => VILLAGE_BUILDINGS.find((b) => b.id === "home")!;
/** 집 바로 뒤(뒷면에서 0.5칸): 098 qa R4와 같은 자리. */
const behindHome = () => ({ x: home().doorX, z: home().rect[1] - 0.5 });
/** 106 qa G3과 같은 자리. */
const BEHIND_FURNITURE = { x: 11, z: 24.5 };
const BEHIND_CLOTHING = { x: 47, z: 15.5 };
const behind = (): [{ x: number; z: number }, string][] => [
  [behindHome(), HOME],
  [BEHIND_FURNITURE, FURNITURE],
  [BEHIND_CLOTHING, CLOTHING()]
];


beforeEach(() => {
  mockFrame.current = null;
  mockFrameEntries.length = 0;
  compiles.length = 0;
  clones.length = 0;
  const source = sceneFromGlb(nowVillageGlb());
  // 마을 모델을 복제한 뿌리를 적어 둔다(가짜 그리개가 react-three-fiber 장면 안의 마을 뿌리로 본다)
  source.clone = ((recursive?: boolean) => {
    const copy = THREE.Group.prototype.clone.call(source, recursive);
    clones.push(copy);
    return copy;
  }) as typeof source.clone;
  mockGltf.value = { scene: source };
  const scene = new THREE.Scene();
  mockThree.state = { gl: fakeRenderer(scene), camera: new THREE.PerspectiveCamera(), scene, size: { width: 400, height: 800 } };
});

// 2026-12-05 카메라 가림 디더(occlusion-dither)로 바꿈: 건물은 재질을 바꿔 끼우지 않고(반투명 재질·미리 컴파일 없음) 불투명 패스 그대로
// 스크린 도어 디더로 옅어진다. 그래서 바꿔 끼우기·미리 컴파일·빠르기·유리 비율(S1·S2·P1·P2·K2·K3)과 pet 자리 가림 재판정 테스트는 뺐고,
// 새 동작은 lobby3d-village-dither-fade.spec.test.tsx와 tests/lib/lobby3d-occlusion-dither.test.ts가 본다. K1(누르기)은 카메라 시점을 고쳐 그대로 본다.

/** 3D 화면처럼 카메라 시점을 고친다: 라룹이 앞(+z) 위에서 낮게 내려다본다. */
function aim(at: { x: number; z: number }) {
  updateOcclusionView(true, { x: at.x, y: 10, z: at.z + 30 }, { x: at.x, y: 0, z: at.z + 1 }, at, 0.1);
}

afterEach(() => resetOcclusionView());

describe("[spec] 109 그대로 둘 동작: 누르기, 옅어지는 빠르기, 가게 유리", () => {
  it("K1 누르기(재질을 바꿔도 누르기 대상은 그대로): 집·가구점·옷집이 옅어진 동안과 돌아온 뒤에도 누르기 대상(pickTargets)은 첫 프레임과 같은 물체가 같은 순서로 들어 있고, 옅어진 건물 한가운데 위에서 내리쏜 광선은 누르기 대상 가운데 그 건물에 처음 닿는다", async () => {
    const view = await draw(VILLAGE_START);
    await frames(1);
    const first = [...view.pick.current];
    expect(first.length).toBeGreaterThan(0);
    const same = () => view.pick.current.length === first.length && view.pick.current.every((o, i) => o === first[i]);
    const groups = buildingGroups(view.root);
    for (const [at, name] of behind()) {
      moveTo(view, at);
      aim(at);
      await frames(10);
      view.root.updateMatrixWorld(true);
      const box = new THREE.Box3();
      for (const m of groups.get(name)!.building) box.expandByObject(m);
      const center = box.getCenter(new THREE.Vector3());
      const ray = new THREE.Raycaster(new THREE.Vector3(center.x, box.max.y + 5, center.z), new THREE.Vector3(0, -1, 0));
      const hits = ray.intersectObjects(view.pick.current, true);
      expect({ name, samePick: same(), firstHit: hits.length > 0 ? groupNameOf(hits[0].object) : null }).toEqual({ name, samePick: true, firstHit: name });
    }
    moveTo(view, VILLAGE_START);
    await frames(10);
    expect(same()).toBe(true);
  });
});
