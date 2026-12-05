// 마을·창밖 날씨 그리기(lobby3d-weather, weather-fx, lobby3d-outdoor의 날씨, lobby3d-daylight의 번개) 테스트.
// three는 진짜(Node require), react-three-fiber는 쓰지 않는다(createVillageWeather·createOutdoor는 three만 쓴다).
import * as THREE from "three";
import { createDaylightState, stepLightning, transitionSeconds, WEATHER_TRANSITION_SECONDS } from "@/components/lobby3d/lobby3d-daylight";
import { createOutdoor } from "@/components/lobby3d/lobby3d-outdoor";
import {
  FOG_OFF,
  SKY_CLOUD_OPACITY,
  cloudShadowOpacity,
  createVillageWeather,
  skyCloudNightFade,
  skyCloudOpacityAt,
  villageFogRange
} from "@/components/lobby3d/lobby3d-weather";
import { MeteorShower, ParticleLayer, firstMeteorWait, meteorAt, nextMeteorDelay, rainMotion, wrapAround } from "@/components/lobby3d/weather-fx";
import { daylightAt } from "@/lib/lobby3d/daylight";
import { SKY_STARS, STAR_HORIZON_GAP, skyStarBrightness, skyStars } from "@/lib/lobby3d/sky-dome";
import { CLOUD_FRAGMENT, CLOUD_VERTEX } from "@/components/lobby3d/sky-dome-fx";
import { weatherLookOf, type WeatherCondition } from "@/lib/lobby3d/weather";
import { horizonDepth, horizonScreenY, setWorldCurve } from "@/lib/lobby3d/world-curve";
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

/** 마을 야외 카메라(VILLAGE_VIEW: 18도로 낮게 내려다보고 시야각 38도)라 화면 위쪽에 하늘이 보인다. */
function skyCamera() {
  const camera = new THREE.PerspectiveCamera(38, 390 / 844, 1, 200);
  camera.position.set(20, 9.1, 40 + 28.1);
  camera.lookAt(20, 0, 40);
  camera.updateMatrixWorld(true);
  return camera;
}

/** 날씨로 하루의 때 상태를 만들고 넘어가기를 끝낸 것처럼 둔다. */
function settled(date: Date, condition: WeatherCondition, force?: { rainbow?: boolean; meteors?: boolean }) {
  const state = createDaylightState(daylightAt(date, { condition, force }));
  return state;
}

afterEach(() => {
  resetLightningEventsForTest();
  setWorldCurve(false, 0, 0);
});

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
    // 켜 두면 정말 가끔(처음은 10~22.5초, 그 뒤 20~45초마다) 스스로 띄운다
    shower.update(2, true);
    expect(shower.active).toBe(false);
    shower.update(15, true);
    expect(shower.active).toBe(true);
    shower.dispose();
  });

  test("간격은 20~45초, 처음은 그 절반쯤이고, 별똥별마다 0.7~1.2초 동안 페이드 인·아웃하며 난다", () => {
    expect(nextMeteorDelay(0)).toBe(20);
    expect(nextMeteorDelay(1)).toBe(45);
    expect(firstMeteorWait(0)).toBe(10);
    // 60분 동안 켜 두면 80~180번쯤(1분에 1.3~3번) 떨어진다
    let launched = 0;
    let wasActive = false;
    let k = 0;
    const rnd = () => {
      k = (k * 9301 + 49297) % 233280;
      return k / 233280;
    };
    const shower = new MeteorShower(2, () => ({ x: 0, y: 0, angle: Math.PI, distance: 1, length: 0.3, seconds: 1 }), rnd);
    for (let i = 0; i < 3600 * 10; i += 1) {
      shower.update(0.1, true);
      if (shower.active && !wasActive) launched += 1;
      wasActive = shower.active;
    }
    expect(launched).toBeGreaterThan(80);
    expect(launched).toBeLessThan(180);
    // 1초짜리 길: 0.5초에 가장 밝고 1초 뒤 사라진다
    const one = new MeteorShower(1, () => ({ x: 0, y: 0, angle: Math.PI, distance: 1, length: 0.3, seconds: 1.2 }), () => 0.5);
    one.launch();
    one.update(0.6, false);
    expect((one.meshes[0].material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(1, 5);
    one.update(0.59, false);
    expect(one.active).toBe(true);
    one.update(0.02, false);
    expect(one.active).toBe(false);
    shower.dispose();
    one.dispose();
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
    const mesh = fx.group.getObjectByName(layer) as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
    const max = layer === "weather-snow" ? 900 : 1000;
    const amount = layer === "weather-snow" ? weather.weather.snow : weather.weather.rain;
    expect(mesh.geometry.instanceCount).toBe(Math.round(max * amount));
    expect(mesh.material).toBeInstanceOf(THREE.ShaderMaterial);
    expect(mesh.material.side).toBe(THREE.FrontSide);
    expect(mesh).not.toBeInstanceOf(THREE.InstancedMesh);
    const seed = mesh.geometry.getAttribute("particleSeed") as THREE.InstancedBufferAttribute;
    expect(seed.count).toBe(max);
    const version = seed.version;
    expect(mesh.material.vertexShader).toContain("particleSeed");
    const uniforms = mesh.material.uniforms;
    const clock = uniforms.particleClock.value;
    const left = uniforms.boxMin.value.x;
    camera.position.x += 3;
    camera.updateMatrixWorld(true);
    fx.update(weather, camera, 1 / 30, fog);
    expect(uniforms.particleClock.value).toBeGreaterThan(clock);
    expect(uniforms.boxMin.value.x).toBeCloseTo(left + 3);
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

  test("둥근 지평선이 켜진 마을에서는 맑은 낮에도 먼 땅에 지평선 대기가 끼어, 안개 먼 끝이 지평선 깊이다", () => {
    const fx = createVillageWeather();
    const camera = villageCamera();
    setWorldCurve(true, 20, 40);
    const fog = new THREE.Fog(0, FOG_OFF, FOG_OFF + 1);
    fx.update(settled(NOON, "CLEAR"), camera, 1 / 30, fog);
    const look = new THREE.Vector3();
    camera.getWorldDirection(look).add(camera.position);
    expect(fog.far).toBeCloseTo(horizonDepth(camera.position, look), 6);
    expect(fog.near).toBeGreaterThan(30 * 2);
    expect(fog.near).toBeLessThan(fog.far);
    expect(fog.color.getHex()).toBe(new THREE.Color(settled(NOON, "CLEAR").ambience.skyHorizon).getHex());
    setWorldCurve(false, 0, 0);
    fx.update(settled(NOON, "CLEAR"), camera, 1 / 30, fog);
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

  // 2026-12-05 사용자 요청으로 바뀌었다: 밤에는 구름 대신 별이 보인다(전에는 별을 그리지 않았다)
  test("맑은 밤은 하늘 띠와 별이 보이고 하늘 구름은 걷히며, 강제한 무지개가 서서히 나타난다", () => {
    const fx = createVillageWeather();
    const night = settled(NIGHT, "CLEAR", { rainbow: true });
    for (let i = 0; i < 40; i += 1) fx.update(night, skyCamera(), 0.1, null);
    expect(fx.group.getObjectByName("weather-night-band")!.visible).toBe(true);
    const stars = fx.group.getObjectByName("weather-night-stars") as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(stars).toBeInstanceOf(THREE.Points);
    expect(stars.visible).toBe(true);
    expect(stars.material.uniforms.uOpacity.value).toBeGreaterThan(0.9);
    expect(stars.geometry.attributes.position.count).toBe(SKY_STARS.count);
    expect(fx.group.getObjectByName("weather-moon")!.visible).toBe(true);
    expect(fx.group.getObjectByName("weather-sun")!.visible).toBe(false);
    expect(fx.group.getObjectByName("weather-sky-clouds")!.visible).toBe(false);
    const rainbow = fx.group.getObjectByName("weather-rainbow") as THREE.Mesh;
    expect(rainbow.visible).toBe(true);
    expect((rainbow.material as THREE.MeshBasicMaterial).opacity).toBeGreaterThan(0.3);
    fx.dispose();
  });

  test("별은 지평선 위 하늘에만 보이고(지평선 쪽은 흐리다) 잔별·중간 별·밝은 별로 크기·밝기가 다르며 은은히 반짝인다", () => {
    const fx = createVillageWeather();
    const camera = skyCamera();
    setWorldCurve(true, 20, 40);
    const night = settled(NIGHT, "CLEAR");
    for (let i = 0; i < 40; i += 1) fx.update(night, camera, 0.1, null);
    const stars = fx.group.getObjectByName("weather-night-stars") as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const look = new THREE.Vector3();
    camera.getWorldDirection(look).add(camera.position);
    const horizon = horizonScreenY(camera.position, look, camera.fov);
    expect(stars.material.uniforms.uHorizon.value).toBeCloseTo(horizon, 9);
    // 셰이더와 같은 식: 지평선(틈 포함) 아래는 0, 지평선 쪽은 흐리고 위로 갈수록 밝다
    const star = { bright: 1, speed: 1, phase: -Math.PI / 2 };
    expect(skyStarBrightness(star, horizon, horizon, 0)).toBe(0);
    expect(skyStarBrightness(star, horizon + STAR_HORIZON_GAP, horizon, 0)).toBe(0);
    expect(skyStarBrightness(star, horizon + 0.1, horizon, 0)).toBeLessThan(skyStarBrightness(star, horizon + 0.3, horizon, 0));
    // 크기·밝기 층
    const seeds = skyStars();
    expect(seeds).toEqual(skyStars());
    const sizes = new Set(seeds.map((s) => s.size.toFixed(3)));
    expect(sizes.size).toBeGreaterThan(100);
    expect(Math.max(...seeds.map((s) => s.bright))).toBeGreaterThan(Math.min(...seeds.map((s) => s.bright)) * 3);
    // 반짝임은 시간에 따라 달라진다(셰이더 시간 유니폼이 흐른다)
    const t0 = stars.material.uniforms.uTime.value;
    fx.update(night, camera, 0.1, null);
    expect(stars.material.uniforms.uTime.value).toBeGreaterThan(t0);
    const changed = seeds.filter((s) => Math.abs(skyStarBrightness(s, 0.9, horizon, 0) - skyStarBrightness(s, 0.9, horizon, 1)) > 0.01).length;
    expect(changed).toBeGreaterThan(seeds.length / 3);
    setWorldCurve(false, 0, 0);
    fx.dispose();
  });

  test("낮·흐린 밤·비 오는 밤·안개 밤에는 별이 없고, 구름 조금인 밤은 맑은 밤보다 흐리다", () => {
    const starsAfter = (date: Date, condition: WeatherCondition) => {
      const fx = createVillageWeather();
      const state = settled(date, condition);
      for (let i = 0; i < 40; i += 1) fx.update(state, skyCamera(), 0.1, null);
      const stars = fx.group.getObjectByName("weather-night-stars") as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
      const out = { visible: stars.visible, opacity: stars.material.uniforms.uOpacity.value as number };
      fx.dispose();
      return out;
    };
    expect(starsAfter(NOON, "CLEAR").visible).toBe(false);
    for (const condition of ["OVERCAST", "RAIN", "SNOW", "FOG", "THUNDERSTORM"] as const) expect({ condition, visible: starsAfter(NIGHT, condition).visible }).toEqual({ condition, visible: false });
    const partly = starsAfter(NIGHT, "PARTLY_CLOUDY");
    expect(partly.visible).toBe(true);
    expect(partly.opacity).toBeLessThan(starsAfter(NIGHT, "CLEAR").opacity * 0.7);
  });

  test("하늘 구름: 맑은·구름 조금인 밤은 걷히고, 하늘을 덮은 밤(흐림·비·눈)은 뿌옇지 않은 어두운 밤구름 덩어리다. 저녁에서 밤으로 부드럽게 바뀐다", () => {
    const cloudsAfter = (date: Date, condition: WeatherCondition) => {
      const fx = createVillageWeather();
      const state = settled(date, condition);
      fx.update(state, skyCamera(), 0.1, null);
      const clouds = fx.group.getObjectByName("weather-sky-clouds") as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
      const u = clouds.material.uniforms;
      const out = { visible: clouds.visible, opacity: u.uOpacity.value as number, lit: (u.uLit.value as THREE.Color).clone(), shade: (u.uShade.value as THREE.Color).clone(), sky: new THREE.Color(state.ambience.skyMid) };
      fx.dispose();
      return out;
    };
    const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    expect(cloudsAfter(NIGHT, "CLEAR").visible).toBe(false);
    expect(cloudsAfter(NOON, "CLEAR").visible).toBe(true);
    expect(cloudsAfter(NIGHT, "PARTLY_CLOUDY").visible).toBe(false);
    const dayOvercast = cloudsAfter(NOON, "OVERCAST");
    expect(dayOvercast.visible).toBe(true);
    expect(dayOvercast.opacity).toBeGreaterThan(0.9);
    for (const condition of ["OVERCAST", "RAIN", "SNOW"] as const) {
      const night = cloudsAfter(NIGHT, condition);
      // 연기처럼 옅게 깔지 않고 또렷한 덩어리(불투명도 높음)이되, 색은 밤하늘에 잠긴 어두운 빛이다
      expect({ condition, solid: night.opacity > 0.8 }).toEqual({ condition, solid: true });
      expect({ condition, dark: lum(night.lit) < lum(night.sky) + 0.12 }).toEqual({ condition, dark: true });
      expect({ condition, shaded: lum(night.shade) < lum(night.lit) }).toEqual({ condition, shaded: true });
    }
    expect(skyCloudNightFade(0)).toBe(0);
    expect(skyCloudNightFade(0.05)).toBe(0);
    expect(skyCloudNightFade(1)).toBe(1);
    let last = Infinity;
    for (let n = 0; n <= 1.0001; n += 0.05) {
      const v = skyCloudOpacityAt(0.6, n);
      expect(v).toBeLessThanOrEqual(last + 1e-9);
      last = v;
    }
    expect(skyCloudOpacityAt(0.6, 1)).toBe(0);
    expect(skyCloudOpacityAt(1, 0)).toBe(SKY_CLOUD_OPACITY);
  });

  test("하늘 구름층: 한 장(그리기 1번)의 셰이더 구름이고, 맑은 낮은 드문 흰 뭉게구름(옅은 회청 그늘·햇빛 가장자리), 흐린 낮은 하늘을 덮은 회색 구름층(짙은 회청 그늘)이다", () => {
    const clouds = (date: Date, condition: WeatherCondition) => {
      const fx = createVillageWeather();
      const state = settled(date, condition);
      fx.update(state, skyCamera(), 0.1, null);
      const mesh = fx.group.getObjectByName("weather-sky-clouds") as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
      const u = mesh.material.uniforms;
      const out = {
        mesh,
        coverage: u.uCoverage.value as number,
        scale: u.uScale.value as number,
        sunLight: u.uSunLight.value as number,
        wind: (u.uWind.value as THREE.Vector2).clone(),
        sunDir: (u.uSunDir.value as THREE.Vector2).clone(),
        horizon: u.uHorizon.value as number,
        lit: (u.uLit.value as THREE.Color).clone(),
        shade: (u.uShade.value as THREE.Color).clone(),
        haze: (u.uHaze.value as THREE.Color).clone(),
        skyHorizon: new THREE.Color(state.ambience.skyHorizon)
      };
      fx.dispose();
      return out;
    };
    const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    const clear = clouds(NOON, "CLEAR");
    const partly = clouds(NOON, "PARTLY_CLOUDY");
    const overcast = clouds(NOON, "OVERCAST");
    const rain = clouds(NOON, "RAIN");
    // 판을 수십 장 겹치지 않는 껍질 한 장(인스턴스 없음)
    expect(clear.mesh).not.toBeInstanceOf(THREE.InstancedMesh);
    expect(clear.mesh.material.transparent).toBe(true);
    expect(clear.coverage).toBeLessThan(partly.coverage);
    expect(partly.coverage).toBeLessThan(overcast.coverage);
    expect(overcast.coverage).toBe(1);
    expect(rain.coverage).toBe(1);
    expect(overcast.scale).toBeLessThan(clear.scale);
    // 빛깔: 맑은 낮 흰 구름·옅은 회청 그늘, 흐린 낮 회색·짙은 회청 그늘
    expect(lum(clear.lit)).toBeGreaterThan(0.9);
    expect(lum(clear.shade)).toBeLessThan(lum(clear.lit));
    expect(lum(overcast.lit)).toBeLessThan(lum(clear.lit) - 0.15);
    expect(lum(overcast.shade)).toBeLessThan(lum(clear.shade) - 0.2);
    expect(overcast.shade.b).toBeGreaterThanOrEqual(overcast.shade.r);
    // 햇빛 하이라이트는 맑은 낮에 또렷하고 흐린 낮에 약하다. 지평선 대기는 하늘 지평선 빛이다
    expect(clear.sunLight).toBeGreaterThan(0.8);
    expect(overcast.sunLight).toBeLessThan(clear.sunLight * 0.75);
    expect(clear.haze.getHex()).toBe(clear.skyHorizon.getHex());
    expect(Math.hypot(clear.sunDir.x, clear.sunDir.y)).toBeCloseTo(1, 6);
    expect(Number.isFinite(clear.horizon)).toBe(true);
    // 밤 하늘을 덮은 구름층은 햇빛 하이라이트가 없다
    expect(clouds(NIGHT, "OVERCAST").sunLight).toBe(0);
  });

  test("하늘 구름층 셰이더는 GLSL ES 1.0으로 짝이 맞다: 쓰는 유니폼이 재질에 다 있고, 정점·조각 varying이 같으며, 괄호가 맞고, 정수 리터럴·비어 있는 치환값이 없다", () => {
    const fx = createVillageWeather();
    const mesh = fx.group.getObjectByName("weather-sky-clouds") as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const material = mesh.material;
    expect(material.vertexShader).toBe(CLOUD_VERTEX);
    expect(material.fragmentShader).toBe(CLOUD_FRAGMENT);
    const declared = (src: string, kind: "uniform" | "varying") => [...src.matchAll(new RegExp(`^${kind}\\s+\\w+\\s+(\\w+)\\s*;`, "gm"))].map((m) => m[1]).sort();
    const uniforms = declared(CLOUD_FRAGMENT, "uniform");
    expect(uniforms.length).toBeGreaterThan(8);
    expect(uniforms).toEqual(Object.keys(material.uniforms).sort());
    expect(declared(CLOUD_VERTEX, "varying")).toEqual(declared(CLOUD_FRAGMENT, "varying"));
    for (const src of [CLOUD_VERTEX, CLOUD_FRAGMENT]) {
      expect(src).not.toMatch(/undefined|NaN|Infinity|\$\{/);
      expect(src.split("{").length).toBe(src.split("}").length);
      expect(src.split("(").length).toBe(src.split(")").length);
      expect(src).toMatch(/void main\(\) \{/);
      // 반복문 없이 옥타브를 펼쳤고(상수 반복 제약), 텍스처를 읽지 않는다
      expect(src).not.toMatch(/\bfor\s*\(|\bwhile\b|texture/);
      // GLSL ES 1.0은 정수를 실수로 바꾸지 않는다: 실수 식에 정수 리터럴이 없다
      const code = src.replace(/\/\/.*$/gm, "");
      expect(code.match(/(?<![\w.])\d+(?![\w.])/g)).toBeNull();
    }
    expect(CLOUD_FRAGMENT).toMatch(/gl_FragColor = vec4\( col, alpha \);/);
    // 함수는 쓰기 전에 정의된다
    const defined = [...CLOUD_FRAGMENT.matchAll(/^(?:float|vec2|vec3)\s+(\w+)\s*\(/gm)].map((m) => ({ name: m[1], at: m.index ?? 0 }));
    expect(defined.map((d) => d.name)).toEqual(["cloudHash", "cloudNoise", "cloudOctave", "cloudWarp", "cloudLow", "cloudHigh"]);
    for (const { name, at } of defined) expect({ name, usedBefore: CLOUD_FRAGMENT.slice(0, at).includes(`${name}(`) }).toEqual({ name, usedBefore: false });
    fx.dispose();
  });

  test("밤 정도(ambience.night)는 날씨와 상관없고, 별이 보이는 정도(stars)는 흐린 날씨에 0이다", () => {
    const clear = daylightAt(NIGHT, { condition: "CLEAR" }).ambience;
    const rain = daylightAt(NIGHT, { condition: "RAIN" }).ambience;
    expect(clear.night).toBe(1);
    expect(rain.night).toBe(1);
    expect(rain.stars).toBe(0);
    expect(daylightAt(NOON, { condition: "CLEAR" }).ambience.night).toBe(0);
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

describe("하루의 때 8단계 마을 분위기", () => {
  const DAWN = new Date(2026, 2, 20, 6, 20);
  const MORNING_LATE = new Date(2026, 2, 20, 8, 20);
  const SUNSET = new Date(2026, 2, 20, 18, 10);
  const WINTER_DAWN = new Date(2026, 11, 21, 7, 40);

  test("물안개: 맑은 여명에는 옅은 안개가 드리우고(FOG_OFF보다 가깝다), 한낮에는 걷힌다. 날씨 안개보다는 옅다", () => {
    const fx = createVillageWeather();
    for (const date of [DAWN, WINTER_DAWN]) {
      const fog = new THREE.Fog(0, FOG_OFF, FOG_OFF + 1);
      fx.update(settled(date, "CLEAR"), villageCamera(), 1 / 30, fog);
      expect(fog.near).toBeLessThan(FOG_OFF);
      const fogDay = new THREE.Fog(0, FOG_OFF, FOG_OFF + 1);
      fx.update(settled(date, "FOG"), villageCamera(), 1 / 30, fogDay);
      expect(fogDay.far).toBeLessThan(fog.far);
    }
    // 아침이 깊어질수록 옅어진다(먼 끝이 멀어진다)
    const early = new THREE.Fog(0, FOG_OFF, FOG_OFF + 1);
    fx.update(settled(DAWN, "CLEAR"), villageCamera(), 1 / 30, early);
    const late = new THREE.Fog(0, FOG_OFF, FOG_OFF + 1);
    fx.update(settled(MORNING_LATE, "CLEAR"), villageCamera(), 1 / 30, late);
    expect(late.far).toBeGreaterThan(early.far);
    const noon = new THREE.Fog(0, FOG_OFF, FOG_OFF + 1);
    fx.update(settled(NOON, "CLEAR"), villageCamera(), 1 / 30, noon);
    expect(noon.near).toBe(FOG_OFF);
    fx.dispose();
  });

  test("옅은 안개는 0으로 끊김 없이 걷힌다(짙기가 줄면 거리가 늘 멀어지고 FOG_OFF를 넘지 않는다)", () => {
    let previous = villageFogRange(0.4, 30);
    for (let fog = 0.39; fog >= 0; fog -= 0.01) {
      const range = villageFogRange(fog, 30);
      expect(range.near).toBeGreaterThanOrEqual(previous.near);
      expect(range.far).toBeGreaterThanOrEqual(previous.far - 1e-9);
      expect(range.far).toBeLessThanOrEqual(FOG_OFF + 1);
      previous = range;
    }
    // 끊기기 직전(0.011)에도 안개가 보는 땅의 3배 거리 밖에 있다
    expect(villageFogRange(0.011, 30).near).toBeGreaterThan(30 * 3);
  });

  test("하늘 띠: 석양에는 위 색 → 가운데 색 그라데이션이 은은하게(0.42 이하) 보인다. 한낮에는 없다", () => {
    const fx = createVillageWeather();
    const state = settled(SUNSET, "CLEAR");
    for (let i = 0; i < 40; i += 1) fx.update(state, villageCamera(), 0.1, null);
    const band = fx.group.getObjectByName("weather-night-band") as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    expect(band.visible).toBe(true);
    expect(band.material.opacity).toBeGreaterThan(0.1);
    expect(band.material.opacity).toBeLessThanOrEqual(0.42);
    const colors = band.geometry.getAttribute("color");
    const top = new THREE.Color(state.ambience.skyTop);
    const mid = new THREE.Color(state.ambience.skyMid);
    // 위 끝 꼭짓점은 하늘 위 색, 아래 끝은 가운데 색에 가깝다
    const ys = Array.from({ length: colors.count }, (_, i) => band.geometry.getAttribute("position").getY(i));
    const topIndex = ys.indexOf(Math.max(...ys));
    const bottomIndex = ys.indexOf(Math.min(...ys));
    expect(colors.getX(topIndex)).toBeCloseTo(top.r, 2);
    expect(colors.getX(bottomIndex)).toBeCloseTo(mid.r, 2);
    // 셰이더는 그대로(꼭짓점 색만 바뀐다), 같은 색이면 다시 올리지 않는다
    const version = (colors as THREE.BufferAttribute).version;
    fx.update(state, villageCamera(), 0.1, null);
    expect((colors as THREE.BufferAttribute).version).toBe(version);
    fx.dispose();
  });

  test("창밖: 맑은 여명은 물안개로 원경 안개가 당겨지고, 석양 구름은 주황·분홍으로 물든다", () => {
    const outdoor = createOutdoor(0, 0);
    const fog = outdoor.scene.fog as THREE.Fog;
    const noon = daylightAt(NOON);
    outdoor.setDaylight(noon.ambience, noon.season, noon.phase, { look: noon.weather.look, effects: noon.weather.effects, flash: 0 });
    const clearFar = fog.far;
    const dawn = daylightAt(DAWN);
    outdoor.setDaylight(dawn.ambience, dawn.season, dawn.phase, { look: dawn.weather.look, effects: dawn.weather.effects, flash: 0 });
    expect(fog.far).toBeLessThan(clearFar);
    // 날씨를 주지 않아도 물안개는 반영한다
    outdoor.setDaylight(dawn.ambience, dawn.season, dawn.phase);
    expect(fog.far).toBeLessThan(clearFar);
    const sunset = daylightAt(SUNSET);
    outdoor.setDaylight(sunset.ambience, sunset.season, sunset.phase, { look: sunset.weather.look, effects: sunset.weather.effects, flash: 0 });
    expect(fog.far).toBe(clearFar);
    const cloud = outdoor.scene.getObjectsByProperty("type", "Mesh").find((o) => (o as THREE.Mesh).material instanceof THREE.MeshLambertMaterial && ((o as THREE.Mesh).material as THREE.MeshLambertMaterial).emissive.getHex() !== 0) as THREE.Mesh | undefined;
    expect(cloud).toBeDefined();
    const material = cloud!.material as THREE.MeshLambertMaterial;
    expect(material.emissive.r).toBeGreaterThan(material.emissive.b);
    outdoor.dispose();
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
    // 창밖 빗줄기도 마을과 같은 GPU 알갱이(인스턴스 도형 + 씨앗 속성)다. 보일 개수는 260개 × 비의 양
    const rain = layer.getObjectByName("weather-rain") as THREE.Mesh<THREE.InstancedBufferGeometry>;
    expect(rain).not.toBeInstanceOf(THREE.InstancedMesh);
    expect(rain.geometry.instanceCount).toBe(Math.round(260 * w.look.rain));
    expect(rain.geometry.instanceCount).toBeGreaterThan(0);
    expect(rain.visible).toBe(true);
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
