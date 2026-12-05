// 먼 하늘 껍질(sky-dome): 실제 마을 카메라(18도 내려다봄, 시야각 38도) 투영으로 별·해·달이 지평선 위 하늘 띠 안에 보이는지,
// 걷거나(시차) 카메라가 돌거나 거리가 바뀌면 화면 자리가 물리적으로 맞게 움직이는지, 하늘이 빼곡한지, 시간대·날씨로 해·달이 갈리는지,
// 셰이더 구름층이 하늘 띠를 덮고 구름 양에 따라 드문 뭉게구름 → 연속 구름층으로 자연스럽게 이어지는지(셰이더와 같은 식으로) 본다.
import * as THREE from "three";
import {
  SKY_BODY,
  SKY_CLOUD_LAYER,
  SKY_LAYERS,
  SKY_ORIGIN,
  SKY_STARS,
  STAR_HORIZON_GAP,
  moonVisibility,
  skyAnchor,
  skyBodyPlace,
  skyClarity,
  skyCloudAlpha,
  skyCloudAtmosphere,
  skyCloudCoverage,
  skyCloudDeck,
  skyCloudEdgeFade,
  skyCloudField,
  skyCloudLight,
  skyCloudPlane,
  skyCloudScale,
  skyCloudWindOffset,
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
      cloudCoverage: 0.6,
      cloudOpacity: 0.96,
      cloudLit: new THREE.Color(0xffffff),
      cloudShade: new THREE.Color(0xb8c6da),
      cloudRim: new THREE.Color(0xffffff),
      cloudHaze: new THREE.Color(0xd2ecf8),
      cloudSunLight: 1,
      wind: 1,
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
    // 구름층 껍질도 걸으면 구름 층 비율만큼만 따라간다(별보다 조금 더 따라와 별과 다른 깊이의 시차)
    expect(dome.clouds.visible).toBe(true);
    draw(dome.clouds, camera);
    const cloudsBefore = new THREE.Vector3().setFromMatrixPosition(dome.clouds.matrixWorld);
    draw(dome.clouds, walked);
    const cloudsAfter = new THREE.Vector3().setFromMatrixPosition(dome.clouds.matrixWorld);
    expect(cloudsAfter.x - cloudsBefore.x).toBeCloseTo(10 * SKY_LAYERS.clouds.follow, 6);
    expect(SKY_LAYERS.clouds.follow).toBeGreaterThan(SKY_LAYERS.stars.follow);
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

/** 화면 정규 좌표 (x, y)를 지나는 시선이 구름층 껍질(카메라를 구름 비율만큼 따라간 가운데)에 닿는 방향(껍질 가운데에서). */
function cloudDirAt(camera: THREE.PerspectiveCamera, x: number, y: number) {
  const anchor = skyAnchor(camera.position, SKY_LAYERS.clouds.follow, { x: 0, y: 0, z: 0 });
  const ray = new THREE.Vector3(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
  const o = new THREE.Vector3(camera.position.x - anchor.x, camera.position.y - anchor.y, camera.position.z - anchor.z);
  const b = o.dot(ray);
  const t = -b + Math.sqrt(b * b - (o.lengthSq() - SKY_CLOUD_LAYER.radius ** 2));
  const hit = o.add(ray.multiplyScalar(t)).normalize();
  return { x: hit.x, y: hit.y, z: hit.z };
}

const toDeg = (r: number) => (r * 180) / Math.PI;
const elevationOf = (d: { y: number }) => toDeg(Math.asin(d.y));
/** 남쪽에서 잰 방위(셰이더 atan(dir.x, -dir.z)와 같다) */
const relAzimuthOf = (d: { x: number; z: number }) => toDeg(Math.atan2(d.x, -d.z));

/** 셰이더와 같은 식의 구름 불투명도(지평선·가장자리 포함) */
function cloudAlphaAt(camera: THREE.PerspectiveCamera, x: number, y: number, horizon: number, coverage: number, t = 0) {
  const dir = cloudDirAt(camera, x, y);
  const plane = skyCloudPlane(dir);
  const wind = skyCloudWindOffset(t, 1);
  const scale = skyCloudScale(coverage);
  const field = skyCloudField(plane.x * scale + wind.x, plane.y * scale + wind.y);
  const atmosphere = skyCloudAtmosphere(y, horizon, coverage);
  return { n: field.n, alpha: skyCloudAlpha(field.n, coverage) * atmosphere.alpha * skyCloudEdgeFade(relAzimuthOf(dir), elevationOf(dir)) };
}

/** 화면 지평선 위 하늘 띠의 격자 표본(x 가로 개수 nx, 세로 개수 ny) */
function skySamples(horizon: number, nx = 24, ny = 16) {
  const out: [number, number][] = [];
  for (let i = 0; i < nx; i += 1) for (let j = 0; j < ny; j += 1) out.push([-1 + (2 * (i + 0.5)) / nx, horizon + 0.03 + ((1 - horizon - 0.03) * (j + 0.5)) / ny]);
  return out;
}

describe("하늘 구름층(셰이더)", () => {
  it("구름층 껍질이 마을 어디서나·모든 줌에서 화면의 지평선 위 하늘 띠를 가장자리 페이드 없이 다 덮고, 원근 평면이 지평선 위에서 끊기지 않는다", () => {
    for (const [x, z] of SPOTS) {
      for (const width of [4, 9.4, 12.8]) {
        for (const aspect of [ASPECT, 0.75]) {
          const camera = villageCamera(x, z, width, aspect);
          const horizon = horizonOf(camera, x, z);
          for (const [sx, sy] of [[-1, horizon], [1, horizon], [-1, 1], [1, 1], [0, horizon], [0, 1]]) {
            const dir = cloudDirAt(camera, sx, sy);
            const e = elevationOf(dir);
            const rel = relAzimuthOf(dir);
            expect({ x, z, width, aspect, sx, sy, inside: e > SKY_CLOUD_LAYER.elevationMin && e < SKY_CLOUD_LAYER.elevationMax - SKY_CLOUD_LAYER.elevationFade }).toEqual({ x, z, width, aspect, sx, sy, inside: true });
            expect({ x, z, width, aspect, sx, sy, sides: Math.abs(rel) < SKY_CLOUD_LAYER.azimuthSpan - SKY_CLOUD_LAYER.azimuthFade }).toEqual({ x, z, width, aspect, sx, sy, sides: true });
            expect(skyCloudEdgeFade(rel, e)).toBe(1);
            // 보이는 하늘은 평면 각을 자르는(최소 각) 곳보다 위다: 지평선 쪽까지 원근이 이어진다
            expect(e - SKY_CLOUD_LAYER.planeHorizon).toBeGreaterThan(SKY_CLOUD_LAYER.minAngle);
          }
        }
      }
    }
    // 실제 껍질 도형(SphereGeometry)의 꼭짓점 방향이 정한 방위·높이 범위와 같다(방향을 거꾸로 두지 않았다)
    const dome = createSkyDome();
    const pos = dome.clouds.geometry.attributes.position as THREE.BufferAttribute;
    let relMin = Infinity;
    let relMax = -Infinity;
    let eMin = Infinity;
    let eMax = -Infinity;
    for (let i = 0; i < pos.count; i += 1) {
      const d = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
      expect(d.length()).toBeCloseTo(SKY_CLOUD_LAYER.radius, 3);
      d.normalize();
      relMin = Math.min(relMin, relAzimuthOf(d));
      relMax = Math.max(relMax, relAzimuthOf(d));
      eMin = Math.min(eMin, elevationOf(d));
      eMax = Math.max(eMax, elevationOf(d));
    }
    expect(relMin).toBeCloseTo(-SKY_CLOUD_LAYER.azimuthSpan, 3);
    expect(relMax).toBeCloseTo(SKY_CLOUD_LAYER.azimuthSpan, 3);
    expect(eMin).toBeCloseTo(SKY_CLOUD_LAYER.elevationMin, 3);
    expect(eMax).toBeCloseTo(SKY_CLOUD_LAYER.elevationMax, 3);
    // 껍질은 카메라 원거리(200) 안쪽이다
    for (const [x, z] of SPOTS) {
      const cam = villageCamera(x, z, 12.8);
      const anchor = skyAnchor(cam.position, SKY_LAYERS.clouds.follow, { x: 0, y: 0, z: 0 });
      expect(Math.hypot(anchor.x - cam.position.x, anchor.z - cam.position.z) + SKY_CLOUD_LAYER.radius).toBeLessThan(cam.far);
    }
    dome.dispose();
  });

  it("구름 양으로 맑음(드문 뭉게구름) → 구름 조금(절반쯤) → 흐림·비·눈(하늘을 덮은 연속 구름층)이 이어진다", () => {
    const camera = villageCamera(29, 26);
    const horizon = horizonOf(camera, 29, 26);
    const samples = skySamples(horizon);
    const share = (coverage: number) => samples.filter(([x, y]) => cloudAlphaAt(camera, x, y, horizon, coverage).alpha > 0.5).length / samples.length;
    const clear = skyCloudCoverage(weatherLookOf("CLEAR").cloudCover, 0);
    const partly = skyCloudCoverage(weatherLookOf("PARTLY_CLOUDY").cloudCover, 0);
    const overcast = skyCloudCoverage(weatherLookOf("OVERCAST").cloudCover, 0);
    expect(skyCloudCoverage(weatherLookOf("RAIN").cloudCover, 0.7)).toBe(1);
    expect(skyCloudCoverage(weatherLookOf("SNOW").cloudCover, 1)).toBe(1);
    expect(skyCloudCoverage(5, 5)).toBe(1);
    expect(skyCloudCoverage(0, 0)).toBe(0);
    const c = share(clear);
    const p = share(partly);
    const o = share(overcast);
    expect(c).toBeGreaterThan(0.05);
    expect(c).toBeLessThan(0.38);
    expect(p).toBeGreaterThan(c * 1.6);
    expect(p).toBeLessThan(0.8);
    expect(o).toBeGreaterThan(0.97);
    // 흐린 하늘은 구멍 없는 연속 구름층이다(지평선에서 떨어진 하늘은 어디나 짙다)
    const upper = samples.filter(([, y]) => y > horizon + 0.25);
    expect(Math.min(...upper.map(([x, y]) => cloudAlphaAt(camera, x, y, horizon, overcast).alpha))).toBeGreaterThan(0.8);
    expect(skyCloudDeck(overcast)).toBe(1);
    expect(skyCloudDeck(partly)).toBe(0);
    // 흐릴수록 구름결이 굵다(층운)
    expect(skyCloudScale(overcast)).toBeLessThan(skyCloudScale(clear));
    // 구름 양이 늘면 어느 자리든 구름이 옅어지지 않는다(맑음 → 흐림 연속 전환)
    for (const n of [0.2, 0.4, 0.5, 0.6, 0.8]) {
      let last = -1;
      for (let k = 0; k <= 20; k += 1) {
        const v = skyCloudAlpha(n, k / 20);
        expect(v).toBeGreaterThanOrEqual(last - 1e-9);
        last = v;
      }
    }
  });

  it("구름 가장자리는 칼같이 잘리지 않고 부드럽게 풀리며(페더링), 같은 모양 반복 없이 자리마다 구름결이 다르다", () => {
    const camera = villageCamera(29, 26);
    const horizon = horizonOf(camera, 29, 26);
    const coverage = skyCloudCoverage(weatherLookOf("PARTLY_CLOUDY").cloudCover, 0);
    // 가로 한 줄을 촘촘히 훑으면 구름 안팎이 중간 불투명도를 거쳐 넘어간다
    const row: number[] = [];
    for (let i = 0; i <= 400; i += 1) row.push(cloudAlphaAt(camera, -1 + i / 200, horizon + 0.6, horizon, coverage).alpha);
    const middle = row.filter((a) => a > 0.08 && a < 0.92).length;
    const solid = row.filter((a) => a >= 0.92).length;
    expect(solid).toBeGreaterThan(10);
    expect(middle).toBeGreaterThan(row.length * 0.08);
    for (let i = 1; i < row.length; i += 1) expect(Math.abs(row[i] - row[i - 1])).toBeLessThan(0.2);
    // 남쪽 가운데와 옆 하늘(방위 25도 옆)의 구름결은 서로 닮지 않는다(같은 판을 되풀이하지 않는다)
    const window = (offset: number) => {
      const out: number[] = [];
      for (let i = 0; i < 20; i += 1) for (let j = 0; j < 12; j += 1) {
        const plane = skyCloudPlane(dirOf(180 + offset + i * 0.6, -4 + j * 0.4));
        out.push(skyCloudField(plane.x, plane.y).n);
      }
      return out;
    };
    const a = window(0);
    for (const offset of [-25, 25, 40]) expect(Math.abs(correlation(a, window(offset)))).toBeLessThan(0.5);
    // 같은 자리는 늘 같은 모양(씨앗 고정, 깜빡이지 않는다)
    expect(window(0)).toEqual(a);
  });

  it("원근: 지평선 쪽으로 갈수록 같은 높이 차이에 구름 평면이 훨씬 멀어져 구름이 작고 납작하게 촘촘해진다", () => {
    const depth = (e: number) => Math.hypot(skyCloudPlane(dirOf(180, e)).x, skyCloudPlane(dirOf(180, e)).y);
    const nearHorizon = depth(-7) - depth(-6);
    const overhead = depth(1) - depth(2);
    expect(nearHorizon).toBeGreaterThan(overhead * 2.5);
    for (let e = -9; e < 10; e += 0.5) expect(depth(e)).toBeGreaterThan(depth(e + 0.5));
    // 가로로는 방위에 따라 평면 위를 돈다(가운데 남쪽은 -z 쪽이다)
    expect(skyCloudPlane(dirOf(180, 0)).y).toBeLessThan(0);
    expect(Math.abs(skyCloudPlane(dirOf(180, 0)).x)).toBeLessThan(1e-9);
  });

  it("지평선 쪽은 하늘 지평선 빛(대기)에 녹아들고 옅어지며, 지평선 아래에는 구름이 없다. 흐린 하늘은 지평선 가까이까지 짙다", () => {
    const horizon = -0.4;
    for (const coverage of [0.3, 0.6, 1]) {
      expect(skyCloudAtmosphere(horizon - 0.05, horizon, coverage).alpha).toBe(0);
      expect(skyCloudAtmosphere(horizon, horizon, coverage).haze).toBeCloseTo(0.75, 9);
      const top = skyCloudAtmosphere(horizon + SKY_CLOUD_LAYER.hazeFade + 0.01, horizon, coverage);
      expect(top.haze).toBe(0);
      expect(top.alpha).toBe(1);
      let lastAlpha = -1;
      let lastHaze = 2;
      for (let y = horizon - 0.05; y <= 1; y += 0.01) {
        const at = skyCloudAtmosphere(y, horizon, coverage);
        expect(at.alpha).toBeGreaterThanOrEqual(lastAlpha - 1e-9);
        expect(at.haze).toBeLessThanOrEqual(lastHaze + 1e-9);
        lastAlpha = at.alpha;
        lastHaze = at.haze;
      }
    }
    expect(skyCloudAtmosphere(horizon + 0.1, horizon, 1).alpha).toBeGreaterThan(skyCloudAtmosphere(horizon + 0.1, horizon, 0.3).alpha + 0.3);
  });

  it("빛: 빛 쪽(화면 위·해 쪽)이 옅으면 밝은 가장자리, 짙으면 아랫면 그늘이다. 바람에 흐르고 거센 바람일수록 빠르며 좌표가 커지지 않게 감싼다", () => {
    expect(skyCloudLight(0.6, 0.6)).toBe(0.5);
    expect(skyCloudLight(0.6, 0.45)).toBeGreaterThan(0.9);
    expect(skyCloudLight(0.45, 0.6)).toBeLessThan(0.1);
    const calm = skyCloudWindOffset(100, 0.6);
    const storm = skyCloudWindOffset(100, 2);
    expect(Math.hypot(calm.x, calm.y)).toBeGreaterThan(0);
    expect(Math.hypot(storm.x, storm.y)).toBeGreaterThan(Math.hypot(calm.x, calm.y) * 3);
    expect(Math.abs(calm.x)).toBeGreaterThan(Math.abs(calm.y));
    for (const t of [0, 1e3, 1e5, 1e7]) {
      const at = skyCloudWindOffset(t, 2);
      expect(Math.hypot(at.x, at.y)).toBeLessThan(SKY_CLOUD_LAYER.driftWrap * 1.05);
    }
    // 바람에 흐르면 같은 자리의 구름결이 바뀐다
    const camera = villageCamera(29, 26);
    const horizon = horizonOf(camera, 29, 26);
    expect(cloudAlphaAt(camera, 0, 0.6, horizon, 0.6, 0).n).not.toBe(cloudAlphaAt(camera, 0, 0.6, horizon, 0.6, 60).n);
  });
});

function dirOf(azimuth: number, elevation: number) {
  const e = (elevation * Math.PI) / 180;
  const a = (azimuth * Math.PI) / 180;
  return { x: -Math.cos(e) * Math.sin(a), y: Math.sin(e), z: Math.cos(e) * Math.cos(a) };
}

function correlation(a: number[], b: number[]) {
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  const ma = mean(a);
  const mb = mean(b);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i += 1) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return num / Math.sqrt(da * db);
}
