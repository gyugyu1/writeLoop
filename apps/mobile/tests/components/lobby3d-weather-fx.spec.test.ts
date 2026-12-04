// 마을·창밖 날씨 그리기(lobby3d-weather, weather-fx, lobby3d-outdoor의 날씨, lobby3d-daylight의 번개) 테스트.
// three는 진짜(Node require), react-three-fiber는 쓰지 않는다(createVillageWeather·createOutdoor는 three만 쓴다).
import * as THREE from "three";
import { createDaylightState, stepLightning, transitionSeconds, WEATHER_TRANSITION_SECONDS } from "@/components/lobby3d/lobby3d-daylight";
import { createOutdoor } from "@/components/lobby3d/lobby3d-outdoor";
import { FOG_OFF, cloudShadowOpacity, createVillageWeather, villageFogRange } from "@/components/lobby3d/lobby3d-weather";
import { MeteorShower, ParticleLayer, meteorAt, rainMotion, wrapAround } from "@/components/lobby3d/weather-fx";
import { daylightAt } from "@/lib/lobby3d/daylight";
import { weatherLookOf, type WeatherCondition } from "@/lib/lobby3d/weather";
import { onLightningFlash, requestLightningFlash, resetLightningEventsForTest } from "@/lib/lobby3d/weather-events";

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

const NOON = new Date(2026, 6, 1, 12, 30);
const NIGHT = new Date(2026, 6, 1, 23, 0);

/** 마을 카메라처럼 42도로 내려다보는 카메라(보는 땅까지 약 30칸). */
function villageCamera() {
  const camera = new THREE.PerspectiveCamera(30, 0.5, 1, 200);
  const pitch = (42 * Math.PI) / 180;
  camera.position.set(20, 30 * Math.sin(pitch), 40 + 30 * Math.cos(pitch));
  camera.lookAt(20, 0, 40);
  camera.updateMatrixWorld(true);
  return camera;
}

/** 날씨로 하루의 때 상태를 만들고 넘어가기를 끝낸 것처럼 둔다. */
function settled(date: Date, condition: WeatherCondition, force?: { rainbow?: boolean; meteors?: boolean }) {
  const state = createDaylightState(daylightAt(date, { condition, force }));
  return state;
}

afterEach(() => resetLightningEventsForTest());

describe("알갱이(InstancedMesh 하나)", () => {
  test("양만큼만 보이고, 없으면 그리지 않는다", () => {
    const rain = new ParticleLayer("rain", 100, 1);
    const box = { cx: 0, cz: 0, y: 0, w: 10, h: 8, d: 10 };
    rain.update(1, box, 0);
    expect(rain.mesh.count).toBe(0);
    expect(rain.mesh.visible).toBe(false);
    rain.update(1, box, 0.5);
    expect(rain.mesh.count).toBe(50);
    expect(rain.mesh).toBeInstanceOf(THREE.InstancedMesh);
    // 모든 알갱이가 상자 안에 있다
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (let i = 0; i < rain.mesh.count; i += 1) {
      rain.mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      expect(p.x).toBeGreaterThanOrEqual(-5);
      expect(p.x).toBeLessThan(5);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(8);
      expect(p.z).toBeGreaterThanOrEqual(-5);
      expect(p.z).toBeLessThan(5);
    }
    rain.dispose();
  });

  test("폭우는 더 빠르고 굵고 기운다", () => {
    const light = rainMotion(0);
    const storm = rainMotion(1);
    expect(storm.speed).toBeGreaterThan(light.speed);
    expect(storm.width).toBeGreaterThan(light.width);
    expect(storm.tilt).toBeGreaterThan(light.tilt);
  });

  test("상자는 세계 격자에 고정된다(감싸기)", () => {
    expect(wrapAround(12, 0, 10)).toBeCloseTo(2);
    expect(wrapAround(-6, 0, 10)).toBeCloseTo(4);
    expect(wrapAround(3, 100, 10)).toBeCloseTo(103);
  });

  test("눈·꽃잎·낙엽도 움직이면 자리가 바뀐다", () => {
    for (const kind of ["snow", "petal", "leaf"] as const) {
      const layer = new ParticleLayer(kind, 10, 7, 0.7);
      const box = { cx: 0, cz: 0, y: 0, w: 10, h: 8, d: 10 };
      layer.update(0, box, 1);
      const a = new THREE.Matrix4();
      layer.mesh.getMatrixAt(0, a);
      layer.update(1.5, box, 1);
      const b = new THREE.Matrix4();
      layer.mesh.getMatrixAt(0, b);
      expect(a.equals(b)).toBe(false);
      layer.dispose();
    }
  });
});

describe("별똥별", () => {
  test("진행하며 가운데가 가장 밝고 끝나면 사라진다", () => {
    const path = { x: 0, y: 0, angle: Math.PI, distance: 1, length: 0.3 };
    expect(meteorAt(path, 0).opacity).toBeCloseTo(0);
    expect(meteorAt(path, 0.5).opacity).toBeCloseTo(1);
    expect(meteorAt(path, 1).x).toBeCloseTo(-1);
    const shower = new MeteorShower(2, () => path, () => 0.5);
    expect(shower.active).toBe(false);
    shower.launch();
    shower.update(0.1, false);
    expect(shower.active).toBe(true);
    expect(shower.meshes[0].visible).toBe(true);
    shower.update(1, false);
    expect(shower.active).toBe(false);
    // 켜 두면 기다렸다가 스스로 띄운다
    shower.update(2, true);
    expect(shower.active).toBe(true);
    shower.dispose();
  });
});

describe("마을 날씨", () => {
  test("안개: 맑으면 아주 멀고, 짙어도 라룹이(보는 땅) 앞은 맑다", () => {
    expect(villageFogRange(0, 30)).toEqual({ near: FOG_OFF, far: FOG_OFF + 1 });
    const thick = villageFogRange(1, 30);
    expect(thick.near).toBeGreaterThan(30 * 0.7);
    expect(thick.far).toBeLessThan(30 * 2.5);
    expect(villageFogRange(0.35, 30).near).toBeGreaterThan(thick.near);
  });

  test("구름 그림자: 맑은 날은 없고, 먹구름 낮이 가장 짙고 밤에는 옅다", () => {
    expect(cloudShadowOpacity(weatherLookOf("CLEAR").cloudCover, 0, 1.7)).toBe(0);
    const storm = cloudShadowOpacity(1, 1, 1.7);
    expect(storm).toBeGreaterThan(cloudShadowOpacity(0.6, 0.15, 1.7));
    expect(cloudShadowOpacity(1, 1, 0.1)).toBeLessThan(storm);
  });

  test("맑은 낮에는 움직이는 것이 없어 화면을 깨우지 않는다", () => {
    const fx = createVillageWeather();
    const fog = new THREE.Fog(0, FOG_OFF, FOG_OFF + 1);
    fx.update(settled(NOON, "CLEAR"), villageCamera(), 1 / 30, fog);
    expect(fx.animating()).toBe(false);
    expect(fog.near).toBe(FOG_OFF);
    const named = (name: string) => fx.group.getObjectByName(name)!;
    expect(named("weather-cloud-shadows").visible).toBe(false);
    expect(named("weather-rainbow").visible).toBe(false);
    expect(named("weather-night-band").visible).toBe(false);
    fx.dispose();
  });

  test.each([
    ["RAIN", "weather-rain"],
    ["THUNDERSTORM", "weather-rain"],
    ["SNOW", "weather-snow"]
  ] as const)("%s: 알갱이(%s)가 내리고, 안개가 당겨지고, 구름 그림자가 흐른다", (condition, layer) => {
    const fx = createVillageWeather();
    const fog = new THREE.Fog(0, FOG_OFF, FOG_OFF + 1);
    const weather = settled(NOON, condition);
    const camera = villageCamera();
    fx.update(weather, camera, 1 / 30, fog);
    expect(fx.animating()).toBe(false);
    const mesh = fx.group.getObjectByName(layer) as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshBasicMaterial>;
    const max = layer === "weather-snow" ? 420 : 640;
    const amount = layer === "weather-snow" ? weather.weather.snow : weather.weather.rain;
    expect(mesh.geometry.instanceCount).toBe(Math.round(max * amount));
    expect(mesh.material.side).toBe(THREE.FrontSide);
    expect(mesh).not.toBeInstanceOf(THREE.InstancedMesh);
    const seed = mesh.geometry.getAttribute("particleSeed") as THREE.InstancedBufferAttribute;
    expect(seed.count).toBe(max);
    const version = seed.version;
    const shader = { vertexShader: THREE.ShaderLib.basic.vertexShader, uniforms: {} as Record<string, THREE.IUniform> };
    mesh.material.onBeforeCompile(shader as Parameters<typeof mesh.material.onBeforeCompile>[0], {} as THREE.WebGLRenderer);
    expect(shader.vertexShader).toContain("particleSeed");
    const time = shader.uniforms.particleTime.value;
    const left = shader.uniforms.boxMin.value.x;
    camera.position.x += 3;
    camera.updateMatrixWorld(true);
    fx.update(weather, camera, 1 / 30, fog);
    expect(shader.uniforms.particleTime.value).toBeCloseTo(time + 1 / 30);
    expect(shader.uniforms.boxMin.value.x).toBeCloseTo(left + 3);
    expect(seed.version).toBe(version);
    expect(mesh.visible).toBe(true);
    expect(fog.near).toBeLessThan(FOG_OFF);
    const shadows = fx.group.getObjectByName("weather-cloud-shadows") as THREE.InstancedMesh;
    expect(shadows.visible).toBe(true);
    expect(shadows.count).toBeLessThan(9);
    expect(shadows.count).toBeGreaterThan(0);
    fx.update(settled(NOON, "CLEAR"), camera, 1 / 30, fog);
    expect(mesh.visible).toBe(false);
    expect(mesh.geometry.instanceCount).toBe(0);
    fx.clearFog(fog);
    expect(fog.near).toBe(FOG_OFF);
    fx.dispose();
  });

  test("안개 날씨: 안개가 가장 짙고 알갱이는 없다", () => {
    const fx = createVillageWeather();
    const fog = new THREE.Fog(0, FOG_OFF, FOG_OFF + 1);
    fx.update(settled(NOON, "FOG"), villageCamera(), 1 / 30, fog);
    expect(fx.animating()).toBe(false);
    const rainFog = new THREE.Fog(0, FOG_OFF, FOG_OFF + 1);
    fx.update(settled(NOON, "RAIN"), villageCamera(), 1 / 30, rainFog);
    expect(fog.far).toBeLessThan(rainFog.far);
    fx.dispose();
  });

  test("봄 맑은 낮은 벚꽃잎, 가을은 낙엽이 천천히 늘어난다", () => {
    const fx = createVillageWeather();
    const spring = createDaylightState(daylightAt(new Date(2026, 3, 10, 12, 30), { condition: "CLEAR" }));
    for (let i = 0; i < 40; i += 1) fx.update(spring, villageCamera(), 0.1, null);
    expect((fx.group.getObjectByName("weather-petal") as THREE.InstancedMesh).count).toBeGreaterThan(0);
    expect((fx.group.getObjectByName("weather-leaf") as THREE.InstancedMesh).count).toBe(0);
    expect(fx.animating()).toBe(false);
    fx.dispose();
  });

  test("맑은 밤은 하늘 띠·별이 보이고, 강제한 무지개가 서서히 나타난다", () => {
    const fx = createVillageWeather();
    const night = settled(NIGHT, "CLEAR", { rainbow: true });
    for (let i = 0; i < 40; i += 1) fx.update(night, villageCamera(), 0.1, null);
    expect(fx.group.getObjectByName("weather-night-band")!.visible).toBe(true);
    expect(fx.group.getObjectByName("weather-village-stars")!.visible).toBe(true);
    const rainbow = fx.group.getObjectByName("weather-rainbow") as THREE.Mesh;
    expect(rainbow.visible).toBe(true);
    expect((rainbow.material as THREE.MeshBasicMaterial).opacity).toBeGreaterThan(0.3);
    fx.dispose();
  });

  test("번개 섬광이면 환경광이 번쩍인다", () => {
    const fx = createVillageWeather();
    const state = settled(NOON, "THUNDERSTORM");
    state.flash = 1;
    fx.update(state, villageCamera(), 1 / 30, null);
    const light = fx.group.children.find((o) => o instanceof THREE.AmbientLight) as THREE.AmbientLight;
    expect(light.intensity).toBeGreaterThan(1);
    expect(fx.animating()).toBe(true);
    state.flash = 0;
    fx.update(state, villageCamera(), 1 / 30, null);
    expect(light.intensity).toBe(0);
    expect(fx.animating()).toBe(false);
    fx.dispose();
  });
});

describe("번개(lobby3d-daylight)", () => {
  test("폭우면 기다렸다가 번개를 치고 알린다. 맑으면 치지 않는다", () => {
    const heard: number[] = [];
    onLightningFlash((flash) => heard.push(flash.strength));
    const clear = settled(NOON, "CLEAR");
    for (let i = 0; i < 400; i += 1) stepLightning(clear, 0.1, () => 0);
    expect(heard).toHaveLength(0);
    const storm = settled(NOON, "THUNDERSTORM");
    storm.nextFlashIn = 0.05;
    expect(stepLightning(storm, 0.1, () => 0.5)).toBe(true);
    expect(heard).toHaveLength(1);
    stepLightning(storm, 0.05, () => 0.5);
    expect(storm.flash).toBeGreaterThan(0.5);
    for (let i = 0; i < 20; i += 1) stepLightning(storm, 0.1, () => 0.5);
    expect(storm.flash).toBe(0);
  });

  test("개발 화면의 '번개 지금'은 맑은 날에도 한 번 친다", () => {
    const heard: boolean[] = [];
    onLightningFlash((flash) => heard.push(flash.forced));
    const clear = settled(NOON, "CLEAR");
    requestLightningFlash();
    expect(stepLightning(clear, 0.016)).toBe(true);
    expect(heard).toEqual([true]);
    expect(stepLightning(clear, 0.016)).toBe(false);
  });

  test("날씨가 바뀌면 더 천천히 넘어간다", () => {
    expect(transitionSeconds(daylightAt(NOON), daylightAt(NOON, { condition: "RAIN" }))).toBe(WEATHER_TRANSITION_SECONDS);
    expect(transitionSeconds(daylightAt(NOON), daylightAt(NIGHT))).toBeLessThan(WEATHER_TRANSITION_SECONDS);
  });
});

describe("창밖 날씨", () => {
  const effectsOf = (date: Date, condition: WeatherCondition, force?: { rainbow?: boolean; meteors?: boolean }) =>
    daylightAt(date, { condition, force }).weather;

  test("날씨를 주지 않거나 맑은 낮이면 날씨 물체를 짓지 않는다(예전 장면 그대로)", () => {
    const outdoor = createOutdoor(0, 0);
    const before = outdoor.scene.children.length;
    const d = daylightAt(NOON);
    outdoor.setDaylight(d.ambience, d.season, d.phase);
    outdoor.setDaylight(d.ambience, d.season, d.phase, { look: d.weather.look, effects: d.weather.effects, flash: 0 });
    outdoor.update(1, 0.1);
    expect(outdoor.scene.children.length).toBe(before);
    expect(outdoor.scene.getObjectByName("outdoor-weather")).toBeUndefined();
    outdoor.dispose();
  });

  test("비: 구름이 늘고 어두워지며 빗줄기가 내리고 안개가 당겨진다", () => {
    const outdoor = createOutdoor(0, 0);
    const fog = outdoor.scene.fog as THREE.Fog;
    const farBefore = fog.far;
    const d = daylightAt(NOON, { condition: "RAIN" });
    const w = effectsOf(NOON, "RAIN");
    outdoor.setDaylight(d.ambience, d.season, d.phase, { look: w.look, effects: w.effects, flash: 0 });
    outdoor.update(1, 0.1);
    const layer = outdoor.scene.getObjectByName("outdoor-weather")!;
    expect(layer).toBeDefined();
    const rain = layer.getObjectByName("weather-rain") as THREE.InstancedMesh;
    expect(rain.count).toBeGreaterThan(0);
    expect(fog.far).toBeLessThan(farBefore);
    const extraClouds = layer.children.filter((o) => o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && o.name === "" && o.visible);
    expect(extraClouds.length).toBeGreaterThan(0);
    outdoor.dispose();
  });

  test("무지개가 서서히 나타나고, 번개면 하늘이 밝아진다", () => {
    const outdoor = createOutdoor(0, 0);
    const d = daylightAt(NOON, { condition: "CLEAR", force: { rainbow: true } });
    // 창밖은 한 번에 0.1초까지만 진행한다(긴 dt를 줘도 건너뛰지 않는다)
    for (let i = 0; i < 60; i += 1) {
      outdoor.setDaylight(d.ambience, d.season, d.phase, { look: d.weather.look, effects: d.weather.effects, flash: 0 });
      outdoor.update(i * 0.5, 0.5);
    }
    const rainbow = outdoor.scene.getObjectByName("outdoor-rainbow") as THREE.Mesh;
    expect(rainbow.visible).toBe(true);
    expect((rainbow.material as THREE.MeshBasicMaterial).opacity).toBeGreaterThan(0.3);
    const hemi = outdoor.scene.children.find((o) => o instanceof THREE.HemisphereLight) as THREE.HemisphereLight;
    const calm = hemi.intensity;
    outdoor.setDaylight(d.ambience, d.season, d.phase, { look: d.weather.look, effects: d.weather.effects, flash: 1 });
    expect(hemi.intensity).toBeGreaterThan(calm);
    outdoor.dispose();
  });
});
