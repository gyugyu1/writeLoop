/** @jest-environment node */
// 2026-12-05 마을 시청·중앙 광장 개편: 북쪽 마을 시청(town-hall.glb)과 그 앞(남쪽) 중앙 광장, 광장 소품 재배치, 1단계 시청 장소,
// 광장 돌 포장(발소리·그리기 높이·곡률 나눔), 구운 벤치 옮기기를 본다. 시드 마을 생성기 불변 조건은 village-generator.test.ts가 본다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { footstepSurfaceAt } from "@/lib/lobby3d/footstep-surface";
import { VILLAGE_MARK_IDS, applyArea, doorBuildingOfNode, findPath, isFree, markInfo } from "@/lib/lobby3d/engine";
import { DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT as layout, VILLAGE_PATH_Y, VILLAGE_PLACES, VILLAGE_SOLID_TILES, insidePlaza, occludingBuildings } from "@/lib/lobby3d/village";
import { islandZoneAt } from "@/lib/lobby3d/village-island";
import { PAVER_GAP, PLAZA_CURB, plazaLoop, plazaPavers } from "@/lib/lobby3d/village-plaza";
import { villageDecorSpots, villagePathIndex, villageSeasonScatter } from "@/lib/lobby3d/village-decor";
import { villageNightLightSpots } from "@/components/lobby3d/village-night-lights";
import { buildPlazaGeometry, PLAZA_BASE_Y, PLAZA_TOP_Y } from "@/components/lobby3d/village-plaza-mesh";
import { BAKED_VILLAGE_BENCHES, relocateBakedBenches } from "@/components/lobby3d/village-baked";
import { measureSeparateModel, placeSeparateBuilding, separateVillageBuildings } from "@/components/lobby3d/village-buildings";
import { villageBuildingMark } from "@/components/lobby3d/canvas/picking";
import { MOBILE, parseGlb, worldMatrices, type Glb } from "../__fixtures__/village-glb-098";

jest.unmock("@/components/lobby3d/village-buildings");
// three는 따로 놓는 건물 테스트와 같은 방법으로 진짜 모듈을 Node의 require로 읽는다
jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});
// Jest에서 그대로 돌지 않는 three 예제 모듈(GLTFLoader)과 react-three-fiber는 가짜로 둔다(배치 계산에는 쓰지 않는다)
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({ GLTFLoader: class {} }));
jest.mock("@react-three/fiber/native", () => ({ useLoader: jest.fn() }));

const hall = layout.townHall;
const plaza = layout.plaza.rect;
const TOWN_HALL_GLB = join(MOBILE, "assets", "models", "village-buildings", "town-hall.glb");

/** 시청 GLB를 three 장면으로(노드 세계 변환을 꼭짓점에 굽는다. 메시 이름은 노드 이름). */
function townHallScene(glb: Glb): THREE.Group {
  const scene = new THREE.Group();
  const matrices = worldMatrices(glb);
  glb.json.nodes.forEach((node, i) => {
    if (node.mesh === undefined) return;
    const m = new THREE.Matrix4().fromArray(matrices.get(i)!);
    for (const prim of glb.json.meshes[node.mesh].primitives) {
      const a = glb.json.accessors[prim.attributes.POSITION];
      const view = glb.json.bufferViews[a.bufferView ?? 0];
      const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
      const stride = view.byteStride ?? 12;
      const pos = new Float32Array(a.count * 3);
      for (let k = 0; k < a.count; k += 1) for (let c = 0; c < 3; c += 1) pos[k * 3 + c] = glb.bin.readFloatLE(start + k * stride + c * 4);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geometry.applyMatrix4(m);
      const mesh = new THREE.Mesh(geometry);
      mesh.name = node.name ?? "";
      scene.add(mesh);
    }
  });
  return scene;
}

describe("마을 시청 자리와 모델", () => {
  test("시청은 섬 가운데 광장 바로 북쪽(-z)에서 광장(+z)을 보고, 정면 계단 끝이 광장 뒤 가장자리에 닿는다", () => {
    expect(hall.rect[3]).toBe(plaza[1]);
    // 시청 가운데·문은 광장 가로 가운데이고, 광장 가운데는 섬 가운데다
    expect((hall.rect[0] + hall.rect[2]) / 2).toBeCloseTo(hall.door, 10);
    expect((plaza[0] + plaza[2]) / 2).toBe(hall.door);
    expect({ x: (plaza[0] + plaza[2]) / 2, z: (plaza[1] + plaza[3]) / 2 }).toEqual({ x: layout.boundary.x, z: layout.boundary.z });
    // 광장이 시청보다 넓어 앞마당처럼 시청 정면을 품는다
    expect(plaza[2] - plaza[0]).toBeGreaterThan(hall.rect[2] - hall.rect[0] + 4);
    expect(plaza[3] - plaza[1]).toBeGreaterThanOrEqual(10);
    // 시청·광장은 넓어진 섬 풀밭 안이다
    for (const [x, z] of [[hall.rect[0], hall.rect[1]], [hall.rect[2], hall.rect[1]], [plaza[0], plaza[3]], [plaza[2], plaza[3]]]) expect(islandZoneAt(x, z, layout.boundary)).toBe("grass");
  });

  test("시청 GLB는 바닥 둘레 가로가 땅 가로(10.55칸)와 같아 원래 크기로 놓이고, 계단 앞끝이 땅 앞(z1)에, 문 가운데가 문 x에 온다", () => {
    const glb = parseGlb(readFileSync(TOWN_HALL_GLB));
    const building = DEFAULT_VILLAGE_DATA.buildings.find((b) => b.id === "townHall")!;
    const scene = townHallScene(glb);
    const metrics = measureSeparateModel(scene);
    expect(metrics.wx1 - metrics.wx0).toBeCloseTo(hall.rect[2] - hall.rect[0], 3);
    expect(metrics.wfront).toBeCloseTo(3.24, 3);
    const group = placeSeparateBuilding(scene, building, metrics);
    expect(group.name).toBe("bld-townHall");
    expect(group.scale.x).toBeCloseTo(1, 3);
    group.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(group);
    expect(box.max.z).toBeCloseTo(hall.rect[3], 3);
    expect(box.min.y).toBeCloseTo(0, 3);
    expect((box.min.x + box.max.x) / 2).toBeCloseTo(hall.door, 3);
    // 앱이 따로 놓는 건물 목록에 들고(밤 불빛·유리·디더·누르기를 다른 따로 놓는 건물과 같게 받는다)
    expect(separateVillageBuildings().map((b) => b.id)).toContain("townHall");
  });

  test("양개문은 2단계(실내 입장)를 위해 원본 노드 그대로 두고, 드나들기 연출(문 노드 door-<id>)은 시청 문을 돌리지 않는다", () => {
    const glb = parseGlb(readFileSync(TOWN_HALL_GLB));
    const names = glb.json.nodes.map((n) => n.name);
    for (const name of ["door-townHall-left", "door-townHall-right", "glow-door-townHall-left-pane", "glow-door-townHall-right-pane",
      "glow-townHall-windows", "glow-townHall-clock", "glow-townHall-lanterns", "townHall-glass", "townHall-shell"]) expect(names).toContain(name);
    expect(doorBuildingOfNode("door-townHall-left")).toBeNull();
    expect(doorBuildingOfNode("door-townHall-right")).toBeNull();
    // 유리 재질 이름은 glass(마을 그리기가 유리로 다룬다), 밤 불빛 메시는 glow-로 시작한다
    expect(glb.json.materials?.map((m) => m.name)).toContain("glass");
  });

  test("시청 땅은 걸을 수 없고, 현관 앞 장소는 광장 위에서 걸어갈 수 있으며 스폰과 일곱 문 앞에서 모두 이어진다", () => {
    const place = VILLAGE_PLACES.townHall;
    expect(place).toEqual({
      id: "townHall",
      label: "마을 시청",
      faceTo: { x: hall.door, z: hall.rect[3] },
      approach: [{ x: hall.door, z: hall.rect[3] + 0.9 }],
      labelPoint: expect.objectContaining({ x: hall.door })
    });
    applyArea("village");
    try {
      expect(isFree(hall.door, (hall.rect[1] + hall.rect[3]) / 2)).toBe(false);
      expect(isFree(place.approach[0].x, place.approach[0].z)).toBe(true);
      expect(insidePlaza(layout, place.approach[0].x, place.approach[0].z)).toBe(true);
      for (const other of Object.values(VILLAGE_PLACES)) expect({ id: other.id, path: findPath(place.approach[0], other.approach) !== null }).toEqual({ id: other.id, path: true });
    } finally {
      applyArea("room");
    }
    // 시청 뒤에 서면 시청이 라룹이를 가린다(카메라 가림 디더 대상)
    expect(occludingBuildings({ x: hall.door, z: hall.rect[1] - 1 })).toContain("townHall");
  });

  test("밤에는 시청 문 앞·둘레에도 빛 번짐이 깔린다", () => {
    const spots = villageNightLightSpots(layout.lanterns, 2, DEFAULT_VILLAGE_DATA.buildings);
    expect(spots).toContainEqual(expect.objectContaining({ kind: "doorPool", x: hall.door }));
    // 시청 땅 앞뒤 안의 번짐 하나(기본 마을에서 다른 건물의 가운데 x가 시청 문 x와 같을 수 있어 깊이로도 가린다)
    expect(spots.filter((s) => s.kind === "buildingSpill" && Math.abs(s.x - hall.door) < 1e-9 && s.z >= hall.rect[1] && s.z <= hall.rect[3] + 2)).toHaveLength(1);
  });
});

describe("1단계 시청 상호작용", () => {
  test("시청은 마을 장소이고, 말풍선은 준비 중 안내를 여는 '안내 보기' 하나다", () => {
    expect(VILLAGE_MARK_IDS).toContain("townHall");
    const mark = markInfo("townHall");
    expect(mark.label).toBe("마을 시청");
    expect(mark.prompt).toContain("시청");
    expect(mark.buttonLabel).toBe("안내 보기");
  });

  test("시청 모델(bld-townHall 묶음)의 메시를 누르면 시청 장소(현관 앞)로 간다", () => {
    const group = new THREE.Group();
    group.name = "bld-townHall";
    const shell = new THREE.Mesh();
    shell.name = "townHall-shell";
    group.add(shell);
    expect(villageBuildingMark(shell)).toBe("townHall");
  });
});

describe("중앙 광장 소품", () => {
  const front = { x0: hall.door - 2.5, x1: hall.door + 2.5, z0: plaza[1], z1: plaza[1] + 4 };

  test("분수·가로등 넷·벤치 둘은 광장 안이고, 시청 현관 앞 앞마당(문 가운데 ±2.5칸, 계단에서 4칸)은 비어 있다", () => {
    const { fountain, lanterns, benches } = layout;
    expect(insidePlaza(layout, fountain.x, fountain.z)).toBe(true);
    expect(lanterns).toHaveLength(4);
    expect(benches).toHaveLength(2);
    for (const [x, z] of lanterns) expect(insidePlaza(layout, x, z)).toBe(true);
    for (const b of benches) expect(insidePlaza(layout, b.x, b.z)).toBe(true);
    for (let x = Math.floor(front.x0); x < front.x1; x += 1) for (let z = front.z0; z < front.z1; z += 1) expect({ tile: `${x},${z}`, solid: VILLAGE_SOLID_TILES.has(`${x},${z}`) }).toEqual({ tile: `${x},${z}`, solid: false });
    // 분수는 앞마당 남쪽, 문 축 위에 있어 시청 정면 출입 동선을 막지 않는다
    expect(fountain.z - fountain.radius).toBeGreaterThan(front.z1);
    expect(fountain.x).toBe(hall.door);
  });

  test("가로등·벤치는 좌우 대칭으로 서고 시청 정면 폭 밖에 있어 정면을 가리지 않으며, 벤치는 분수를 본다", () => {
    const { lanterns, benches, fountain } = layout;
    const mirror = (x: number) => 2 * hall.door - x;
    for (const [x, z] of lanterns) {
      expect(lanterns.some(([ox, oz]) => ox === mirror(x) && oz === z)).toBe(true);
      expect(x < hall.rect[0] || x > hall.rect[2]).toBe(true);
    }
    for (const b of benches) {
      expect(benches.some((o) => o.x === mirror(b.x) && o.z === b.z && o.rot === -b.rot)).toBe(true);
      expect(b.x < hall.rect[0] || b.x > hall.rect[2]).toBe(true);
      // rot 90은 +x, -90은 -x를 본다: 분수 쪽을 본다
      expect(Math.sign(fountain.x - b.x)).toBe(b.rot === 90 ? 1 : -1);
      expect(b.z).toBe(fountain.z);
    }
  });

  test("흙길은 광장 가장자리에서 뻗어 나간다: 길 사각형마다 광장 또는 다른 길에 닿고, 광장에 닿는 길이 있다", () => {
    const touches = (a: readonly number[], b: readonly number[]) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
    expect(layout.paths.some((r) => touches(r, plaza))).toBe(true);
    for (const r of layout.paths) expect(touches(r, plaza) || layout.paths.some((o) => o !== r && touches(r, o))).toBe(true);
  });
});

describe("광장 돌 포장", () => {
  test("발소리: 광장 위는 돌(눈이 와도), 흙길은 흙, 풀밭은 풀이다", () => {
    const at = (x: number, z: number, hasSnowCover = false) => footstepSurfaceAt({ area: "village", x, z, hasSnowCover, layout: null, villageData: DEFAULT_VILLAGE_DATA });
    expect(at(hall.door, plaza[1] + 2)).toBe("stone");
    expect(at(plaza[0] + 4, plaza[3] - 1, true)).toBe("stone");
    // 광장 둥근 모서리 바깥은 광장이 아니다
    expect(insidePlaza(layout, plaza[0] + 0.1, plaza[1] + 0.1)).toBe(false);
    const path = layout.paths.find((r) => !insidePlaza(layout, (r[0] + r[2]) / 2, (r[1] + r[3]) / 2))!;
    expect(villagePathIndex(DEFAULT_VILLAGE_DATA).inside((path[0] + path[2]) / 2, (path[1] + path[3]) / 2)).toBe(true);
    expect(at((path[0] + path[2]) / 2, (path[1] + path[3]) / 2)).toBe("dirt");
  });

  test("벽돌은 모두 테두리 안쪽 광장에 들고 분수 수조 아래에는 없으며, 분수 고리(크림)·시청 앞 길(테라코타)·바탕(사암)이 모두 있다. 늘 같다", () => {
    const pavers = plazaPavers(layout);
    expect(pavers.length).toBeGreaterThan(300);
    expect(plazaPavers(layout)).toEqual(pavers);
    for (const { rect: [x0, z0, x1, z1] } of pavers) {
      for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) expect(insidePlaza({ plaza: { rect: [plaza[0] + PLAZA_CURB, plaza[1] + PLAZA_CURB, plaza[2] - PLAZA_CURB, plaza[3] - PLAZA_CURB], corner: layout.plaza.corner - PLAZA_CURB } }, x, z)).toBe(true);
      expect(Math.hypot((x0 + x1) / 2 - layout.fountain.x, (z0 + z1) / 2 - layout.fountain.z)).toBeGreaterThanOrEqual(layout.fountain.radius - 0.1);
      expect(x1 - x0).toBeCloseTo(1 - PAVER_GAP, 10);
    }
    expect(new Set(pavers.map((p) => p.tone))).toEqual(new Set(["warm", "ring", "axis"]));
    // 시청 앞 길은 문 축 위, 분수보다 북쪽이다
    for (const p of pavers.filter((q) => q.tone === "axis")) expect((p.rect[1] + p.rect[3]) / 2).toBeLessThan(layout.fountain.z);
  });

  test("포장 판은 흙길 위·발밑 그림자(0.01)와 밤 바닥 빛(0.03) 아래 높이에 있고, 둥근 지평선에 맞게 가로 변이 1.5칸 이하로 나뉘며 위를 본다", () => {
    expect(PLAZA_BASE_Y).toBeGreaterThan(VILLAGE_PATH_Y);
    expect(PLAZA_TOP_Y).toBeGreaterThan(PLAZA_BASE_Y);
    expect(PLAZA_TOP_Y).toBeLessThan(0.01);
    const geometry = buildPlazaGeometry(layout);
    const pos = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    const index = geometry.getIndex()!;
    let longest = 0;
    for (let i = 0; i < index.count; i += 3) {
      const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      for (let k = 0; k < 3; k += 1) {
        const a = ids[k];
        const b = ids[(k + 1) % 3];
        longest = Math.max(longest, Math.hypot(pos.getX(a) - pos.getX(b), pos.getZ(a) - pos.getZ(b)));
      }
    }
    expect(longest).toBeLessThanOrEqual(1.5 + 1e-6);
    for (let i = 0; i < pos.count; i += 1) {
      expect([PLAZA_BASE_Y, PLAZA_TOP_Y].some((y) => Math.abs(pos.getY(i) - y) < 1e-6)).toBe(true);
      expect(normal.getY(i)).toBeGreaterThan(0.99);
      expect(insidePlaza(layout, pos.getX(i) + Math.sign(layout.boundary.x - pos.getX(i)) * 1e-3, pos.getZ(i) + Math.sign(layout.boundary.z - pos.getZ(i)) * 1e-3)).toBe(true);
    }
    expect(geometry.getAttribute("color").count).toBe(pos.count);
    // 테두리 고리는 안쪽 고리와 점 수가 같다(띠로 잇는다)
    expect(plazaLoop(layout, 0)).toHaveLength(plazaLoop(layout, PLAZA_CURB).length);
  });
});

describe("광장 위 땅 꾸밈", () => {
  test("꽃·풀 장식과 계절 흩뿌림은 광장 돌 포장 위에 없다", () => {
    const decor = villageDecorSpots();
    expect(decor.length).toBeGreaterThan(50);
    for (const d of decor) expect(insidePlaza(layout, d.x, d.z)).toBe(false);
    for (const season of ["spring", "summer", "autumn"] as const) for (const piece of villageSeasonScatter(season)) expect(insidePlaza(layout, piece.x, piece.z)).toBe(false);
  });
});

describe("구운 벤치 옮기기", () => {
  /** 구운 벤치 자리에 벤치처럼 놓인 꼭짓점(가로 길게)과 멀리 바위 꼭짓점 하나. */
  function bakedProps() {
    const pts: number[] = [];
    for (const b of BAKED_VILLAGE_BENCHES) pts.push(b.x - 1, 0.5, b.z, b.x + 1, 0.5, b.z, b.x, 0.5, b.z + 0.3);
    pts.push(46, 0.4, 12);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(pts.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    return geometry;
  }

  test("벤치 꼭짓점은 지금 배치의 벤치 자리·방향으로 옮기고(분수를 보게 돈다) 바위는 그대로 두며, 원본 도형은 고치지 않는다", () => {
    const source = bakedProps();
    const before = Array.from(source.getAttribute("position").array);
    const moved = relocateBakedBenches(source, new THREE.Matrix4(), layout.benches);
    expect(moved).not.toBe(source);
    expect(Array.from(source.getAttribute("position").array)).toEqual(before);
    const pos = moved.getAttribute("position");
    const nrm = moved.getAttribute("normal");
    layout.benches.forEach((b, i) => {
      // 벤치 가운데 점은 새 자리로
      expect(pos.getX(i * 3 + 2) - b.x).toBeCloseTo(b.rot === 90 ? 0.3 : -0.3, 5);
      expect(pos.getZ(i * 3 + 2)).toBeCloseTo(b.z, 5);
      // 가로로 길던 벤치는 세로(z)로 길어진다
      expect(Math.abs(pos.getZ(i * 3) - pos.getZ(i * 3 + 1))).toBeCloseTo(2, 5);
      expect(pos.getX(i * 3)).toBeCloseTo(pos.getX(i * 3 + 1), 5);
      // 앞(+z)을 보던 면은 분수 쪽을 본다
      expect(Math.sign(nrm.getX(i * 3))).toBe(Math.sign(layout.fountain.x - b.x));
    });
    expect([pos.getX(6), pos.getY(6), pos.getZ(6)]).toEqual([46, expect.closeTo(0.4, 5), 12]);
    // 같은 원본·같은 자리면 같은 도형(캐시), 구운 자리 그대로면 원본 그대로
    expect(relocateBakedBenches(source, new THREE.Matrix4(), layout.benches)).toBe(moved);
    expect(relocateBakedBenches(source, new THREE.Matrix4(), BAKED_VILLAGE_BENCHES)).toBe(source);
  });
});
