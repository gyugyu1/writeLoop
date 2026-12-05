// 마을 비·눈(GPU 알갱이) 테스트: 정지(30 FPS)·이동 틱마다 계속 떨어지는지, 세계 좌표에 붙어 있는지, 깊이 검사·맵 덮기.
// 셰이더 자리는 같은 식의 precipitationCenter로 계산해 본다(Jest에는 GL이 없다).
import * as THREE from "three";
import { createDaylightState } from "@/components/lobby3d/lobby3d-daylight";
import { PRECIPITATION_TOP, createVillageWeather, precipitationBox } from "@/components/lobby3d/lobby3d-weather";
import { daylightAt } from "@/lib/lobby3d/daylight";
import { startLobbyFrameLoop } from "@/lib/lobby3d/frame-loop";
import { VILLAGE_BUILDINGS } from "@/lib/lobby3d/village";
import { PRECIPITATION_PERIOD, RAIN_SPEED_RANGE, createVillagePrecipitation, precipitationCenter, type PrecipitationKind, type PrecipitationUniformValues } from "@/lib/lobby3d/weather-fx";
import type { WeatherCondition } from "@/lib/lobby3d/weather";

jest.mock("three", () => {
  const modules = process.getBuiltinModule("module") as typeof import("module");
  const file = require.resolve("three");
  return modules.createRequire(file)(file);
});
jest.mock("three/examples/jsm/utils/BufferGeometryUtils.js", () => {
  const nodeModule = process.getBuiltinModule("module") as typeof import("module");
  const nodePath = process.getBuiltinModule("path") as typeof import("path");
  const file = nodePath.join(nodePath.dirname(require.resolve("three")), "..", "examples", "jsm", "utils", "BufferGeometryUtils.js");
  return nodeModule.createRequire(file)(file);
});
jest.mock("@react-three/fiber/native", () => ({ useFrame: () => {}, useThree: () => ({}) }));

const NOON = new Date(2026, 0, 15, 12, 30);
const SAMPLE = 60;

/** 마을 카메라처럼 42도로 내려다보는 카메라(보는 땅까지 distance칸, 화면 가로/세로 aspect). */
function villageCamera(distance = 40, aspect = 0.46, at = { x: 20, z: 40 }) {
  const camera = new THREE.PerspectiveCamera(30, aspect, 1, 200);
  const pitch = (42 * Math.PI) / 180;
  camera.position.set(at.x, distance * Math.sin(pitch), at.z + distance * Math.cos(pitch));
  camera.lookAt(at.x, 0, at.z);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

function moveCamera(camera: THREE.PerspectiveCamera, dx: number, dz: number) {
  camera.position.x += dx;
  camera.position.z += dz;
  camera.updateMatrixWorld(true);
}

const weatherOf = (condition: WeatherCondition) => createDaylightState(daylightAt(NOON, { condition }));

type PrecipitationMesh = THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

function uniformsOf(mesh: PrecipitationMesh): PrecipitationUniformValues {
  const u = mesh.material.uniforms;
  return { particleClock: u.particleClock.value, boxMin: u.boxMin.value.clone(), boxSize: u.boxSize.value.clone(), rainMotion: u.rainMotion.value.clone() };
}

function seedOf(mesh: PrecipitationMesh, i: number): [number, number, number, number] {
  const a = mesh.geometry.getAttribute("particleSeed") as THREE.InstancedBufferAttribute;
  return [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)];
}

function centers(kind: PrecipitationKind, mesh: PrecipitationMesh, count = SAMPLE) {
  const u = uniformsOf(mesh);
  return Array.from({ length: count }, (_, i) => precipitationCenter(kind, seedOf(mesh, i), u));
}

/** 30 FPS 정지 틱 동안 매 틱 모든 알갱이가 움직이고, 감싸지 않은 알갱이는 아래로 떨어진다. */
function expectFallingEveryTick(kind: PrecipitationKind, mesh: PrecipitationMesh, tick: () => void, ticks: number, minDrop: number) {
  let before = centers(kind, mesh);
  for (let n = 0; n < ticks; n += 1) {
    tick();
    const after = centers(kind, mesh);
    after.forEach((p, i) => {
      const wrapped = p.y > before[i].y;
      expect(p.distanceTo(before[i])).toBeGreaterThan(minDrop * 0.5);
      if (!wrapped) expect(before[i].y - p.y).toBeGreaterThan(minDrop);
    });
    before = after;
  }
}

describe("마을 강수: 멈추지 않고 내린다", () => {
  test.each([
    ["SNOW", "snow", 1.8 / 30],
    ["RAIN", "rain", 12 / 30]
  ] as const)("%s: 정지(30 FPS) 틱과 이동(60 FPS) 틱마다 계속 떨어진다", (condition, kind, minDrop) => {
    const fx = createVillageWeather();
    const weather = weatherOf(condition);
    const camera = villageCamera();
    const mesh = fx.group.getObjectByName(`weather-${kind}`) as PrecipitationMesh;
    fx.update(weather, camera, 1 / 30, null);
    expect(mesh.visible).toBe(true);
    // 서 있을 때: 정지 루프 30 FPS로 3초
    expectFallingEveryTick(kind, mesh, () => fx.update(weather, camera, 1 / 30, null), 90, minDrop);
    // 걸을 때: 60 FPS로 카메라가 따라 움직이는 1초
    expectFallingEveryTick(kind, mesh, () => {
      moveCamera(camera, 0.02, -0.03);
      fx.update(weather, camera, 1 / 60, null);
    }, 60, minDrop / 2);
    fx.dispose();
  });

  test("정지 프레임 루프(30 FPS)가 그릴 때마다 눈이 내려온다", () => {
    let now = 0;
    let id = 0;
    const timers = new Map<number, { due: number; run: () => void }>();
    const frames = new Map<number, FrameRequestCallback>();
    jest.spyOn(global, "setTimeout").mockImplementation(((run: () => void, delay = 0) => {
      timers.set(++id, { due: now + Math.trunc(delay), run });
      return id;
    }) as typeof setTimeout);
    jest.spyOn(global, "clearTimeout").mockImplementation((key) => { timers.delete(Number(key)); });
    jest.spyOn(performance, "now").mockImplementation(() => now);
    jest.spyOn(global, "requestAnimationFrame").mockImplementation((cb) => {
      frames.set(++id, cb);
      return id;
    });
    jest.spyOn(global, "cancelAnimationFrame").mockImplementation((key) => { frames.delete(key); });

    const fx = createVillageWeather();
    const weather = weatherOf("SNOW");
    const camera = villageCamera();
    const mesh = fx.group.getObjectByName("weather-snow") as PrecipitationMesh;
    let last = 0;
    const heights: number[] = [];
    // R3F advance처럼 그릴 때마다 지난 그리기 뒤 흐른 시간으로 날씨를 돌린다
    const loop = startLobbyFrameLoop(() => {
      fx.update(weather, camera, (now - last) / 1000, null);
      last = now;
      heights.push(centers("snow", mesh, 1)[0].y);
    }, () => false);
    // 3초 동안 vsync(16ms)와 타이머를 시간 순서대로 돌린다
    while (now < 3000) {
      now += 1;
      for (const [key, cb] of [...frames]) {
        if (now % 16 !== 0) break;
        frames.delete(key);
        cb(now);
      }
      for (const [key, timer] of [...timers]) {
        if (timer.due > now) continue;
        timers.delete(key);
        timer.run();
      }
    }
    loop.stop();
    jest.restoreAllMocks();
    // 첫 0.75초 활성 뒤에도 초당 약 30번 그리고, 그릴 때마다 눈송이 높이가 바뀐다
    expect(heights.length).toBeGreaterThan(80);
    const idle = heights.slice(-60);
    for (let i = 1; i < idle.length; i += 1) expect(idle[i]).not.toBeCloseTo(idle[i - 1], 3);
    fx.dispose();
  });

  test.each(["snow", "rain"] as const)("%s: 시계는 주기 안에서 돌고, 주기를 넘어도 자리가 이어진다", (kind) => {
    const layer = createVillagePrecipitation(kind, 40, () => Math.random());
    const mesh = layer.mesh as PrecipitationMesh;
    const box = { cx: 3, cz: -4, y: 0, w: 32, h: PRECIPITATION_TOP, d: 60 };
    const motion = { tilt: 0.2, speed: 20, length: 1, width: 1 };
    let t = 0;
    for (let i = 0; i < 3000; i += 1) {
      t += 0.1;
      layer.update(t, box, 1, motion);
      expect(mesh.material.uniforms.particleClock.value).toBeGreaterThanOrEqual(0);
      expect(mesh.material.uniforms.particleClock.value).toBeLessThan(PRECIPITATION_PERIOD);
    }
    // 시계 c와 c + 주기의 자리가 같다(시계가 0으로 돌아가도 알갱이가 튀지 않는다)
    const u = uniformsOf(mesh);
    for (let i = 0; i < 40; i += 1) {
      u.particleClock = PRECIPITATION_PERIOD - 0.01;
      const end = precipitationCenter(kind, seedOf(mesh, i), u);
      u.particleClock = -0.01;
      const start = precipitationCenter(kind, seedOf(mesh, i), u);
      expect(end.distanceTo(start)).toBeLessThan(1e-3);
    }
    layer.dispose();
  });

  test("빗줄기 빠르기가 바뀌어도 줄기가 한꺼번에 튀지 않는다", () => {
    const layer = createVillagePrecipitation("rain", 40, () => Math.random());
    const mesh = layer.mesh as PrecipitationMesh;
    const box = { cx: 0, cz: 0, y: 0, w: 32, h: PRECIPITATION_TOP, d: 60 };
    layer.update(10, box, 1, { tilt: 0.1, speed: 15, length: 1, width: 1 });
    const before = centers("rain", mesh, 40);
    layer.update(10 + 1 / 30, box, 1, { tilt: 0.1, speed: 26, length: 1, width: 1 });
    centers("rain", mesh, 40).forEach((p, i) => {
      if (p.y > before[i].y) return; // 바닥에서 위로 감싼 것
      // 한 틱에 가장 빠른 방울이 새 빠르기로 떨어지는 만큼(바람 결 기울기 몫 조금 더)까지만 움직인다
      expect(p.distanceTo(before[i])).toBeLessThan((26 * (RAIN_SPEED_RANGE.max + 0.08)) / 30);
    });
    layer.dispose();
  });
});

describe("마을 강수: 실제 마을 공간에 내린다", () => {
  test("카메라가 움직여도 알갱이는 세계 자리에 머물고, 넘어가는 알갱이는 화면 밖에서만 넘어간다", () => {
    const fx = createVillageWeather();
    const weather = weatherOf("SNOW");
    const camera = villageCamera();
    const mesh = fx.group.getObjectByName("weather-snow") as PrecipitationMesh;
    fx.update(weather, camera, 0, null);
    const count = mesh.geometry.instanceCount;
    const before = centers("snow", mesh, count);
    const frustumBefore = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // 시간은 흐르지 않고 카메라만 옮긴다
    moveCamera(camera, 3, -2);
    fx.update(weather, camera, 0, null);
    const frustumAfter = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const after = centers("snow", mesh, count);
    let stayed = 0;
    after.forEach((p, i) => {
      if (p.distanceTo(before[i]) < 1e-6) {
        stayed += 1;
        return;
      }
      // 상자 반대편으로 넘어간 알갱이: 넘어가기 전·뒤 모두 화면 밖이다
      expect(frustumBefore.containsPoint(before[i])).toBe(false);
      expect(frustumAfter.containsPoint(p)).toBe(false);
    });
    expect(stayed / count).toBeGreaterThan(0.8);
    // 화면에 보이는 알갱이가 그대로 있어 걸으면 눈송이 사이를 지나간다(화면에 붙어 끌려가지 않는다)
    const visible = after.filter((p, i) => frustumAfter.containsPoint(p) && p.distanceTo(before[i]) < 1e-6);
    expect(visible.length).toBeGreaterThan(count * 0.1);
    fx.dispose();
  });

  test("줌(카메라 거리)이 조금 바뀌어도 알갱이가 섞이지 않는다", () => {
    const box = { cx: 0, cz: 0, y: 0, w: 0, h: 0, d: 0 };
    const a = { ...precipitationBox(0, 0, 36, box) };
    const b = { ...precipitationBox(0, 0, 39.5, box) };
    expect([b.w, b.h, b.d]).toEqual([a.w, a.h, a.d]);
  });

  test.each([
    [40, 0.46],
    [30, 0.5],
    [25, 0.75],
    [41, 0.46]
  ])("거리 %s·화면비 %s: 하늘(지붕 위)부터 땅까지, 보이는 마을 전체를 덮는다", (distance, aspect) => {
    const camera = villageCamera(distance, aspect, { x: 0, z: 0 });
    const box = precipitationBox(0, 0, distance, { cx: 0, cz: 0, y: 0, w: 0, h: 0, d: 0 });
    // 높이: 땅(y=0)에서 가장 높은 건물 지붕보다 한참 위까지
    const roof = Math.max(...VILLAGE_BUILDINGS.map((b) => b.height));
    expect(box.y).toBe(0);
    expect(box.y + box.h).toBeGreaterThanOrEqual(roof + 4);
    expect(box.y + box.h).toBeLessThan(camera.position.y);
    // 화면 곳곳(5x5)의 시선이 땅·지붕 높이·상자 꼭대기를 지나는 점이 상자 가로·깊이 안이다
    const ray = new THREE.Raycaster();
    const inside = (p: THREE.Vector3) => Math.abs(p.x - box.cx) <= box.w / 2 && Math.abs(p.z - box.cz) <= box.d / 2;
    for (let i = 0; i <= 4; i += 1) {
      for (let j = 0; j <= 4; j += 1) {
        ray.setFromCamera(new THREE.Vector2(-1 + i / 2, -1 + j / 2), camera);
        for (const height of [0, roof, box.h]) {
          const s = (height - ray.ray.origin.y) / ray.ray.direction.y;
          const hit = ray.ray.at(s, new THREE.Vector3());
          expect(inside(hit)).toBe(true);
        }
      }
    }
  });

  test.each(["snow", "rain"] as const)("%s: 깊이 검사로 건물 뒤는 가리고, 안개를 받고, 정리하면 GPU 자원을 버린다", (kind) => {
    const layer = createVillagePrecipitation(kind, 10, () => 0.5);
    const material = layer.mesh.material as THREE.ShaderMaterial;
    expect(material).toBeInstanceOf(THREE.ShaderMaterial);
    expect(material.depthTest).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.transparent).toBe(true);
    expect(material.fog).toBe(true);
    expect(material.side).toBe(THREE.FrontSide);
    for (const name of ["fogColor", "fogNear", "fogFar", "particleClock", "boxMin", "boxSize", "rainMotion", "particleColor", "opacity"]) {
      expect(material.uniforms[name]).toBeDefined();
    }
    for (const name of ["particleClock", "boxMin", "boxSize", "particleSeed", "fog_vertex"]) expect(material.vertexShader).toContain(name);
    expect(material.fragmentShader).toContain("fog_fragment");
    // 기기 GL 드라이버가 ASCII 밖 문자(한국어 주석 등)에서 컴파일에 실패하지 않게 셰이더는 ASCII만 쓴다
    expect(material.vertexShader).toMatch(/^[ -]*$/);
    expect(material.fragmentShader).toMatch(/^[ -]*$/);
    const disposed: string[] = [];
    (layer.mesh.geometry as THREE.BufferGeometry).addEventListener("dispose", () => disposed.push("geometry"));
    material.addEventListener("dispose", () => disposed.push("material"));
    layer.dispose();
    expect(disposed).toEqual(["geometry", "material"]);
  });

  test("눈송이는 세계 크기라 멀수록 작게 보이고, 카메라 바로 앞에서는 줄어 없어진다", () => {
    const layer = createVillagePrecipitation("snow", 10, () => 0.5);
    const shader = (layer.mesh.material as THREE.ShaderMaterial).vertexShader;
    expect(shader).toMatch(/mvPosition\.xy \+= position\.xy \*/);
    expect(shader).toContain("nearFade");
    layer.dispose();
  });
});
