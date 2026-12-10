// 밤 마을 바닥 빛(가로등 빛 웅덩이·유리창 헤일로, 불 켜진 건물 문 앞·둘레 빛 번짐): 세기 계산(village-night-light)과 빛 판 짓기·정리(village-night-lights).
import * as THREE from "three";
import {
  BUILDING_SPILL_MARGIN,
  DOOR_POOL_FORWARD,
  LAMP_POOL_SIZE,
  NIGHT_LIGHT_TONES,
  NIGHT_POOL_Y,
  buildVillageNightLights,
  createPoolTexture,
  villageNightLightSpots,
  type NightLightSpot
} from "@/components/lobby3d/village-night-lights";
import { VILLAGE_BUILDINGS, VILLAGE_LANTERNS } from "@/lib/lobby3d/village";
import {
  BARE_WINTER_POOL_FACTOR,
  DAY_POOL_SHARE,
  SNOW_POOL_FACTOR,
  WET_POOL_FACTOR,
  groundPoolFactor,
  nightPoolLevel,
  poolFalloff
} from "@/lib/lobby3d/village-night-light";
import type { VillageSurfaceState } from "@/lib/lobby3d/village-surface";

jest.mock("three", () => {
  const modules = process.getBuiltinModule("module") as typeof import("module");
  const file = require.resolve("three");
  return modules.createRequire(file)(file);
});

const GLASS_Y = 2.57;
const SUMMER: VillageSurfaceState = { hasSnowCover: false, isWet: false, groundMood: "summer" };
const SNOW: VillageSurfaceState = { hasSnowCover: true, isWet: false, groundMood: "snow" };
const BARE_WINTER: VillageSurfaceState = { hasSnowCover: false, isWet: false, groundMood: "bareWinter" };
const WET: VillageSurfaceState = { hasSnowCover: false, isWet: true, groundMood: "summer" };

const round = (v: number, digits = 4) => Math.round(v * 10 ** digits) / 10 ** digits;

describe("세기 계산", () => {
  it("점등이 0이면 밤이어도 꺼진다", () => {
    expect(nightPoolLevel(0, 1)).toBe(0);
    expect(nightPoolLevel(0, 0)).toBe(0);
  });

  it("밤(밤 정도 1)에는 점등 그대로, 낮에 날씨로 켜지면 그 몫만큼 은은하다", () => {
    expect(nightPoolLevel(1, 1)).toBe(1);
    expect(round(nightPoolLevel(0.5, 1))).toBe(0.5);
    // 흐림·비 낮: 점등 0.35, 밤 정도 0
    expect(round(nightPoolLevel(0.35, 0))).toBe(round(0.35 * DAY_POOL_SHARE));
    // 석양 무렵: 밤 정도가 오를수록 밝아진다
    expect(nightPoolLevel(0.6, 0.2)).toBeLessThan(nightPoolLevel(0.6, 0.8));
  });

  it("범위 밖·잘못된 값은 0~1로 자른다", () => {
    expect(nightPoolLevel(2, 3)).toBe(1);
    expect(nightPoolLevel(Number.NaN, 1)).toBe(0);
    expect(nightPoolLevel(1, Number.NaN)).toBe(DAY_POOL_SHARE);
  });

  it("바닥 상태 배율: 눈은 덜, 초겨울 맨땅은 조금 덜, 젖은 바닥은 더 밝다", () => {
    expect(groundPoolFactor(SUMMER)).toBe(1);
    expect(groundPoolFactor(SNOW)).toBe(SNOW_POOL_FACTOR);
    expect(groundPoolFactor(BARE_WINTER)).toBe(BARE_WINTER_POOL_FACTOR);
    expect(groundPoolFactor(WET)).toBe(WET_POOL_FACTOR);
    expect(groundPoolFactor({ ...SNOW, isWet: true })).toBeCloseTo(SNOW_POOL_FACTOR * WET_POOL_FACTOR);
    expect(SNOW_POOL_FACTOR).toBeLessThan(1);
    expect(WET_POOL_FACTOR).toBeGreaterThan(1);
  });

  it("빛 판 감쇠는 가운데 1에서 가장자리 0까지 줄어든다", () => {
    expect(poolFalloff(0)).toBe(1);
    expect(poolFalloff(1)).toBe(0);
    expect(poolFalloff(1.5)).toBe(0);
    const samples = [0, 0.2, 0.4, 0.6, 0.8, 0.99].map(poolFalloff);
    for (let i = 1; i < samples.length; i += 1) expect(samples[i]).toBeLessThan(samples[i - 1]);
  });
});

describe("빛 판 자리", () => {
  const spots = villageNightLightSpots(VILLAGE_LANTERNS, GLASS_Y, VILLAGE_BUILDINGS);
  const of = (kind: NightLightSpot["kind"]) => spots.filter((s) => s.kind === kind);

  it("가로등마다 바닥 빛 웅덩이(바로 아래 바닥)와 유리창 높이의 헤일로가 하나씩 있다", () => {
    expect(of("lampPool").map((s) => [s.x, s.z])).toEqual(VILLAGE_LANTERNS.map(([x, z]) => [x, z]));
    for (const s of of("lampPool")) expect({ y: s.y, w: s.width, d: s.depth }).toEqual({ y: NIGHT_POOL_Y, w: LAMP_POOL_SIZE, d: LAMP_POOL_SIZE });
    expect(of("lampHalo").map((s) => [s.x, s.y])).toEqual(VILLAGE_LANTERNS.map(([x]) => [x, GLASS_Y]));
  });

  it("건물마다 문 앞 빛(문 가운데 앞)과 둘레 빛 번짐(땅보다 넓게)이 하나씩 있고, 모두 바닥 높이다", () => {
    expect(of("doorPool")).toHaveLength(VILLAGE_BUILDINGS.length);
    expect(of("buildingSpill")).toHaveLength(VILLAGE_BUILDINGS.length);
    VILLAGE_BUILDINGS.forEach((b, i) => {
      const door = of("doorPool")[i];
      expect({ x: door.x, z: door.z, y: door.y }).toEqual({ x: b.doorX, z: b.rect[3] + DOOR_POOL_FORWARD, y: (b.baseY ?? 0) + NIGHT_POOL_Y });
      const spill = of("buildingSpill")[i];
      expect(spill.width).toBe(b.rect[2] - b.rect[0] + BUILDING_SPILL_MARGIN);
      expect(spill.depth).toBe(b.rect[3] - b.rect[1] + BUILDING_SPILL_MARGIN);
      expect(spill.y).toBe((b.baseY ?? 0) + NIGHT_POOL_Y);
    });
  });

  it("가로등 모델이 없으면 가로등 빛은 빼고 건물 빛만 둔다", () => {
    const only = villageNightLightSpots(VILLAGE_LANTERNS, null, VILLAGE_BUILDINGS);
    expect(only.some((s) => s.kind === "lampPool" || s.kind === "lampHalo")).toBe(false);
    expect(only).toHaveLength(VILLAGE_BUILDINGS.length * 2);
  });
});

describe("빛 판 짓기·점등·정리", () => {
  const spots = villageNightLightSpots(VILLAGE_LANTERNS, GLASS_Y, VILLAGE_BUILDINGS);

  it("판 전부가 인스턴스 메시 하나·재질 하나(가산 혼합, 깊이 쓰기 없음, 안개 없음)이고 그림자·누르기 대상이 아니다", () => {
    const lights = buildVillageNightLights(spots);
    const { mesh, material } = lights;
    expect(mesh).toBeInstanceOf(THREE.InstancedMesh);
    expect(mesh.count).toBe(spots.length);
    expect(mesh.material).toBe(material);
    expect(material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect({ blending: material.blending, depthWrite: material.depthWrite, transparent: material.transparent, fog: material.fog, toneMapped: material.toneMapped })
      .toEqual({ blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, toneMapped: false });
    expect(material.map).toBe(lights.texture);
    expect({ cast: mesh.castShadow, receive: mesh.receiveShadow }).toEqual({ cast: false, receive: false });
    const hits: THREE.Intersection[] = [];
    mesh.raycast(new THREE.Raycaster(new THREE.Vector3(VILLAGE_LANTERNS[0][0], 5, VILLAGE_LANTERNS[0][1]), new THREE.Vector3(0, -1, 0)), hits);
    expect(hits).toEqual([]);
    lights.dispose();
  });

  it("바닥 판은 눕고 헤일로 판은 카메라 쪽(+z)을 보며 서 있다, 크기는 자리대로다", () => {
    const lights = buildVillageNightLights(spots);
    const matrix = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const size = new THREE.Vector3();
    const normal = new THREE.Vector3();
    spots.forEach((s, i) => {
      lights.mesh.getMatrixAt(i, matrix);
      matrix.decompose(at, turn, size);
      normal.set(0, 0, 1).applyQuaternion(turn);
      expect({ kind: s.kind, x: round(at.x), y: round(at.y), z: round(at.z), w: round(size.x), d: round(size.y) })
        .toEqual({ kind: s.kind, x: round(s.x), y: round(s.y), z: round(s.z), w: round(s.width), d: round(s.depth) });
      const facing = s.kind === "lampHalo" ? [0, 0, 1] : [0, 1, 0];
      expect({ kind: s.kind, n: [round(normal.x), round(normal.y), round(normal.z)].map((v) => v + 0) }).toEqual({ kind: s.kind, n: facing });
    });
    lights.dispose();
  });

  it("점등 세기를 재질 opacity로 따르고, 꺼지면(0) 숨겨 그리지 않는다", () => {
    const lights = buildVillageNightLights(spots);
    expect(lights.mesh.visible).toBe(false);
    lights.setLevel(nightPoolLevel(1, 1));
    expect({ visible: lights.mesh.visible, opacity: lights.material.opacity }).toEqual({ visible: true, opacity: 1 });
    lights.setLevel(nightPoolLevel(0.35, 0));
    expect(lights.mesh.visible).toBe(true);
    expect(round(lights.material.opacity)).toBe(round(0.35 * DAY_POOL_SHARE));
    lights.setLevel(0);
    expect({ visible: lights.mesh.visible, opacity: lights.material.opacity }).toEqual({ visible: false, opacity: 0 });
    lights.dispose();
  });

  it("빛깔은 따뜻한 색이고, 눈·젖은 바닥에서 바닥 판 밝기만 바뀐다(헤일로는 그대로)", () => {
    const lights = buildVillageNightLights(spots);
    const read = () => spots.map((_, i) => {
      const c = new THREE.Color();
      lights.mesh.getColorAt(i, c);
      return c;
    });
    const summer = read();
    spots.forEach((s, i) => {
      // 따뜻한 색: 빨강 ≥ 초록 > 파랑
      expect(summer[i].r).toBeGreaterThanOrEqual(summer[i].g);
      expect(summer[i].g).toBeGreaterThan(summer[i].b);
      const tone = new THREE.Color(NIGHT_LIGHT_TONES[s.kind].color).multiplyScalar(NIGHT_LIGHT_TONES[s.kind].strength);
      expect(round(summer[i].r)).toBe(round(tone.r));
    });
    lights.setSurface(SNOW);
    const snow = read();
    lights.setSurface(WET);
    const wet = read();
    spots.forEach((s, i) => {
      const expected = s.kind === "lampHalo" ? [1, 1] : [SNOW_POOL_FACTOR, WET_POOL_FACTOR];
      expect({ kind: s.kind, snow: round(snow[i].r / summer[i].r), wet: round(wet[i].r / summer[i].r) }).toEqual({ kind: s.kind, snow: round(expected[0]), wet: round(expected[1]) });
    });
    lights.dispose();
  });

  it("dispose하면 모양·재질·그림을 모두 버린다", () => {
    const lights = buildVillageNightLights(spots);
    const geometry = jest.spyOn(lights.mesh.geometry, "dispose");
    const material = jest.spyOn(lights.material, "dispose");
    const texture = jest.spyOn(lights.texture, "dispose");
    lights.dispose();
    expect({ geometry: geometry.mock.calls.length, material: material.mock.calls.length, texture: texture.mock.calls.length }).toEqual({ geometry: 1, material: 1, texture: 1 });
  });

  it("빛 판 그림은 흰색이고 알파가 가운데 가장 크고 모서리에서 0이다", () => {
    const texture = createPoolTexture(32);
    const data = texture.image.data as Uint8Array;
    const alpha = (i: number, j: number) => data[(j * 32 + i) * 4 + 3];
    expect(alpha(16, 16)).toBeGreaterThan(240);
    expect(alpha(0, 0)).toBe(0);
    expect(alpha(31, 16)).toBeLessThan(alpha(24, 16));
    expect(data[(16 * 32 + 16) * 4]).toBe(255);
    texture.dispose();
  });
});
