// 날씨·하루의 때 성능 정리(리팩터링, 기능·모습·소리 그대로) 테스트.
// - 마을 날씨 묶음은 한 번 짓고 마을을 오가도 다시 쓰며(셰이더·그림을 다시 만들지 않는다), 다시 들어오면 처음 지은 때처럼 0부터 나타난다.
// - 숨은 날씨 셰이더(마을 비·눈·꽃잎·낙엽·하늘 띠·무지개·별똥별, 창밖 GPU 빗줄기)를 미리 compile할 대역을 낸다.
// - 방 창문 바닥 빛은 꼭짓점 수가 같으면 모양을 새로 만들지 않고 값만 덮어쓴다.
// - 1분 정기 갱신(하루의 때·날씨·개발 화면 선택 그대로)은 활성 속도(60FPS)로 올리지 않는다.
// three는 진짜(Node require), react-three-fiber는 가짜(useFrame은 콜백만 받아 두고, useThree는 테스트 장면을 준다).
import { act, render } from "@testing-library/react-native";
import * as THREE from "three";
import { createDaylightActivity, createDaylightState, daylightActivityKey, writeWindowLightGeometry } from "@/components/lobby3d/lobby3d-daylight";
import { createOutdoor } from "@/components/lobby3d/lobby3d-outdoor";
import { FOG_OFF, VillageWeather, createVillageWeather } from "@/components/lobby3d/lobby3d-weather";
import { MeteorShower, meteorAt, rainMotion, warmUpStandInsOf, weatherStandIns } from "@/components/lobby3d/weather-fx";
import { daylightAt } from "@/lib/lobby3d/daylight";
import type { WeatherCondition } from "@/lib/lobby3d/weather";
import { resetLightningEventsForTest } from "@/lib/lobby3d/weather-events";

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
const mockR3f: { frame: ((state: { camera: THREE.Camera }, delta: number) => void) | null; scene: unknown } = { frame: null, scene: null };
jest.mock("@react-three/fiber/native", () => ({
  useFrame: (callback: (state: { camera: unknown }, delta: number) => void) => {
    mockR3f.frame = callback as typeof mockR3f.frame;
  },
  useThree: () => ({ scene: mockR3f.scene })
}));

const NOON = new Date(2026, 6, 1, 12, 30);
const NIGHT = new Date(2026, 6, 1, 23, 0);

function villageCamera() {
  const camera = new THREE.PerspectiveCamera(30, 0.5, 1, 200);
  const pitch = (42 * Math.PI) / 180;
  camera.position.set(20, 30 * Math.sin(pitch), 40 + 30 * Math.cos(pitch));
  camera.lookAt(20, 0, 40);
  camera.updateMatrixWorld(true);
  return camera;
}

function settled(date: Date, condition: WeatherCondition, force?: { rainbow?: boolean; meteors?: boolean }) {
  return createDaylightState(daylightAt(date, { condition, force }));
}

/** 날씨 묶음에서 그리는 물체마다 보임·불투명도·보일 개수를 적는다(같은 입력이면 같은 모습인지 견준다). */
function look(group: THREE.Object3D) {
  const rows: string[] = [];
  group.traverse((o) => {
    const material = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (!material) return;
    const geometry = (o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry;
    const count = o instanceof THREE.InstancedMesh ? o.count : geometry.instanceCount;
    rows.push(`${o.name}:${o.visible}:${material.opacity.toFixed(6)}:${count}`);
  });
  return rows;
}

/** 묶음에서 그리는 물체의 재질 모두 */
function materialsOf(root: THREE.Object3D) {
  const set = new Set<THREE.Material>();
  root.traverse((o) => {
    const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!material) return;
    for (const m of Array.isArray(material) ? material : [material]) set.add(m);
  });
  return set;
}

afterEach(() => {
  resetLightningEventsForTest();
  mockR3f.frame = null;
  mockR3f.scene = null;
});

describe("마을 날씨 묶음 다시 쓰기", () => {
  test("reset 뒤 같은 날씨로 움직이면 새로 지은 묶음과 같은 모습이다(꽃잎·무지개·밤하늘이 0부터 다시 늘어난다)", () => {
    const night = settled(NIGHT, "CLEAR", { rainbow: true, meteors: true });
    const rain = settled(NOON, "RAIN");
    const camera = villageCamera();
    const reused = createVillageWeather();
    // 앞 방문: 밤하늘·무지개가 다 나타나고 비가 내린다
    for (let i = 0; i < 200; i += 1) reused.update(i % 2 ? night : rain, camera, 0.1, null);
    reused.launchMeteor();
    reused.reset();
    expect(reused.animating()).toBe(false);
    for (const row of look(reused.group)) expect(row).toMatch(/:false:/);

    const fresh = createVillageWeather();
    for (let i = 0; i < 12; i += 1) {
      reused.update(night, camera, 1 / 30, null);
      fresh.update(night, camera, 1 / 30, null);
      expect(look(reused.group)).toEqual(look(fresh.group));
    }
    reused.dispose();
    fresh.dispose();
  });

  test("reset은 도형·재질·그림을 버리지 않는다", () => {
    const fx = createVillageWeather();
    const disposed: unknown[] = [];
    fx.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.material) return;
      mesh.geometry.addEventListener("dispose", () => disposed.push(mesh.geometry));
      (mesh.material as THREE.Material).addEventListener("dispose", () => disposed.push(mesh.material));
    });
    fx.update(settled(NOON, "SNOW"), villageCamera(), 0.1, null);
    fx.reset();
    expect(disposed).toEqual([]);
    fx.dispose();
    expect(disposed.length).toBeGreaterThan(0);
  });

  test("VillageWeather: 마을을 떠나면 장면에서 떼고 안개를 걷고 갱신을 멈추며, 다시 들어오면 같은 묶음을 처음 모습으로 붙인다. 언마운트하면 버린다", async () => {
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0, FOG_OFF, FOG_OFF + 1);
    mockR3f.scene = scene;
    const daylight = settled(NIGHT, "RAIN", { rainbow: true });
    const activity = { current: null as (() => boolean) | null };
    const standIns = { current: null as (() => THREE.Object3D[]) | null };
    const camera = villageCamera();
    const view = await render(<VillageWeather daylight={daylight} active activity={activity} standIns={standIns} />);
    const group = scene.getObjectByName("village-weather")!;
    expect(group).toBeDefined();
    expect(activity.current).not.toBeNull();
    expect(standIns.current).not.toBeNull();
    for (let i = 0; i < 60; i += 1) mockR3f.frame!({ camera }, 0.1);
    const fog = scene.fog as THREE.Fog;
    expect(fog.near).toBeLessThan(FOG_OFF);
    const rainbow = group.getObjectByName("weather-rainbow") as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    expect(rainbow.material.opacity).toBeGreaterThan(0.3);
    const disposed: unknown[] = [];
    rainbow.geometry.addEventListener("dispose", () => disposed.push(rainbow.geometry));

    // 방으로: 떼고 안개를 걷는다. 갱신도 하지 않는다
    await view.rerender(<VillageWeather daylight={daylight} active={false} activity={activity} standIns={standIns} />);
    expect(group.parent).toBeNull();
    expect(fog.near).toBe(FOG_OFF);
    expect(activity.current).toBeNull();
    mockR3f.frame!({ camera }, 0.1);
    expect(fog.near).toBe(FOG_OFF);
    expect(rainbow.material.opacity).toBeGreaterThan(0.3);
    expect(disposed).toEqual([]);

    // 다시 마을로: 같은 묶음(같은 도형·재질)을 다시 붙이고, 무지개는 0부터 다시 나타난다
    await view.rerender(<VillageWeather daylight={daylight} active activity={activity} standIns={standIns} />);
    expect(scene.getObjectByName("village-weather")).toBe(group);
    expect(group.getObjectByName("weather-rainbow")).toBe(rainbow);
    expect(rainbow.material.opacity).toBe(0);
    expect(rainbow.visible).toBe(false);
    expect(activity.current).not.toBeNull();
    mockR3f.frame!({ camera }, 0.1);
    expect(rainbow.material.opacity).toBeGreaterThan(0);
    expect(rainbow.material.opacity).toBeLessThan(0.05);
    expect(fog.near).toBeLessThan(FOG_OFF);
    expect(disposed).toEqual([]);

    await view.unmount();
    expect(group.parent).toBeNull();
    expect(fog.near).toBe(FOG_OFF);
    expect(activity.current).toBeNull();
    expect(standIns.current).toBeNull();
    expect(disposed).toEqual([rainbow.geometry]);
  });

  test("VillageWeather: 마을에 있는 동안 별똥별 요청 번호가 바뀌면 하나 띄우고, 요청이 있었으면 들어올 때 하나 띄운다", async () => {
    const scene = new THREE.Scene();
    mockR3f.scene = scene;
    const daylight = settled(NOON, "CLEAR");
    const activity = { current: null as (() => boolean) | null };
    const camera = villageCamera();
    const view = await render(<VillageWeather daylight={daylight} active={false} activity={activity} meteorRequest={0} />);
    await view.rerender(<VillageWeather daylight={daylight} active activity={activity} meteorRequest={0} />);
    mockR3f.frame!({ camera }, 0.01);
    expect(activity.current!()).toBe(false);
    await act(async () => {
      await view.rerender(<VillageWeather daylight={daylight} active activity={activity} meteorRequest={1} />);
    });
    mockR3f.frame!({ camera }, 0.01);
    expect(activity.current!()).toBe(true);
    // 떠났다가 다시 들어오면 날던 것은 지우고, 요청이 있었으므로 하나 새로 띄운다(예전에 마을마다 새로 지을 때와 같다)
    await view.rerender(<VillageWeather daylight={daylight} active={false} activity={activity} meteorRequest={1} />);
    await view.rerender(<VillageWeather daylight={daylight} active activity={activity} meteorRequest={1} />);
    expect(activity.current!()).toBe(true);
    await view.unmount();
  });
});

describe("숨은 날씨 셰이더 미리 준비용 대역", () => {
  test("마을 날씨: 그리는 물체마다 같은 도형·재질의 보이는 대역을 낸다(인스턴스는 하나, 색 있는 인스턴스는 색도)", () => {
    const fx = createVillageWeather();
    const standIns = fx.warmUpStandIns();
    expect(new Set(standIns.flatMap((o) => [...materialsOf(o)]))).toEqual(materialsOf(fx.group));
    for (const standIn of standIns) {
      expect(standIn.visible).toBe(true);
      expect(standIn.parent).toBeNull();
    }
    const names = new Map<THREE.Material, THREE.Object3D>();
    fx.group.traverse((o) => {
      if ((o as THREE.Mesh).material) names.set((o as THREE.Mesh).material as THREE.Material, o);
    });
    for (const standIn of standIns) {
      const original = names.get((standIn as THREE.Mesh).material as THREE.Material)!;
      expect((standIn as THREE.Mesh).geometry).toBe((original as THREE.Mesh).geometry);
      expect(standIn.constructor).toBe(original.constructor);
      if (original instanceof THREE.InstancedMesh) {
        expect((standIn as THREE.InstancedMesh).count).toBe(1);
        expect(Boolean((standIn as THREE.InstancedMesh).instanceColor)).toBe(Boolean(original.instanceColor));
      }
    }
    // 대역은 원본 것을 빌렸을 뿐이라 묶음은 그대로 숨어 있다
    expect(fx.group.getObjectByName("weather-rain")!.visible).toBe(false);
    fx.dispose();
  });

  test("weatherStandIns는 빛·묶음 같은 그리지 않는 물체를 건너뛴다", () => {
    expect(weatherStandIns([new THREE.Group(), new THREE.AmbientLight()])).toEqual([]);
  });

  test("창밖: 아직 짓지 않은 GPU 빗줄기의 대역을 내고, 날씨가 오면 그 빗줄기를 그대로 쓴다(다시 짓지 않는다)", () => {
    const outdoor = createOutdoor(0, 0);
    expect(warmUpStandInsOf(null)).toEqual([]);
    expect(warmUpStandInsOf(new THREE.Scene())).toEqual([]);
    const before = outdoor.scene.children.length;
    const [standIn, ...rest] = warmUpStandInsOf(outdoor.scene);
    expect(rest).toEqual([]);
    // 대역을 내도 맑은 날 장면은 그대로다
    expect(outdoor.scene.children.length).toBe(before);
    expect(standIn).toBeInstanceOf(THREE.Mesh);
    expect((standIn as THREE.Mesh).geometry).toBeInstanceOf(THREE.InstancedBufferGeometry);
    const d = daylightAt(NOON, { condition: "RAIN" });
    outdoor.setDaylight(d.ambience, d.season, d.phase, { look: d.weather.look, effects: d.weather.effects, flash: 0 });
    outdoor.update(1, 0.1);
    const rain = outdoor.scene.getObjectByName("weather-rain") as THREE.Mesh;
    expect(rain.material).toBe((standIn as THREE.Mesh).material);
    expect(rain.geometry).toBe((standIn as THREE.Mesh).geometry);
    // 정리하면 빗줄기도 버리고 등록도 지운다
    const disposed: unknown[] = [];
    rain.geometry.addEventListener("dispose", () => disposed.push(rain.geometry));
    (rain.material as THREE.Material).addEventListener("dispose", () => disposed.push(rain.material));
    outdoor.dispose();
    expect(disposed).toEqual([rain.geometry, rain.material]);
    expect(warmUpStandInsOf(outdoor.scene)).toEqual([]);
  });

  test("창밖: 대역만 내고 날씨 없이 정리해도 빗줄기를 버린다", () => {
    const outdoor = createOutdoor(0, 0);
    const [standIn] = warmUpStandInsOf(outdoor.scene);
    const disposed: unknown[] = [];
    (standIn as THREE.Mesh).geometry.addEventListener("dispose", () => disposed.push("geometry"));
    outdoor.dispose();
    expect(disposed).toEqual(["geometry"]);
  });
});

describe("방 창문 바닥 빛 모양 다시 쓰기", () => {
  const quad = (x: number) => ({
    positions: [x, 0, 1, x + 1, 0, 1, x + 1, 0, 2, x, 0, 1, x + 1, 0, 2, x, 0, 2],
    uvs: [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]
  });

  test("꼭짓점 수가 같으면 같은 모양·버퍼에 값만 덮어쓰고 다시 올리게 한다. 경계 구는 다시 잰다", () => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry());
    const first = quad(1);
    writeWindowLightGeometry(mesh, first.positions, first.uvs);
    const geometry = mesh.geometry;
    const position = geometry.getAttribute("position") as THREE.BufferAttribute;
    const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
    const positionArray = position.array;
    geometry.computeBoundingSphere();
    const { version: positionVersion } = position;
    const { version: uvVersion } = uv;
    const disposed = jest.fn();
    geometry.addEventListener("dispose", disposed);

    const next = quad(3);
    writeWindowLightGeometry(mesh, next.positions, next.uvs.map((v) => v * 0.5));
    expect(mesh.geometry).toBe(geometry);
    expect(geometry.getAttribute("position")).toBe(position);
    expect(position.array).toBe(positionArray);
    expect(Array.from(position.array)).toEqual(next.positions);
    expect(Array.from(uv.array)).toEqual(next.uvs.map((v) => v * 0.5));
    expect(position.version).toBe(positionVersion + 1);
    expect(uv.version).toBe(uvVersion + 1);
    expect(geometry.boundingSphere).toBeNull();
    expect(disposed).not.toHaveBeenCalled();
  });

  test("꼭짓점 수가 바뀌면 새 모양으로 바꾸고 앞 모양을 버린다(처음의 빈 모양 포함)", () => {
    const empty = new THREE.BufferGeometry();
    const mesh = new THREE.Mesh(empty);
    const emptyDisposed = jest.fn();
    empty.addEventListener("dispose", emptyDisposed);
    const one = quad(1);
    writeWindowLightGeometry(mesh, one.positions, one.uvs);
    expect(mesh.geometry).not.toBe(empty);
    expect(emptyDisposed).toHaveBeenCalledTimes(1);
    const six = mesh.geometry;
    const sixDisposed = jest.fn();
    six.addEventListener("dispose", sixDisposed);
    const two = { positions: [...quad(1).positions, ...quad(4).positions], uvs: [...one.uvs, ...one.uvs] };
    writeWindowLightGeometry(mesh, two.positions, two.uvs);
    expect(mesh.geometry).not.toBe(six);
    expect(sixDisposed).toHaveBeenCalledTimes(1);
    expect(mesh.geometry.getAttribute("position").count).toBe(12);
    expect(Array.from(mesh.geometry.getAttribute("position").array)).toEqual(two.positions);
  });
});

describe("1분 정기 갱신은 활성 속도로 올리지 않는다", () => {
  const at = (minutes: number, condition: WeatherCondition = "CLEAR", force?: { rainbow?: boolean; meteors?: boolean }) =>
    daylightAt(new Date(NOON.getTime() + minutes * 60_000), { condition, force });

  test("하루의 때·날씨·개발 화면 선택이 같은 1분 갱신은 열쇠가 같고, 하나라도 바뀌면 다르다", () => {
    const now = at(0);
    const nextMinute = at(1);
    expect(nextMinute.sun).not.toEqual(now.sun);
    expect(nextMinute.phase).toBe(now.phase);
    expect(daylightActivityKey(nextMinute)).toBe(daylightActivityKey(now));
    expect(daylightActivityKey(nextMinute, "now|live|00")).toBe(daylightActivityKey(now, "now|live|00"));
    // 날씨, 연출(무지개), 하루의 때, 개발 화면 선택
    expect(daylightActivityKey(at(1, "RAIN"))).not.toBe(daylightActivityKey(now));
    expect(daylightActivityKey(at(1, "CLEAR", { rainbow: true }))).not.toBe(daylightActivityKey(now));
    const evening = daylightAt(new Date(2026, 6, 1, 21, 30));
    expect(evening.phase).not.toBe(now.phase);
    expect(daylightActivityKey(evening)).not.toBe(daylightActivityKey(now));
    expect(daylightActivityKey(now, "13/7|live|00")).not.toBe(daylightActivityKey(now, "now|live|00"));
  });

  test("열쇠가 같은 넘어감은 바쁘지 않고, 열쇠가 바뀐 넘어감은 끝날 때까지 바쁘다", () => {
    const activity = createDaylightActivity();
    const state = createDaylightState(at(0));
    // 처음(mount)에 알려도 넘어갈 것이 없으면 바로 내린다
    activity.mark();
    expect(activity.busy(state)).toBe(false);
    // 1분 정기 갱신: 넘어가는 중이어도 바쁘지 않다(정지 속도 30FPS)
    state.target = at(1);
    expect(activity.busy(state)).toBe(false);
    state.shownTarget = state.target;
    state.progress = 0.2;
    expect(activity.busy(state)).toBe(false);
    state.progress = 1;
    // 날씨가 바뀜: 넘어감이 시작되기 전에는 기다리고, 넘어가는 동안 바쁘고, 끝나면 내린다
    state.target = at(2, "RAIN");
    activity.mark();
    expect(activity.busy(state)).toBe(false);
    state.shownTarget = state.target;
    state.progress = 0;
    expect(activity.busy(state)).toBe(true);
    // 넘어가는 중 1분 갱신이 와서 새로 넘어가도 끝날 때까지 바쁘다
    state.target = at(3, "RAIN");
    state.shownTarget = state.target;
    state.progress = 0.5;
    expect(activity.busy(state)).toBe(true);
    state.progress = 1;
    expect(activity.busy(state)).toBe(false);
    state.progress = 0.3;
    expect(activity.busy(state)).toBe(false);
  });
});

describe("프레임마다 새 객체를 만들지 않는 도우미", () => {
  test("rainMotion·meteorAt은 out을 주면 그 객체에 같은 값을 써서 돌려준다", () => {
    const out = { tilt: 0, speed: 0, length: 0, width: 0 };
    expect(rainMotion(0.7, out)).toBe(out);
    expect(out).toEqual(rainMotion(0.7));
    const path = { x: 0.1, y: 0.8, angle: Math.PI + 0.4, distance: 0.6, length: 0.32 };
    const head = { x: 0, y: 0, opacity: 0 };
    expect(meteorAt(path, 0.4, head)).toBe(head);
    expect(head).toEqual(meteorAt(path, 0.4));
  });

  test("MeteorShower.reset은 날던 것을 지우고 첫 별똥별까지 처음처럼 기다린다", () => {
    const spawn = () => ({ x: 0, y: 0, angle: 0, distance: 1, length: 0.3 });
    const used = new MeteorShower(2, spawn, () => 0.5);
    // 처음 기다림은 firstMeteorWait(0.5) = 16.25초
    used.update(16.3, true);
    used.update(0.1, true);
    expect(used.active).toBe(true);
    used.reset();
    expect(used.active).toBe(false);
    expect(used.meshes.every((m) => !m.visible)).toBe(true);
    const fresh = new MeteorShower(2, spawn, () => 0.5);
    for (const shower of [used, fresh]) shower.update(16.2, true);
    expect(used.active).toBe(fresh.active);
    for (const shower of [used, fresh]) shower.update(0.2, true);
    expect(used.active).toBe(true);
    expect(fresh.active).toBe(true);
    used.dispose();
    fresh.dispose();
  });
});
