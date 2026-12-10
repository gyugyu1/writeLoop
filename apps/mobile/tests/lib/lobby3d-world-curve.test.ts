// 둥근 지평선(world-curve)의 계산과 마을 야외 카메라(하늘이 담기는 낮은 시점)를 본다.
import * as THREE from "three";
import { VIEW_WIDTH_DEFAULT, VIEW_WIDTH_MAX, VIEW_WIDTH_MIN, VILLAGE_VIEW, ROOM_EDIT_VIEW, applyArea, cameraPose, isFree, type FloorPoint } from "@/lib/lobby3d/engine";
import { DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT, VILLAGE, VILLAGE_GROUND_MARGIN, VILLAGE_PLACES, buildVillageData } from "@/lib/lobby3d/village";
import {
  WORLD_CURVE,
  bindWorldCurve,
  curvedGroundHit,
  curvedPoint,
  horizonDepth,
  horizonScreenY,
  sceneCurve,
  setWorldCurve,
  updateSceneCurve,
  worldCurveActive,
  worldCurveDrop,
  worldCurveValue,
  type WorldCurveValue
} from "@/lib/lobby3d/world-curve";

// tests/lib의 다른 three 테스트와 같이 three를 node 모듈(cjs)로 불러온다
jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

const curveAt = (x: number, z: number): WorldCurveValue => ({ x: WORLD_CURVE.depth, y: WORLD_CURVE.side, z: x, w: z });
const OFF: WorldCurveValue = { x: 0, y: 0, z: 0, w: 0 };
const SCREENS: [number, number][] = [
  [360, 640],
  [390, 844],
  [412, 915]
];
const WIDTHS = [VIEW_WIDTH_MIN, VIEW_WIDTH_DEFAULT, VIEW_WIDTH_MAX];

afterEach(() => {
  setWorldCurve(false, 0, 0);
  applyArea("room");
});

describe("곡률 값", () => {
  it("마을 야외에서만 켜고(가운데 = 보는 점), 실내·피팅에서는 끈다. 값이 바뀐 때만 바뀌었다고 알린다", () => {
    const out: WorldCurveValue = { ...OFF };
    expect(updateSceneCurve("room", false, { x: 3, z: 4 }, out)).toBe(false);
    expect(out).toEqual(OFF);
    expect(updateSceneCurve("village", false, { x: 3, z: 4 }, out)).toBe(true);
    expect(out).toEqual(curveAt(3, 4));
    expect(updateSceneCurve("village", false, { x: 3, z: 4 }, out)).toBe(false);
    expect(updateSceneCurve("village", true, { x: 3, z: 4 }, out)).toBe(true);
    expect(out).toEqual(OFF);
    for (const indoor of ["shop", "clothing1", "clothing2", "hazelHouse"]) {
      updateSceneCurve("village", false, { x: 1, z: 1 }, out);
      updateSceneCurve(indoor, false, { x: 1, z: 1 }, out);
      expect({ indoor, active: worldCurveActive(out) }).toEqual({ indoor, active: false });
    }
  });

  it("땅이 내려가는 높이는 가운데에서 0이고 앞뒤 depth·dz², 옆 side·dx²이다(옆이 더 세서 지평선 양끝이 처진다)", () => {
    const c = curveAt(10, 20);
    expect(worldCurveDrop(10, 20, c)).toBe(0);
    expect(worldCurveDrop(10, 10, c)).toBeCloseTo(WORLD_CURVE.depth * 100, 12);
    expect(worldCurveDrop(20, 20, c)).toBeCloseTo(WORLD_CURVE.side * 100, 12);
    expect(WORLD_CURVE.side).toBeGreaterThan(WORLD_CURVE.depth);
    expect(worldCurveDrop(50, -40, OFF)).toBe(0);
    const p = curvedPoint({ x: 10, y: 3, z: 0 }, { x: 0, y: 0, z: 0 }, c);
    expect([p.x, p.z]).toEqual([10, 0]);
    expect(p.y).toBeCloseTo(3 - WORLD_CURVE.depth * 400, 12);
  });

  it("광선이 굽은 땅에 닿는 점은 그 자리의 굽은 높이 위에 있고, 곡률이 없으면 평평한 땅(y=0)과 같으며, 하늘을 보면 닿지 않는다", () => {
    const origin = { x: 0, y: 15, z: 27 };
    const dir = new THREE.Vector3(0.1, -0.45, -1).normalize();
    const flat = curvedGroundHit(origin, dir, OFF)!;
    const plane = new THREE.Ray(new THREE.Vector3(origin.x, origin.y, origin.z), dir).intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())!;
    expect(flat.x).toBeCloseTo(plane.x, 9);
    expect(flat.z).toBeCloseTo(plane.z, 9);
    const c = curveAt(0, 0);
    const hit = curvedGroundHit(origin, dir, c)!;
    const y = origin.y + dir.y * hit.t;
    expect(y).toBeCloseTo(-worldCurveDrop(hit.x, hit.z, c), 6);
    // 굽은 땅은 낮아 같은 광선이 더 멀리 닿는다
    expect(hit.t).toBeGreaterThan(flat.t);
    // 수평보다 조금 아래(지평선 위 하늘)를 보는 광선은 굽은 땅에 닿지 않지만 평평한 땅에는 닿는다
    const sky = new THREE.Vector3(0, -0.12, -1).normalize();
    expect(curvedGroundHit(origin, sky, c)).toBeNull();
    expect(curvedGroundHit(origin, sky, OFF)).not.toBeNull();
  });

  it("지평선 화면 높이: 곡률이 없으면 수평선(tan(기울기)/tan(반 시야각))이고, 곡률이 있으면 그보다 아래이며 그 방향의 광선이 굽은 땅에 스친다", () => {
    const position = { x: 0, y: 15.7, z: 27.2 };
    const lookAt = { x: 0, y: 0, z: 0 };
    const pitch = Math.atan2(15.7, 27.2);
    const tanV = Math.tan((36 * Math.PI) / 360);
    expect(horizonScreenY(position, lookAt, 36, OFF)).toBeCloseTo(Math.tan(pitch) / tanV, 9);
    const c = curveAt(0, 0);
    const h = horizonScreenY(position, lookAt, 36, c);
    expect(h).toBeLessThan(Math.tan(pitch) / tanV);
    // 지평선 바로 아래 광선은 땅에 닿고 바로 위 광선은 닿지 않는다
    const rayAt = (sy: number) => {
      const a = pitch - Math.atan(sy * tanV);
      return { x: 0, y: -Math.sin(a), z: -Math.cos(a) };
    };
    expect(curvedGroundHit(position, rayAt(h - 0.01), c)).not.toBeNull();
    expect(curvedGroundHit(position, rayAt(h + 0.01), c)).toBeNull();
  });

  it("지평선 깊이: 곡률이 없으면 끝없이 멀고, 있으면 지평선 방향 광선이 굽은 땅에 스치는 점까지 보는 방향으로 잰 깊이다", () => {
    const position = { x: 0, y: 9.1, z: 28.1 };
    const lookAt = { x: 0, y: 0, z: 0 };
    expect(horizonDepth(position, lookAt, OFF)).toBe(Infinity);
    const c = curveAt(0, 0);
    const depth = horizonDepth(position, lookAt, c);
    const pitch = Math.atan2(9.1, 28.1);
    // 정면으로 s칸 간 굽은 땅을 내려다보는 기울기((카메라 높이 + 내려간 높이) / s)가 가장 작은 곳이 지평선이다
    let best = { s: 0, slope: Infinity };
    for (let s = 1; s < 400; s += 0.05) {
      const slope = (9.1 + worldCurveDrop(0, 28.1 - s, c)) / s;
      if (slope < best.slope) best = { s, slope };
    }
    const drop = 9.1 + worldCurveDrop(0, 28.1 - best.s, c);
    const expected = best.s * Math.cos(pitch) + drop * Math.sin(pitch);
    expect(Math.abs(depth - expected) / expected).toBeLessThan(0.005);
    // 그 깊이는 마을 풀밭 판 안(카메라에서 80~160칸)이다
    expect(depth).toBeGreaterThan(80);
    expect(depth).toBeLessThan(160);
  });

  it("곡률은 처음 값(앞뒤 0.0056·옆 0.0112)의 1/8 아래로 옅어, 멀리 보이는 지평선이 화면 옆 끝까지 거의 수평이다", () => {
    expect(WORLD_CURVE.depth).toBeLessThanOrEqual(0.0056 / 8);
    expect(WORLD_CURVE.side).toBeLessThanOrEqual(0.0112 / 8);
    applyArea("village");
    for (const [w, h] of SCREENS) {
      const pose = cameraPose({ x: VILLAGE.width / 2, z: VILLAGE.depth / 2 }, VIEW_WIDTH_DEFAULT, w / h);
      const c = curveAt(pose.lookAt.x, pose.lookAt.z);
      const depth = horizonDepth(pose.position, pose.lookAt, c);
      // 지평선 깊이에서 화면 옆 끝까지의 폭만큼 옆으로 가면 더 내려가는 높이를 화면 세로(반 = 1)로 잰다
      const tanV = Math.tan((pose.fovDeg * Math.PI) / 360);
      const side = depth * tanV * (w / h);
      const sag = (WORLD_CURVE.side * side * side) / (depth * tanV);
      expect({ screen: `${w}x${h}`, flat: sag < 0.02 }).toEqual({ screen: `${w}x${h}`, flat: true });
    }
  });

  it("셰이더 유니폼은 장면을 그리는 동안에만 장면 곡률을 갖고(다른 GL 화면은 굽지 않는다), 장면의 원래 갈고리도 부르며, 풀면 되돌린다", () => {
    const scene = new THREE.Scene();
    const calls: string[] = [];
    scene.onBeforeRender = () => calls.push(`before:${worldCurveValue.x}`);
    scene.onAfterRender = () => calls.push(`after:${worldCurveValue.x}`);
    const original = [scene.onBeforeRender, scene.onAfterRender];
    const unbind = bindWorldCurve(scene);
    setWorldCurve(true, 5, 6);
    expect(worldCurveValue).toEqual(OFF);
    const renderer = {} as THREE.WebGLRenderer;
    const camera = new THREE.PerspectiveCamera();
    (scene.onBeforeRender as (...args: unknown[]) => void)(renderer, scene, camera, null);
    expect(worldCurveValue).toEqual(sceneCurve);
    (scene.onAfterRender as (...args: unknown[]) => void)(renderer, scene, camera, null);
    expect(worldCurveValue).toEqual(OFF);
    expect(calls).toEqual([`before:${WORLD_CURVE.depth}`, `after:${WORLD_CURVE.depth}`]);
    unbind();
    expect([scene.onBeforeRender, scene.onAfterRender]).toEqual(original);
  });
});

describe("마을 야외 카메라(하늘이 담기는 시점)", () => {
  const freeNear = (target: FloorPoint): FloorPoint => {
    let best: FloorPoint | null = null;
    for (let c = 0; c < VILLAGE.width; c += 1) {
      for (let r = 0; r < VILLAGE.depth; r += 1) {
        const p = { x: c + 0.5, z: r + 0.5 };
        if (isFree(p.x, p.z) && (!best || Math.hypot(p.x - target.x, p.z - target.z) < Math.hypot(best.x - target.x, best.z - target.z))) best = p;
      }
    }
    return best!;
  };
  const follows = () => [
    freeNear({ x: 0, z: 0 }),
    freeNear({ x: VILLAGE.width, z: 0 }),
    freeNear({ x: VILLAGE.width / 2, z: 0 }),
    freeNear({ x: 0, z: VILLAGE.depth }),
    freeNear({ x: VILLAGE.width, z: VILLAGE.depth }),
    ...Object.values(VILLAGE_PLACES).map((p) => p.approach[0])
  ];

  it("어느 폰 화면·거리·자리에서도 화면 위쪽에 하늘이 담긴다(지평선이 화면 위에서 12~25% 아래), 평지의 기본 거리에서는 18~22%다", () => {
    applyArea("village");
    const wrong: string[] = [];
    for (const [w, h] of SCREENS) {
      for (const width of WIDTHS) {
        for (const follow of follows()) {
          const pose = cameraPose(follow, width, w / h);
          expect(pose.fovDeg).toBe(VILLAGE_VIEW.fovDeg);
          const y = horizonScreenY(pose.position, pose.lookAt, pose.fovDeg, curveAt(pose.lookAt.x, pose.lookAt.z));
          const sky = (1 - y) / 2;
          const onLowland = DEFAULT_VILLAGE_DATA.getTerrainHeight(follow.x, follow.z) === 0;
          const [lo, hi] = width === VIEW_WIDTH_DEFAULT && onLowland ? [0.18, 0.22] : [0.12, 0.25];
          if (!(sky >= lo && sky <= hi)) wrong.push(`${w}x${h} 폭${width} (${follow.x},${follow.z}) 하늘 ${(sky * 100).toFixed(1)}%`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it("라룹이 발밑은 굽은 땅에서도 지평선 아래 화면 안에 보이고, 화면에 보이는 가장 먼 땅(지평선)은 땅 판(섬이면 바다 판) 안이다", () => {
    expect(buildVillageData(DEFAULT_VILLAGE_LAYOUT, { island: false }).farGroundZ).toBe(-VILLAGE_GROUND_MARGIN);
    expect(DEFAULT_VILLAGE_DATA.farGroundZ).toBeLessThan(-VILLAGE_GROUND_MARGIN - 60);
    applyArea("village");
    const wrong: string[] = [];
    for (const [w, h] of SCREENS) {
      for (const width of WIDTHS) {
        for (const follow of follows()) {
          const pose = cameraPose(follow, width, w / h);
          const c = curveAt(pose.lookAt.x, pose.lookAt.z);
          const cam = new THREE.PerspectiveCamera(pose.fovDeg, w / h, 0.5, 200);
          cam.position.set(pose.position.x, pose.position.y, pose.position.z);
          cam.lookAt(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
          cam.updateMatrixWorld();
          const foot = curvedPoint({ x: follow.x, y: 0, z: follow.z }, new THREE.Vector3(), c).project(cam);
          const horizon = horizonScreenY(pose.position, pose.lookAt, pose.fovDeg, c);
          if (!(Math.abs(foot.x) <= 1 && foot.y > -1 && foot.y < horizon - 0.05)) wrong.push(`${w}x${h} 폭${width} (${follow.x},${follow.z}) 발 ${foot.x.toFixed(2)},${foot.y.toFixed(2)} 지평선 ${horizon.toFixed(2)}`);
          // 정면 지평선 자리(카메라에서 그은 접선이 닿는 곳)
          const back = pose.position.z - pose.lookAt.z;
          const u = Math.sqrt((c.x * back * back + pose.position.y) / c.x);
          const farZ = pose.position.z - u;
          // 섬 확장(2026-12-05): 마을 둘레는 바다라 땅 판 뒤끝은 바다 판 뒤끝이다(예전 마을은 풀밭 판 뒤끝 -VILLAGE_GROUND_MARGIN)
          if (farZ < DEFAULT_VILLAGE_DATA.farGroundZ) wrong.push(`${w}x${h} 폭${width} (${follow.x},${follow.z}) 지평선 z ${farZ.toFixed(2)}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it("마을 안(뒤쪽 끝을 뺀 가운데)에서는 앞뒤로 2칸 가면 보는 점도 2칸 가서 라룹이를 따라간다", () => {
    applyArea("village");
    // 걷기 격자가 음수 좌표에서 시작하므로(섬) 격자 원점을 더해 가운데를 잡는다
    const a = freeNear({ x: VILLAGE.originX + VILLAGE.width / 2, z: VILLAGE.originZ + VILLAGE.depth / 2 - 4 });
    let b: FloorPoint | null = null;
    for (let dz = 2; dz <= 2; dz += 1) if (isFree(a.x, a.z + dz)) b = { x: a.x, z: a.z + dz };
    expect(b).not.toBeNull();
    const pa = cameraPose(a, VIEW_WIDTH_DEFAULT, 390 / 844);
    const pb = cameraPose(b!, VIEW_WIDTH_DEFAULT, 390 / 844);
    expect(pb.lookAt.z - pa.lookAt.z).toBeCloseTo(2, 9);
  });

  it("실내 평소 카메라는 마을 야외와 같은 각도(내려다보는 각 18도, 시야각 38도)이고, 꾸미기만 예전처럼 42도·30도로 높이 내려다본다", () => {
    applyArea("room");
    const angle = (pose: ReturnType<typeof cameraPose>) => {
      const d = { x: pose.lookAt.x - pose.position.x, y: pose.lookAt.y - pose.position.y, z: pose.lookAt.z - pose.position.z };
      return (Math.atan2(-d.y, Math.hypot(d.x, d.z)) * 180) / Math.PI;
    };
    const pose = cameraPose({ x: 3, z: 3 }, VIEW_WIDTH_DEFAULT, 390 / 844);
    expect(pose.fovDeg).toBe(VILLAGE_VIEW.fovDeg);
    expect(angle(pose)).toBeCloseTo(VILLAGE_VIEW.pitchDeg, 9);
    const edit = cameraPose({ x: 3, z: 3 }, VIEW_WIDTH_DEFAULT, 390 / 844, ROOM_EDIT_VIEW);
    expect(edit.fovDeg).toBe(30);
    expect(angle(edit)).toBeCloseTo(42, 9);
  });
});
