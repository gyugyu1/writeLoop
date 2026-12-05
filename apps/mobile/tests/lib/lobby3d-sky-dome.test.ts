// 먼 하늘 껍질(sky-dome): 실제 마을 카메라(18도 내려다봄, 시야각 38도) 투영으로 별·해·달이 지평선 위 하늘 띠 안에 보이는지,
// 걷거나(시차) 카메라가 돌거나 거리가 바뀌면 화면 자리가 물리적으로 맞게 움직이는지, 하늘이 빼곡한지, 시간대·날씨로 해·달이 갈리는지 본다.
import * as THREE from "three";
import {
  SKY_BODY,
  SKY_LAYERS,
  SKY_ORIGIN,
  SKY_STARS,
  STAR_HORIZON_GAP,
  moonVisibility,
  skyAnchor,
  skyBodyPlace,
  skyClarity,
  skyCloudAzimuth,
  skyCloudDensity,
  skyCloudPresence,
  skyClouds,
  skyStars,
  skyWorldPoint,
  sunTint,
  sunVisibility
} from "@/lib/lobby3d/sky-dome";
import { createSkyDome } from "@/components/lobby3d/sky-dome-fx";
import { sunPosition } from "@/lib/lobby3d/daylight";
import { weatherLookOf } from "@/lib/lobby3d/weather";
import { horizonScreenY, setWorldCurve, type WorldCurveValue, WORLD_CURVE } from "@/lib/lobby3d/world-curve";

jest.mock("three", () => {
  const modules = process.getBuiltinModule("module") as typeof import("module");
  const file = require.resolve("three");
  return modules.createRequire(file)(file);
});

const PITCH = 18;
const FOV = 38;
const ASPECT = 390 / 844;

/** 마을 카메라(engine villageCameraPose와 같은 식): 보는 점 (x, 0, z), 화면 가로 폭 viewWidth. */
function villageCamera(lookX: number, lookZ: number, viewWidth = 9.4, aspect = ASPECT) {
  const pitch = (PITCH * Math.PI) / 180;
  const tanH = Math.tan((FOV * Math.PI) / 360) * aspect;
  const dist = viewWidth / (2 * tanH);
  const camera = new THREE.PerspectiveCamera(FOV, aspect, 1, 200);
  camera.position.set(lookX, dist * Math.sin(pitch), lookZ + dist * Math.cos(pitch));
  camera.lookAt(lookX, 0, lookZ);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

const curveAt = (x: number, z: number): WorldCurveValue => ({ x: WORLD_CURVE.depth, y: WORLD_CURVE.side, z: x, w: z });
const horizonOf = (camera: THREE.PerspectiveCamera, lookX: number, lookZ: number) =>
  horizonScreenY(camera.position, { x: lookX, y: 0, z: lookZ }, camera.fov, curveAt(lookX, lookZ));

const project = (p: { x: number; y: number; z: number }, camera: THREE.Camera) => new THREE.Vector3(p.x, p.y, p.z).project(camera);

/** 해(또는 달) 원반 가운데의 화면 자리(정규 좌표)와 원반 반지름(화면 세로 반 기준). */
function bodyOnScreen(camera: THREE.PerspectiveCamera, azimuth: number, elevation: number, noon: number, radiusDeg: number) {
  const place = skyBodyPlace(azimuth, elevation, noon);
  const world = skyWorldPoint(camera.position, SKY_LAYERS.bodies.follow, place.azimuth, place.elevation, SKY_LAYERS.bodies.radius, { x: 0, y: 0, z: 0 });
  const ndc = project(world, camera);
  const radius = Math.tan((radiusDeg * Math.PI) / 180) / Math.tan((FOV * Math.PI) / 360);
  return { ndc, radius };
}

// 마을을 걸어 다니는 범위(보는 점): 경계 원 가운데 (29, 26) ± 26
const SPOTS = [
  [29, 26],
  [5, 26],
  [53, 26],
  [29, 2],
  [29, 50],
  [8, 8],
  [50, 48]
] as const;

afterEach(() => setWorldCurve(false, 0, 0));

describe("해·달은 실제 카메라 시야의 지평선 위 하늘 띠 안에 보인다", () => {
  const days = [
    ["아침 7시", new Date(2026, 5, 21, 7, 0)],
    ["아침 9시(겨울)", new Date(2026, 11, 21, 9, 0)],
    ["한낮", new Date(2026, 5, 21, 12, 30)],
    ["노을", new Date(2026, 5, 21, 19, 10)]
  ] as const;

  it.each(days)("해(%s): 마을 어디서나·줌 가장 가까이~멀리, 원반 전체가 화면 안이고 지평선 위다", (_label, date) => {
    const sun = sunPosition(date);
    expect(sunVisibility(sun.elevation, 1)).toBeGreaterThan(0.5);
    for (const [x, z] of SPOTS) {
      for (const width of [4, 9.4, 12.8]) {
        const camera = villageCamera(x, z, width);
        const horizon = horizonOf(camera, x, z);
        const { ndc, radius } = bodyOnScreen(camera, sun.azimuth, sun.elevation, sun.noonElevation ?? 53, SKY_BODY.sunRadius);
        const where = { x, z, width };
        expect({ where, inX: Math.abs(ndc.x) + radius / ASPECT < 1 }).toEqual({ where, inX: true });
        expect({ where, belowTop: ndc.y + radius < 1 }).toEqual({ where, belowTop: true });
        expect({ where, aboveHorizon: ndc.y - radius > horizon }).toEqual({ where, aboveHorizon: true });
        expect(ndc.z).toBeLessThan(1);
      }
    }
  });

  it("아침 해는 화면 왼쪽(동쪽), 노을 해는 오른쪽(서쪽)에 있고, 해가 높을수록 하늘 띠 위쪽이다", () => {
    const camera = villageCamera(29, 26);
    const morning = sunPosition(new Date(2026, 5, 21, 7, 0));
    const noon = sunPosition(new Date(2026, 5, 21, 12, 30));
    const evening = sunPosition(new Date(2026, 5, 21, 18, 30));
    const at = (s: typeof morning) => bodyOnScreen(camera, s.azimuth, s.elevation, s.noonElevation ?? 53, SKY_BODY.sunRadius).ndc;
    expect(at(morning).x).toBeLessThan(at(noon).x - 0.1);
    expect(at(evening).x).toBeGreaterThan(at(noon).x + 0.1);
    expect(at(noon).y).toBeGreaterThan(at(morning).y);
  });

  it("달(밤 23시~새벽 3시): 해 반대편 자리로, 마을 어디서나 원반이 화면 안 지평선 위다", () => {
    for (const hour of [21, 23, 1, 3]) {
      const sun = sunPosition(new Date(2026, 9, hour < 12 ? 16 : 15, hour, 0));
      expect(sun.elevation).toBeLessThan(-4);
      for (const [x, z] of SPOTS) {
        const camera = villageCamera(x, z);
        const horizon = horizonOf(camera, x, z);
        const { ndc, radius } = bodyOnScreen(camera, sun.azimuth + 180, -sun.elevation, sun.noonElevation ?? 53, SKY_BODY.moonRadius);
        expect({ hour, x, z, inside: Math.abs(ndc.x) + radius / ASPECT < 1 && ndc.y + radius < 1 && ndc.y - radius > horizon }).toEqual({ hour, x, z, inside: true });
      }
    }
  });

  it("해는 낮(아침~노을)에만, 달은 밤에만 보이고, 흐림·비·눈·안개는 두꺼운 구름 뒤라 거의 가린다", () => {
    expect(sunVisibility(-10, 1)).toBe(0);
    expect(sunVisibility(20, 1)).toBe(1);
    expect(moonVisibility(0, 1)).toBe(0);
    expect(moonVisibility(0.3, 1)).toBe(0);
    expect(moonVisibility(1, 1)).toBe(1);
    expect(skyClarity(weatherLookOf("CLEAR"))).toBe(1);
    expect(skyClarity(weatherLookOf("PARTLY_CLOUDY"))).toBeGreaterThan(0.95);
    for (const c of ["OVERCAST", "RAIN", "SNOW", "FOG", "THUNDERSTORM"] as const) expect({ c, faint: skyClarity(weatherLookOf(c)) < 0.1 }).toEqual({ c, faint: true });
    // 빛깔: 아침 연황금, 한낮 밝은 흰 노랑, 노을 주황
    const lum = (hex: number) => new THREE.Color(hex);
    expect(lum(sunTint(3, false).disc).b).toBeLessThan(lum(sunTint(40, false).disc).b);
    expect(lum(sunTint(3, true).glow).g).toBeLessThan(lum(sunTint(3, false).glow).g);
  });
});

describe("시차: 하늘은 화면에 붙지 않고 먼 풍경처럼 상대 이동한다", () => {
  const star = { azimuth: 183, elevation: -2, radius: 150 };
  const starNdc = (camera: THREE.PerspectiveCamera) =>
    project(skyWorldPoint(camera.position, SKY_LAYERS.stars.follow, star.azimuth, star.elevation, star.radius, { x: 0, y: 0, z: 0 }), camera);

  it("오른쪽으로 10칸 걸으면 별은 화면에서 왼쪽으로 뚜렷이 밀리고(화면 폭의 5% 넘게), 해·달은 덜 밀린다. 돌아오면 같은 자리다", () => {
    const a = villageCamera(29, 26);
    const b = villageCamera(39, 26);
    const shift = starNdc(b).x - starNdc(a).x;
    expect(shift).toBeLessThan(-0.1);
    const body = (camera: THREE.PerspectiveCamera) =>
      project(skyWorldPoint(camera.position, SKY_LAYERS.bodies.follow, 182, -2.5, SKY_LAYERS.bodies.radius, { x: 0, y: 0, z: 0 }), camera).x;
    const bodyShift = body(b) - body(a);
    expect(bodyShift).toBeLessThan(0);
    expect(Math.abs(bodyShift)).toBeLessThan(Math.abs(shift) * 0.6);
    expect(starNdc(villageCamera(29, 26)).x).toBeCloseTo(starNdc(a).x, 9);
  });

  it("층마다 깊이가 달라 별끼리도 시차가 다르다(먼 별일수록 덜 밀린다)", () => {
    const near = { ...star, radius: SKY_LAYERS.stars.radiusMin };
    const far = { ...star, radius: SKY_LAYERS.stars.radiusMax };
    const at = (camera: THREE.PerspectiveCamera, s: typeof star) =>
      project(skyWorldPoint(camera.position, SKY_LAYERS.stars.follow, s.azimuth, s.elevation, s.radius, { x: 0, y: 0, z: 0 }), camera).x;
    const a = villageCamera(29, 26);
    const b = villageCamera(41, 26);
    expect(Math.abs(at(b, near) - at(a, near))).toBeGreaterThan(Math.abs(at(b, far) - at(a, far)));
  });

  it("카메라가 옆으로 돌면(대화 카메라 등) 별은 도는 각만큼 1:1로 반대로 움직인다(세계에 놓인 물체)", () => {
    const a = villageCamera(29, 26);
    const b = a.clone();
    b.rotateY((5 * Math.PI) / 180);
    b.updateMatrixWorld(true);
    const dx = starNdc(b).x - starNdc(a).x;
    // 5도 돌면 화면 가로 반(±tanH)의 tan(5)/tanH만큼, 대략 그만큼 밀린다
    const tanH = Math.tan((FOV * Math.PI) / 360) * ASPECT;
    expect(dx).toBeGreaterThan(0);
    expect(dx).toBeCloseTo(Math.tan((5 * Math.PI) / 180) / tanH, 0);
  });

  it("줌(카메라 거리·높이)이 바뀌면 별 화면 자리도 바뀐다(화면에 박혀 있지 않다)", () => {
    const a = villageCamera(29, 26, 9.4);
    const b = villageCamera(29, 26, 12.8);
    const pa = starNdc(a);
    const pb = starNdc(b);
    expect(Math.hypot(pa.x - pb.x, pa.y - pb.y)).toBeGreaterThan(0.005);
  });

  it("그리기 직전 껍질 가운데는 카메라를 층 비율만큼만 따라간다(마을 기준점에서는 카메라와 같다)", () => {
    const at = skyAnchor({ x: SKY_ORIGIN.x, y: 9, z: SKY_ORIGIN.z }, 0.55, { x: 0, y: 0, z: 0 });
    expect(at).toEqual({ x: SKY_ORIGIN.x, y: 9, z: SKY_ORIGIN.z });
    const moved = skyAnchor({ x: SKY_ORIGIN.x + 20, y: 9, z: SKY_ORIGIN.z - 10 }, 0.55, { x: 0, y: 0, z: 0 });
    expect(moved.x).toBeCloseTo(SKY_ORIGIN.x + 11, 9);
    expect(moved.z).toBeCloseTo(SKY_ORIGIN.z - 5.5, 9);
  });

  it("실제 하늘 물체(createSkyDome)도 그리기 직전 같은 자리로 옮겨진다: 해 원반이 시야 안이고, 걸으면 별 묶음 자리가 비율만큼 밀린다", () => {
    const dome = createSkyDome();
    const sun = sunPosition(new Date(2026, 5, 21, 8, 0));
    dome.update({
      t: 0,
      dt: 0.016,
      horizon: 0.5,
      stars: 1,
      cloudDensity: 0.5,
      cloudScale: 1,
      cloudOpacity: 0.96,
      cloudLit: new THREE.Color(0xffffff),
      cloudShade: new THREE.Color(0xb8c6da),
      cloudRim: new THREE.Color(0xffffff),
      wind: 1,
      stretch: 0,
      sun,
      sunStrength: 1,
      sunDisc: 0xffffff,
      sunGlow: 0xffffff,
      moonStrength: 0,
      meteors: false
    });
    const renderer = { getDrawingBufferSize: (v: THREE.Vector2) => v.set(780, 1688) } as unknown as THREE.WebGLRenderer;
    const draw = (o: THREE.Object3D, camera: THREE.Camera) => o.onBeforeRender(renderer, new THREE.Scene(), camera, (o as THREE.Mesh).geometry, (o as THREE.Mesh).material as THREE.Material, null as unknown as THREE.Group);
    const camera = villageCamera(29, 26);
    draw(dome.sun, camera);
    const ndc = new THREE.Vector3().setFromMatrixPosition(dome.sun.matrixWorld).project(camera);
    expect(dome.sun.visible).toBe(true);
    expect(Math.abs(ndc.x)).toBeLessThan(1);
    expect(ndc.y).toBeGreaterThan(horizonOf(camera, 29, 26));
    expect(ndc.y).toBeLessThan(1);
    draw(dome.stars, camera);
    const before = new THREE.Vector3().setFromMatrixPosition(dome.stars.matrixWorld);
    const walked = villageCamera(39, 26);
    draw(dome.stars, walked);
    const after = new THREE.Vector3().setFromMatrixPosition(dome.stars.matrixWorld);
    expect(after.x - before.x).toBeCloseTo(10 * SKY_LAYERS.stars.follow, 6);
    expect((dome.stars.material as THREE.ShaderMaterial).uniforms.uHalfHeight.value).toBe(844);
    // 모든 하늘 물체는 카메라 원거리(200) 안쪽에 있다(잘리지 않는다)
    for (const [x, z] of SPOTS) {
      const cam = villageCamera(x, z, 12.8);
      const anchor = skyAnchor(cam.position, SKY_LAYERS.stars.follow, { x: 0, y: 0, z: 0 });
      const off = Math.hypot(anchor.x - cam.position.x, anchor.z - cam.position.z);
      expect(off + SKY_LAYERS.stars.radiusMax).toBeLessThan(cam.far);
    }
    dome.dispose();
  });
});

describe("빼곡한 밤하늘", () => {
  it("마을 어디서나 화면의 지평선 위 하늘 띠에 별이 빼곡하다(300개 넘게, 잔별·중간 별·밝은 별이 모두 있다)", () => {
    const seeds = skyStars();
    expect(seeds.length).toBe(SKY_STARS.count);
    const layers = new Set(seeds.map((s) => s.layer));
    expect([...layers].sort()).toEqual(["bright", "medium", "small"]);
    for (const [x, z] of SPOTS) {
      for (const width of [4, 9.4, 12.8]) {
        const camera = villageCamera(x, z, width);
        const horizon = horizonOf(camera, x, z);
        const counts = { small: 0, medium: 0, bright: 0 };
        let shown = 0;
        const p = { x: 0, y: 0, z: 0 };
        for (const s of seeds) {
          const ndc = project(skyWorldPoint(camera.position, SKY_LAYERS.stars.follow, s.azimuth, s.elevation, s.radius, p), camera);
          if (Math.abs(ndc.x) <= 1 && ndc.y <= 1 && ndc.y > horizon + STAR_HORIZON_GAP && ndc.z < 1) {
            shown += 1;
            counts[s.layer] += 1;
          }
        }
        expect({ x, z, width, dense: shown > 300 }).toEqual({ x, z, width, dense: true });
        expect({ x, z, width, layered: counts.medium > 30 && counts.bright > 8 }).toEqual({ x, z, width, layered: true });
      }
    }
  });
});

describe("하늘 구름", () => {
  it("흐릴수록 보이는 구름이 늘어(맑음 몇 조각 → 흐림 전부) 하늘을 겹겹이 채우고, 바람에 흐르며 범위 안을 돈다", () => {
    const clouds = skyClouds();
    const shown = (d: number) => clouds.filter((c) => skyCloudPresence(c.rank, d) > 0.5).length;
    const clear = shown(skyCloudDensity(weatherLookOf("CLEAR").cloudCover, 0));
    const partly = shown(skyCloudDensity(weatherLookOf("PARTLY_CLOUDY").cloudCover, 0));
    const overcast = shown(skyCloudDensity(weatherLookOf("OVERCAST").cloudCover, 0));
    expect(clear).toBeGreaterThan(2);
    expect(clear).toBeLessThanOrEqual(12);
    expect(partly).toBeGreaterThanOrEqual(clear * 2);
    expect(overcast).toBe(clouds.length);
    // 멀리 있는 구름부터(그리는 순서)
    for (let i = 1; i < clouds.length; i += 1) expect(clouds[i].radius).toBeLessThanOrEqual(clouds[i - 1].radius);
    for (const t of [0, 100, 1000, 10000]) {
      const az = skyCloudAzimuth(180, 0.1, t);
      expect(az).toBeGreaterThanOrEqual(136);
      expect(az).toBeLessThan(224);
    }
    expect(skyCloudAzimuth(180, 0.1, 10)).not.toBe(skyCloudAzimuth(180, 0.1, 0));
  });
});
