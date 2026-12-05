// 마을·창밖 비가 기계적으로 일정해 보이지 않는지(빗방울마다 다른 빠르기·길이·굵기, 회차마다 새 자리, 바람 결, 땅 튐, 빛 맞춤) 확인한다.
// 셰이더 식은 같은 계산을 하는 JS(rainDropState·rainSlope)로 본다(Jest에는 GL이 없다).
import * as THREE from "three";
import { createDaylightState } from "@/components/lobby3d/lobby3d-daylight";
import { PRECIPITATION_TOP, createVillageWeather } from "@/components/lobby3d/lobby3d-weather";
import { SEA_FRAGMENT } from "@/components/lobby3d/village-shore";
import { daylightAt } from "@/lib/lobby3d/daylight";
import {
  PRECIPITATION_PERIOD,
  RAIN_FRAGMENT_SHADER,
  RAIN_SPEED_RANGE,
  RAIN_SPLASH_CHANCE,
  RAIN_VERTEX_SHADER,
  createVillagePrecipitation,
  rainDropState,
  rainDropTraits,
  rainHash,
  rainSlope,
  type PrecipitationUniformValues
} from "@/lib/lobby3d/weather-fx";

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

type Seed = [number, number, number, number];

/** 고정 씨앗의 의사 난수(테스트마다 같은 값). */
function seeds(count: number, start = 1): Seed[] {
  let s = start;
  const next = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  return Array.from({ length: count }, () => [next(), next(), next(), next()]);
}

function uniforms(clock = 0, tilt = 0.1): PrecipitationUniformValues {
  return {
    particleClock: clock,
    boxMin: new THREE.Vector3(-10, 0, -30),
    boxSize: new THREE.Vector3(22, PRECIPITATION_TOP, 60),
    rainMotion: new THREE.Vector4(tilt, 20, 1, 1)
  };
}

const range = (values: number[]) => Math.max(...values) - Math.min(...values);

describe("비: 빗방울마다 다르다", () => {
  const drops = seeds(400);

  test("낙하 빠르기·줄기 길이·굵기·밝기가 빗방울마다 넓게 다르고, 큰 방울이 더 빠르다", () => {
    const states = drops.map((seed) => rainDropState(seed, uniforms(3)));
    const speeds = states.map((s) => s.speedFactor);
    expect(Math.min(...speeds)).toBeGreaterThanOrEqual(RAIN_SPEED_RANGE.min);
    expect(Math.max(...speeds)).toBeLessThanOrEqual(RAIN_SPEED_RANGE.max);
    // 예전(0.85~1.15, 폭 0.3)보다 넓고, 한쪽으로 몰리지 않는다
    expect(range(speeds)).toBeGreaterThan(0.33);
    expect(range(states.map((s) => s.lengthFactor))).toBeGreaterThan(0.7);
    expect(range(states.map((s) => s.widthFactor))).toBeGreaterThan(0.45);
    expect(range(states.map((s) => s.pick))).toBeGreaterThan(0.8);
    // 작은 방울이 많다(크기 = w^1.5): 크기 0.5 아래가 절반보다 많다
    expect(states.filter((s) => s.size < 0.5).length).toBeGreaterThan(drops.length * 0.55);
    const big = states.filter((s) => s.size > 0.6).map((s) => s.speedFactor);
    const small = states.filter((s) => s.size < 0.2).map((s) => s.speedFactor);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(big)).toBeGreaterThan(mean(small) + 0.12);
  });

  test("떨어질 때마다 새 자리에서 떨어진다(같은 줄기 자리 반복 없음)", () => {
    for (const seed of drops.slice(0, 40)) {
      const first = rainDropState(seed, uniforms(0));
      const cycleTime = PRECIPITATION_TOP / first.rate;
      const columns = Array.from({ length: 12 }, (_, n) => {
        const s = rainDropState(seed, uniforms(n * cycleTime));
        // 그 회차의 줄기 자리(떨어진 높이만큼의 바람 밀림을 뺀 자리)
        return new THREE.Vector2(s.center.x - s.slope.x * s.dropped, s.center.z - s.slope.z * s.dropped);
      });
      for (let n = 1; n < columns.length; n += 1) expect(columns[n].distanceTo(columns[n - 1])).toBeGreaterThan(0.05);
      // 회차 자리가 상자 가로 대부분에 흩어진다
      expect(range(columns.map((c) => c.x))).toBeGreaterThan(22 * 0.4);
    }
  });

  test("회차 자리 해시가 고르게 흩어져 격자 줄무늬가 없다", () => {
    const buckets = new Array(10).fill(0);
    let total = 0;
    for (const seed of drops.slice(0, 100)) {
      const { key } = rainDropTraits(seed);
      for (let cycle = 0; cycle < 150; cycle += 1) {
        buckets[Math.floor(rainHash(cycle * 1.618 + key + 11) * 10)] += 1;
        total += 1;
      }
    }
    for (const count of buckets) {
      expect(count / total).toBeGreaterThan(0.07);
      expect(count / total).toBeLessThan(0.13);
    }
  });

  test("시계가 주기를 돌아 0이 되어도 회차 자리·튐이 이어진다", () => {
    for (const seed of drops.slice(0, 60)) {
      for (const part of [0, 1] as const) {
        const end = rainDropState(seed, uniforms(PRECIPITATION_PERIOD - 0.01), part);
        const start = rainDropState(seed, uniforms(-0.01), part);
        expect(end.center.distanceTo(start.center)).toBeLessThan(1e-3);
        expect(end.landing).toBe(start.landing);
        expect(end.splashRadius).toBeCloseTo(start.splashRadius, 4);
      }
    }
  });
});

describe("비: 바람 결", () => {
  test("기울기가 자리·시간에 따라 천천히 바뀌고, 폭우 쪽으로 더 기운다", () => {
    const light = uniforms(0, 0.06);
    const along = Array.from({ length: 40 }, (_, i) => rainSlope(i * 3, 0, light).x);
    expect(range(along)).toBeGreaterThan(0.04);
    const overTime = Array.from({ length: 40 }, (_, i) => rainSlope(5, 5, { ...light, particleClock: i * 3 }).x);
    expect(range(overTime)).toBeGreaterThan(0.04);
    // 천천히: 0.1초 사이 기울기 변화는 작다
    const a = rainSlope(5, 5, { ...light, particleClock: 10 }).x;
    const b = rainSlope(5, 5, { ...light, particleClock: 10.1 }).x;
    expect(Math.abs(a - b)).toBeLessThan(0.005);
    // 폭우: 늘 바람 쪽(-x)으로 기울고, 가랑비보다 더 기운다
    const storm = uniforms(0, 0.34);
    const stormSlopes = Array.from({ length: 60 }, (_, i) => rainSlope(i * 2.3, i * 1.7, { ...storm, particleClock: i * 1.9 }).x);
    expect(Math.max(...stormSlopes)).toBeLessThan(0);
    const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    expect(mean(stormSlopes)).toBeLessThan(mean(along) - 0.2);
    expect(Math.min(...stormSlopes)).toBeGreaterThan(-Math.tan(0.34) * 1.55 - 0.04);
  });
});

describe("비: 땅 튐", () => {
  const drops = seeds(300, 7);

  test("땅에 닿는 순간 줄기 자리에 튐이 생기고, 회차마다 일부만·크기와 수명이 다르게 튄다", () => {
    let splashed = 0;
    const lives: number[] = [];
    for (const seed of drops) {
      const s = rainDropState(seed, uniforms(5));
      const span = PRECIPITATION_TOP;
      // 이 회차가 땅에 닿는 시계
      const hit = 5 + (span - s.dropped) / s.rate;
      const falling = rainDropState(seed, uniforms(hit - 1e-4));
      const splash = rainDropState(seed, uniforms(hit + 0.02), 1);
      expect(falling.center.distanceTo(splash.center)).toBeLessThan(0.02);
      expect(splash.center.y).toBeCloseTo(0, 6);
      lives.push(splash.life);
      if (splash.splashing) {
        splashed += 1;
        expect(splash.splashRadius).toBeGreaterThan(0);
        // 수명이 지나면 사라진다
        expect(rainDropState(seed, uniforms(hit + splash.life + 0.02), 1).splashing).toBe(false);
      } else {
        expect(splash.splashRadius).toBe(0);
      }
    }
    expect(splashed / drops.length).toBeGreaterThan(RAIN_SPLASH_CHANCE - 0.1);
    expect(splashed / drops.length).toBeLessThan(RAIN_SPLASH_CHANCE + 0.1);
    expect(range(lives)).toBeGreaterThan(0.12);
  });

  test("튐은 같은 그리기 안의 두 번째 판이다(마을만, 창밖은 줄기 판만)", () => {
    const village = createVillagePrecipitation("rain", 50, Math.random, { splash: true });
    const windowView = createVillagePrecipitation("rain", 50, Math.random);
    const box = { cx: 0, cz: 0, y: 0, w: 22, h: PRECIPITATION_TOP, d: 60 };
    const part = (g: THREE.BufferGeometry) => Array.from((g.getAttribute("rainPart") as THREE.BufferAttribute).array);
    const vg = village.mesh.geometry as THREE.InstancedBufferGeometry;
    const wg = windowView.mesh.geometry as THREE.InstancedBufferGeometry;
    expect(part(vg)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
    expect(vg.index!.count).toBe(12);
    expect(part(wg)).toEqual([0, 0, 0, 0]);
    expect(wg.index!.count).toBe(6);
    village.update(0, box, 0.7);
    windowView.update(0, box, 0.7);
    expect(village.uniforms.rainSplash.value).toBeGreaterThan(0.6);
    expect(windowView.uniforms.rainSplash.value).toBe(0);
    village.dispose();
    windowView.dispose();
  });
});

describe("비: 빛·층위·셰이더 규격", () => {
  test("빗줄기 색이 밤에는 어둡고 번개 때는 밝다(눈은 그대로)", () => {
    const rain = createVillagePrecipitation("rain", 10, Math.random);
    const lum = () => {
      const c = rain.uniforms.particleColor.value;
      return c.r + c.g + c.b;
    };
    rain.setLight(0xb8c4cf, 0);
    const day = lum();
    rain.setLight(0x1a2233, 1);
    const night = lum();
    rain.setLight(0x1a2233, 1, 1);
    const flash = lum();
    expect(night).toBeLessThan(day * 0.7);
    expect(flash).toBeGreaterThan(night + 0.5);
    rain.dispose();
    const snow = createVillagePrecipitation("snow", 10, Math.random);
    snow.setLight(0x000000, 1);
    expect(snow.uniforms.particleColor.value.getHex()).toBe(0xffffff);
    snow.dispose();
  });

  test("마을 비는 튐을 그리고, 밤비는 낮비보다 어둡다", () => {
    const fx = createVillageWeather();
    const camera = new THREE.PerspectiveCamera(30, 0.46, 1, 200);
    camera.position.set(0, 27, 30);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const mesh = fx.group.getObjectByName("weather-rain") as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
    expect(mesh.geometry.getAttribute("rainPart").count).toBe(8);
    const colorAt = (date: Date) => {
      fx.update(createDaylightState(daylightAt(date, { condition: "RAIN" })), camera, 1 / 30, null);
      const c = mesh.material.uniforms.particleColor.value as THREE.Color;
      return c.r + c.g + c.b;
    };
    const noon = colorAt(new Date(2026, 5, 15, 12, 30));
    const night = colorAt(new Date(2026, 5, 15, 23, 30));
    expect(mesh.material.uniforms.rainSplash.value).toBeGreaterThan(0);
    expect(night).toBeLessThan(noon);
    fx.dispose();
  });

  test("셰이더: ASCII만, 주석·사인 해시 없음, 줄기 꼬리 옅어짐·거리 층위·회차 자리·바람 결이 있다", () => {
    for (const src of [RAIN_VERTEX_SHADER, RAIN_FRAGMENT_SHADER]) {
      expect(/^[\x00-\x7f]*$/.test(src)).toBe(true);
      expect(src).not.toMatch(/\/\/|\/\*/);
      expect(src).not.toContain("43758");
      expect(src).toContain("varying float vAlpha;");
      expect(src).toContain("varying float vPart;");
    }
    expect(RAIN_VERTEX_SHADER).toContain("attribute float rainPart;");
    expect(RAIN_VERTEX_SHADER).toContain("rainColumn(landing, key)");
    expect(RAIN_VERTEX_SHADER).toContain("rainSlope(col,");
    expect(RAIN_VERTEX_SHADER).toContain("smoothstep(25.0, 80.0, dist)");
    expect(RAIN_FRAGMENT_SHADER).toContain("pow(max(1.0 - v, 0.0), 1.5)");
  });

  test("바다 빗방울 고리: 크기가 다른 두 겹, 칸마다 다른 박자(주기에 정수 번)와 회차마다 새 자리", () => {
    expect(SEA_FRAGMENT).toContain("float seaRainRing(vec2 p, float scale, float salt)");
    expect(SEA_FRAGMENT).toContain("seaRainRing(p, 1.1, 11.0)");
    expect(SEA_FRAGMENT).toContain("seaRainRing(p + 0.5, 1.9, 37.0)");
    expect(SEA_FRAGMENT).toContain("float turns = 40.0 + floor(");
    expect(SEA_FRAGMENT).toContain(`uTime * ${1 / 120} * turns`);
    expect(SEA_FRAGMENT).not.toContain("fract(uTime * 0.5 + shoreHash(ci + 11.0))");
  });
});
