import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Ambience, DayPhase, Season } from "@/lib/lobby3d/daylight";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { TREE_SPECIES, buildTreeKit, dropsLeavesInWinter, type TreeKit, type TreeSpecies } from "./tree-models";
import { combinedFog, type WeatherEffects, type WeatherLook } from "@/lib/lobby3d/weather";
import { leavesFallen, legacySurfaceOf, surfaceKey, wetHex, type GroundMood, type VillageSurfaceState } from "@/lib/lobby3d/village-surface";
import { createVillagePrecipitation } from "@/lib/lobby3d/weather-fx";
import { MeteorShower, ParticleLayer, rainMotion, rainbowArchGeometry, registerWarmUpStandIns, seededRandom, weatherStandIns, type ParticleBox, type RainMotion } from "./weather-fx";

// 라룹이 방 창문 너머의 바깥(실제 풍경이 아니다). 방과 따로 둔 장면이라 방 화면에는 그려지지 않고,
// lobby3d-furniture가 창문 자리에서 들여다본 모습을 그림판에 그려 창 안쪽에 붙인다.
// 좌표는 방과 같은 앱 좌표(칸)다. 뒷벽 바깥면(z = -0.4) 뒤, z가 음수인 쪽에 놓는다.
// 하늘·구름·먼 언덕·나무·울타리·덤불·꽃·나비. 멀수록 하늘빛으로 옅어지고, 나무가 바람에 흔들리고 구름이 흘러간다.
// 하늘색·햇빛은 하루의 때를, 잎·풀·눈은 마을 바닥 상태(설경·초겨울·젖음, 날씨에 주는 surface. 없으면 계절)를 따른다(setDaylight). 나무는 마을과 같은 나무 모델(LOD2)이고, 모델이 없으면 나무만 빠진다.
// 날씨(setDaylight의 넷째 인자)는 마을과 같은 상태로 구름 양·어두움, 안개, 비·눈, 무지개, 별똥별, 번개 섬광을 더한다.
// 날씨 물체(더 많은 구름, 빗줄기·눈송이, 무지개, 별똥별)는 날씨가 처음 필요할 때 따로 묶어 짓는다(맑은 날 장면은 예전과 같다).
// 빗줄기는 마을과 같은 GPU 알갱이(createVillagePrecipitation)라 행렬을 CPU에서 옮기지 않는다. 눈송이는 창 정면에서 보므로 CPU 알갱이(판을 눕히지 않는다) 그대로다.

/** 바깥 장면. update는 그릴 때마다 부른다(t: 지난 시간 초, dt: 앞서 그린 때와의 차이 초). */
export interface Outdoor {
  scene: THREE.Scene;
  update(t: number, dt: number): void;
  /** 하루의 때 색감과 계절, 날씨. 매 프레임 불러도 되고, 바뀐 것만 다시 칠한다. 날씨를 주지 않으면 예전처럼 날씨 없이 그린다. */
  setDaylight(ambience: Ambience, season: Season, phase: DayPhase, weather?: OutdoorWeather): void;
  dispose(): void;
}

/** 창밖에 주는 날씨(지금 보이는 값). */
export interface OutdoorWeather {
  look: WeatherLook;
  effects: WeatherEffects;
  /** 번개 섬광(0~1) */
  flash: number;
  /** 마을 바닥 상태(설경·초겨울·젖음). 마을과 같은 규칙으로 창밖 땅·언덕·덤불·나무를 칠한다. 없으면 계절로 정한다(겨울이면 설경). */
  surface?: VillageSurfaceState;
}

/** 평소 창밖 원경 안개(가까운 끝, 먼 끝). 짙은 안개면 FOG_THICK까지 당겨진다. */
const FOG_CLEAR = { near: 9, far: 55 };
const FOG_THICK = { near: 1.5, far: 17 };
/** 날씨로 더 띄우는 구름 수(맑은 날 구름 여섯에 더한다). */
const EXTRA_CLOUDS = 8;

const SKY_TOP = 0x76b8ea;
const SKY_HORIZON = 0xd4ecf6;
const SKY_MID = 0x9cccf0;
/** 하늘 공에서 가운데 색이 오는 높이(위 색까지의 높이 45 중 비율). 지평선 → 가운데 → 위로 세 색을 잇는다. */
const SKY_MID_AT = 0.3;

/** 계절마다 칠하는 색. 잎·언덕·덤불은 자리마다(나무마다 정한 번호) 다른 색을 쓴다. 봄은 넷 중 둘이 벚꽃이다. 바깥 마을(lobby3d-village)도 같은 색을 쓴다. */
export const SEASON_COLORS: Record<Season, { leaves: number[]; pine: number; ground: number; hills: number[]; bushes: number[] }> = {
  spring: {
    leaves: [0xf6b3ca, 0x93d16a, 0xf9c6d7, 0x80c65d],
    pine: 0x4a9a5a,
    ground: 0x9ed66e,
    hills: [0x9fd08a, 0x92c880, 0xa6d590, 0x9ccf84],
    bushes: [0x78c060, 0x86c868, 0x6db85a]
  },
  summer: {
    leaves: [0x4f9d4c, 0x5aa850, 0x438f48, 0x63b057],
    pine: 0x3a8650,
    ground: 0x7cc15a,
    hills: [0x86bf7a, 0x7cb672, 0x8ec683, 0x93ca7c],
    bushes: [0x5aa95a, 0x67b45d, 0x4f9d55]
  },
  autumn: {
    leaves: [0xe8892e, 0xd65a30, 0xe9b83a, 0xc9752a],
    pine: 0x3f7f4f,
    ground: 0xc4b25e,
    hills: [0xc6b06a, 0xb89a5a, 0xd0b874, 0xc0a866],
    bushes: [0xa4a046, 0xc08a3a, 0xb46a34]
  },
  winter: {
    leaves: [0xeef3f6, 0xeef3f6, 0xeef3f6, 0xeef3f6],
    pine: 0x3d7a55,
    ground: 0xf1f5f8,
    hills: [0xe4ecf2, 0xdbe5ee, 0xe8eef3, 0xdfe8ef],
    bushes: [0xe6edf2, 0xdfe7ee, 0xeaf0f4]
  }
};

/** 눈 없는 초겨울: 마른 풀빛 땅, 차분한 회갈색 언덕, 잎이 바랜 덤불(잎 진 나무는 나무 모델이 맡는다). */
export const BARE_WINTER_COLORS: { leaves: number[]; pine: number; ground: number; hills: number[]; bushes: number[] } = {
  leaves: [0xa99d7c, 0xa09474, 0xb0a483, 0x9c916f],
  pine: 0x4b6b55,
  ground: 0xaaa67c,
  hills: [0xa7a684, 0x9d9c7a, 0xb0ae8b, 0xa4a280],
  bushes: [0x7f8a62, 0x8a8b66, 0x76825e]
};

/** 마을 바닥 상태의 색(땅·언덕·덤불). 설경은 겨울 색, 초겨울은 BARE_WINTER_COLORS, 그 밖은 그 계절 색이고, 젖으면 깊은 톤이다. 마을 풀밭도 같은 색을 쓴다. */
export function surfaceColors(surface: VillageSurfaceState): { ground: number; hills: number[]; bushes: number[] } {
  const base = moodColors(surface.groundMood);
  const wet = surface.isWet;
  return { ground: wetHex(base.ground, wet), hills: base.hills.map((c) => wetHex(c, wet)), bushes: base.bushes.map((c) => wetHex(c, wet)) };
}

function moodColors(mood: GroundMood) {
  if (mood === "snow") return SEASON_COLORS.winter;
  if (mood === "bareWinter") return BARE_WINTER_COLORS;
  return SEASON_COLORS[mood];
}

/** 창밖 나무 잎이 흔들리는 폭(라디안, 줄기 밑을 축으로). */
const TREE_SWAY = 0.025;

/** 같은 씨앗이면 늘 같은 자리에 나무를 심는다. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * centerX는 창 가운데 x, groundY는 바깥 풀밭 높이다(창턱이 풀밭에서 1.2쯤 위에 오게 앱이 정한다).
 * trees는 나무 모델 A·Pine의 LOD2(그 순서)다. 없으면(아직 못 읽었거나 읽지 못함) 나무 없이 짓는다.
 */
export function createOutdoor(centerX: number, groundY: number, trees?: GLTF[]): Outdoor {
  const scene = new THREE.Scene();
  scene.position.y = groundY;
  scene.fog = new THREE.Fog(SKY_HORIZON, 9, 55);
  const geometries: THREE.BufferGeometry[] = [];
  const materials = new Map<number, THREE.MeshLambertMaterial>();
  const geo = <T extends THREE.BufferGeometry>(g: T) => {
    geometries.push(g);
    return g;
  };
  const mat = (color: number) => {
    let m = materials.get(color);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color });
      materials.set(color, m);
    }
    return m;
  };
  const ball = geo(new THREE.IcosahedronGeometry(1, 2));
  const ballPosition = ball.attributes.position.array;
  const ballNormal = ball.attributes.normal.array;
  const ballUv = ball.attributes.uv.array;
  const ballCount = ball.attributes.position.count;
  const matrix = new THREE.Matrix4();
  const normalMatrix = new THREE.Matrix3();
  const noTurn = new THREE.Quaternion();
  // 공 여러 개를 한 모양으로 합친다(그리는 횟수를 줄인다). 공마다 [x, y, z, 가로 반지름, 세로 반지름, 깊이 반지름].
  // 공을 복제해 three의 applyMatrix4로 옮긴 뒤 mergeGeometries로 합친 것과 같은 값을, 숫자 배열에 바로 계산해 넣는다
  // (공 수백 개를 그렇게 지으면 0.5초 넘게 JS를 막았다). 식과 계산 순서는 three의 Vector3.applyMatrix4·applyNormalMatrix와 같다.
  const balls = (parts: readonly (readonly [number, number, number, number, number, number])[]) => {
    const position = new Float32Array(parts.length * ballCount * 3);
    const normal = new Float32Array(parts.length * ballCount * 3);
    const uv = new Float32Array(parts.length * ballCount * 2);
    parts.forEach(([x, y, z, rx, ry, rz], k) => {
      matrix.compose(new THREE.Vector3(x, y, z), noTurn, new THREE.Vector3(rx, ry, rz));
      normalMatrix.getNormalMatrix(matrix);
      const m = matrix.elements;
      const n = normalMatrix.elements;
      const offset = k * ballCount * 3;
      for (let i = 0; i < ballCount * 3; i += 3) {
        const px = ballPosition[i];
        const py = ballPosition[i + 1];
        const pz = ballPosition[i + 2];
        const w = 1 / (m[3] * px + m[7] * py + m[11] * pz + m[15]);
        position[offset + i] = (m[0] * px + m[4] * py + m[8] * pz + m[12]) * w;
        position[offset + i + 1] = (m[1] * px + m[5] * py + m[9] * pz + m[13]) * w;
        position[offset + i + 2] = (m[2] * px + m[6] * py + m[10] * pz + m[14]) * w;
        const nx0 = ballNormal[i];
        const ny0 = ballNormal[i + 1];
        const nz0 = ballNormal[i + 2];
        const nx = n[0] * nx0 + n[3] * ny0 + n[6] * nz0;
        const ny = n[1] * nx0 + n[4] * ny0 + n[7] * nz0;
        const nz = n[2] * nx0 + n[5] * ny0 + n[8] * nz0;
        const scale = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        normal[offset + i] = nx * scale;
        normal[offset + i + 1] = ny * scale;
        normal[offset + i + 2] = nz * scale;
      }
      uv.set(ballUv, k * ballCount * 2);
    });
    const merged = new THREE.BufferGeometry();
    merged.setAttribute("position", new THREE.BufferAttribute(position, 3));
    merged.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    merged.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    return geo(merged);
  };
  const rnd = seeded(7);
  const pick = <T>(items: readonly T[]) => items[Math.floor(rnd() * items.length)];

  // 하늘: 안쪽을 그리는 큰 공. 위는 맑은 하늘색, 지평선 쪽은 옅게(안개와 같은 색으로 이어진다).
  const skyGeometry = geo(new THREE.SphereGeometry(90, 24, 12));
  const skyColors = new THREE.BufferAttribute(new Float32Array(skyGeometry.attributes.position.count * 3), 3);
  skyGeometry.setAttribute("color", skyColors);
  const skyShown = { top: -1, mid: -1, horizon: -1 };
  const skyTopColor = new THREE.Color();
  const skyMidColor = new THREE.Color();
  const skyHorizonColor = new THREE.Color();
  const skyPaint = new THREE.Color();
  // 지평선 → 가운데 → 위 세 색 그라데이션(여명 분홍·석양 코랄 띠가 지평선 위에 걸리고 위는 남색·하늘색으로 이어진다)
  const paintSky = (topHex: number, midHex: number, horizonHex: number) => {
    if (skyShown.top === topHex && skyShown.mid === midHex && skyShown.horizon === horizonHex) return;
    skyShown.top = topHex;
    skyShown.mid = midHex;
    skyShown.horizon = horizonHex;
    const top = skyTopColor.setHex(topHex);
    const mid = skyMidColor.setHex(midHex);
    const horizon = skyHorizonColor.setHex(horizonHex);
    const pos = skyGeometry.attributes.position;
    const c = skyPaint;
    for (let i = 0; i < pos.count; i += 1) {
      const t = THREE.MathUtils.clamp(pos.getY(i) / 45, 0, 1);
      if (t < SKY_MID_AT) c.copy(horizon).lerp(mid, t / SKY_MID_AT);
      else c.copy(mid).lerp(top, (t - SKY_MID_AT) / (1 - SKY_MID_AT));
      skyColors.setXYZ(i, c.r, c.g, c.b);
    }
    skyColors.needsUpdate = true;
  };
  paintSky(SKY_TOP, SKY_MID, SKY_HORIZON);
  const skyMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const sky = new THREE.Mesh(skyGeometry, skyMaterial);
  sky.position.set(centerX, 0, -10);
  scene.add(sky);

  // 빛: 하늘빛·풀빛 반사광과, 앞쪽 왼편 위에서 비치는 따뜻한 햇빛(창에서 보이는 쪽이 밝다)
  const hemi = new THREE.HemisphereLight(0xe4f4ff, 0x6f9f55, 1.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.7);
  sun.position.set(centerX - 8, 14, 10);
  sun.target.position.set(centerX, 0, -8);
  scene.add(sun, sun.target);

  // 풀밭
  // 계절마다 다시 칠하는 재질(풀밭·언덕·덤불)
  const seasonal = (count: number) => Array.from({ length: count }, () => new THREE.MeshLambertMaterial({ color: 0xffffff }));
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x8cc76a });
  const hillMats = seasonal(4);
  const bushMats = seasonal(3);
  const ground = new THREE.Mesh(geo(new THREE.PlaneGeometry(220, 220)), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(centerX, -0.02, -60);
  scene.add(ground);

  // 먼 언덕: 납작한 공 몇 개(안개에 옅어진다)
  for (const [i, [dx, z, sx, sy]] of (
    [
      [-22, -48, 26, 9],
      [8, -55, 30, 12],
      [30, -46, 22, 8],
      [-4, -36, 16, 4.5]
    ] as const
  ).entries()) {
    const hill = new THREE.Mesh(ball, hillMats[i]);
    hill.scale.set(sx, sy, 10);
    hill.position.set(centerX + dx, -1, z);
    scene.add(hill);
  }

  // 흔들리는 것(나무 잎, 덤불)과 흘러가는 구름
  const sway: { object: THREE.Object3D; phase: number; amount: number }[] = [];
  const clouds: THREE.Object3D[] = [];

  // 설경·초겨울에 숨기는 것(꽃)
  const notWinter: THREE.Object3D[] = [];
  // 나무 자리: 예전 둥근 나무·소나무와 같은 자리·같은 난수 순서로 정해 두고(아래 언덕·덤불·꽃 자리가 그대로이게), 모델을 다 읽으면 심는다.
  // 종류·밝기는 따로 둔 난수로 고른다. 크기는 s×1.26배다(예전 둥근 나무 높이에 맞춘 1.4배를, 새 모델이 커서 0.9배로 줄였다)
  const treeRnd = seeded(23);
  const treeSpots: { x: number; z: number; scale: number; turn: number; phase: number; species: TreeSpecies; shade: number }[] = [];
  const TREE_SCALE = 1.26;
  const tree = (x: number, z: number, s: number) => {
    const species = TREE_SPECIES[Math.floor(rnd() * TREE_SPECIES.length)];
    const turn = rnd() * Math.PI * 2;
    treeSpots.push({ x, z, scale: s * TREE_SCALE, turn, phase: rnd() * Math.PI * 2, species, shade: 0.9 + treeRnd() * 0.15 });
  };
  const pine = (x: number, z: number, s: number) => {
    treeSpots.push({
      x,
      z,
      scale: s * TREE_SCALE,
      turn: treeRnd() * Math.PI * 2,
      phase: rnd() * Math.PI * 2,
      species: TREE_SPECIES[Math.floor(treeRnd() * TREE_SPECIES.length)],
      shade: 0.9 + treeRnd() * 0.15
    });
  };

  // 나무: 가까운 줄, 먼 줄. 창 정면 가운데는 조금 비워 멀리까지 보이게 한다.
  for (let i = 0; i < 9; i += 1) {
    const x = centerX - 10 + i * 2.5 + (rnd() - 0.5) * 1.2;
    if (Math.abs(x - centerX) < 2) continue;
    tree(x, -10 - rnd() * 3, 0.9 + rnd() * 0.4);
  }
  for (let i = 0; i < 12; i += 1) {
    const x = centerX - 18 + i * 3.2 + (rnd() - 0.5) * 1.5;
    if (rnd() < 0.35) pine(x, -20 - rnd() * 8, 1.4 + rnd() * 0.5);
    else tree(x, -20 - rnd() * 8, 1.4 + rnd() * 0.5);
  }

  // 하얀 울타리
  const fenceZ = -4.6;
  const white = mat(0xf7f3ea);
  const post = geo(new THREE.BoxGeometry(0.14, 0.75, 0.06));
  const rail = geo(new THREE.BoxGeometry(24, 0.08, 0.05));
  for (const y of [0.25, 0.55]) {
    const r = new THREE.Mesh(rail, white);
    r.position.set(centerX, y, fenceZ);
    scene.add(r);
  }
  const posts: THREE.BufferGeometry[] = [];
  for (let x = centerX - 12; x <= centerX + 12; x += 0.42) posts.push(post.clone().translate(x, 0.37, fenceZ + 0.04));
  scene.add(new THREE.Mesh(geo(mergeGeometries(posts)), white));
  for (const p of posts) p.dispose();

  // 창 바로 밖 덤불과 꽃: 창 아래쪽을 채운다
  const flowerColors = [0xb98ae0, 0xf3a6c8, 0xffffff, 0xffe27a] as const;
  for (let i = 0; i < 11; i += 1) {
    const g = new THREE.Group();
    const x = centerX - 3.6 + i * 0.72 + (rnd() - 0.5) * 0.3;
    const s = 0.75 + rnd() * 0.45;
    const leaves = (
      [
        [0, 0.45, 0, 0.62],
        [-0.42, 0.32, 0.1, 0.45],
        [0.44, 0.3, -0.05, 0.47]
      ] as const
    ).map(([x, y, z, r]) => [x * s, y * s, z * s, r * s, r * s, r * s] as const);
    g.add(new THREE.Mesh(balls(leaves), bushMats[Math.floor(rnd() * bushMats.length)]));
    const flowers = Array.from({ length: 6 }, () => {
      const a = rnd() * Math.PI * 2;
      const b = rnd() * 1.1;
      const r = 0.07 * s;
      return [Math.cos(a) * Math.sin(b) * 0.6 * s, 0.45 * s + Math.cos(b) * 0.6 * s, Math.sin(a) * Math.sin(b) * 0.6 * s + 0.08, r, r, r] as const;
    });
    const bloom = new THREE.Mesh(balls(flowers), mat(pick(flowerColors)));
    g.add(bloom);
    notWinter.push(bloom);
    g.position.set(x, 0, -1.3 - rnd() * 1.2);
    scene.add(g);
    sway.push({ object: g, phase: rnd() * Math.PI * 2, amount: 0.02 });
  }

  // 구름: 하얀 공 덩어리. 하늘 높이 천천히 흘러간다.
  const cloudMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xc8d8e6, fog: false });
  for (let i = 0; i < 6; i += 1) {
    const puffs = (
      [
        [0, 0, 2.2],
        [-2.2, -0.4, 1.6],
        [2.3, -0.3, 1.7],
        [0.9, 1.0, 1.5]
      ] as const
    ).map(([x, y, r]) => [x, y, 0, r * 1.2, r * 0.8, r] as const);
    const g = new THREE.Mesh(balls(puffs), cloudMaterial);
    g.position.set(centerX - 40 + i * 14 + rnd() * 6, 13 + rnd() * 7, -48 - rnd() * 10);
    scene.add(g);
    clouds.push(g);
  }

  // 나비 둘: 날개 두 장이 팔랑이며 덤불 위를 맴돈다
  const wingGeometry = geo(new THREE.CircleGeometry(0.09, 8));
  const butterflies = [0xfff6a8, 0xffffff].map((color, i) => {
    const wingMaterial = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    const g = new THREE.Group();
    const wings = [-1, 1].map((side) => {
      const hinge = new THREE.Group();
      const wing = new THREE.Mesh(wingGeometry, wingMaterial);
      wing.rotation.x = -Math.PI / 2;
      wing.position.x = side * 0.08;
      hinge.add(wing);
      g.add(hinge);
      return { hinge, side, wingMaterial };
    });
    scene.add(g);
    return { g, wings, phase: i * 2.4 };
  });

  let surfaceShown: string | null = null;
  const paintSurface = (surface: VillageSurfaceState) => {
    const key = surfaceKey(surface);
    if (surfaceShown === key) return;
    surfaceShown = key;
    const c = surfaceColors(surface);
    groundMat.color.setHex(c.ground);
    hillMats.forEach((m, i) => m.color.setHex(c.hills[i]));
    bushMats.forEach((m, i) => m.color.setHex(c.bushes[i]));
    const bare = leavesFallen(surface);
    for (const o of notWinter) o.visible = !bare;
  };
  // 심은 나무: 종류마다 잎·줄기 인스턴스 메시. 잎은 계절 그림 칸을 그리고 설경·초겨울에는 A 잎만 숨긴다(설경의 Pine 잎은 눈 덮인 칸, 줄기는 눈 칸)
  let planted: { kit: TreeKit; foliage: { mesh: THREE.InstancedMesh; species: TreeSpecies; spots: typeof treeSpots }[]; all: THREE.InstancedMesh[] } | null = null;
  // 나무 그림(계절 칸 옮김)은 마을 나무와 함께 쓰는 것이라, 지을 때 정한 계절(여름)로 칠하지 않고 실제 계절을 받을 때(setDaylight)만 칠한다.
  // 마을에 있는 동안 창밖 장면을 다시 지어도 마을 나무의 계절이 바뀌지 않게 하려는 것이다(마을과 창밖은 늘 같은 계절을 따른다)
  let treesShown: string | null = null;
  const paintTrees = (surface: VillageSurfaceState) => {
    const key = surfaceKey(surface);
    if (!planted || treesShown === key) return;
    treesShown = key;
    planted.kit.setSurface(surface);
    const bare = leavesFallen(surface);
    for (const { mesh, species } of planted.foliage) mesh.visible = !(bare && dropsLeavesInWinter(species));
  };
  const treeMatrix = new THREE.Matrix4();
  const treeTurn = new THREE.Quaternion();
  const treeSway = new THREE.Quaternion();
  const swayEuler = new THREE.Euler();
  const treeUp = new THREE.Vector3(0, 1, 0);
  const treeAt = new THREE.Vector3();
  const treeSize = new THREE.Vector3();
  /** 그루의 행렬: 자리·방향·크기에, 잎이면 줄기 밑을 축으로 한 작은 흔들림(z·x 돌림)을 더한다. */
  const placeTree = (mesh: THREE.InstancedMesh, i: number, spot: (typeof treeSpots)[number], swayZ: number, swayX: number) => {
    treeTurn.setFromAxisAngle(treeUp, spot.turn);
    treeSway.setFromEuler(swayEuler.set(swayX, 0, swayZ));
    treeTurn.premultiply(treeSway);
    treeMatrix.compose(treeAt.set(spot.x, 0, spot.z), treeTurn, treeSize.setScalar(spot.scale));
    mesh.setMatrixAt(i, treeMatrix);
  };
  const removeTrees = () => {
    if (!planted) return;
    for (const m of planted.all) {
      scene.remove(m);
      m.dispose();
    }
    planted.kit.dispose();
    planted = null;
  };
  // 나무 심기: 종류마다 잎·줄기 인스턴스 메시(모양·그림은 불러온 모델 것을 함께 쓰고, 재질만 따로 만든다)
  if (trees) {
    const kit = buildTreeKit(trees, [2]);
    const foliage: { mesh: THREE.InstancedMesh; species: TreeSpecies; spots: typeof treeSpots }[] = [];
    const all: THREE.InstancedMesh[] = [];
    const shade = new THREE.Color();
    for (const species of TREE_SPECIES) {
      const mine = treeSpots.filter((spot) => spot.species === species);
      if (mine.length === 0) continue;
      const part = kit.part(species, 2);
      for (const which of ["foliage", "wood"] as const) {
        const mesh = new THREE.InstancedMesh(part[which].geometry, part[which].material, mine.length);
        mesh.name = `outdoor-tree-${species}-${which}`;
        mine.forEach((spot, i) => {
          placeTree(mesh, i, spot, 0, 0);
          if (which === "foliage") mesh.setColorAt(i, shade.setScalar(spot.shade));
        });
        scene.add(mesh);
        all.push(mesh);
        if (which === "foliage") foliage.push({ mesh, species, spots: mine });
      }
    }
    planted = { kit, foliage, all };
  }
  paintSurface(legacySurfaceOf("summer"));
  const cloudDay = new THREE.Color(0xc8d8e6);
  const cloudNight = new THREE.Color(0x1c2440);
  const cloudStorm = new THREE.Color(0x5a6270);
  const cloudWhite = new THREE.Color(0xffffff);
  const cloudGrey = new THREE.Color(0x8a919c);
  const flashSky = new THREE.Color(0xe8eeff);
  const cloudTint = new THREE.Color();
  const cloudLit = new THREE.Color();
  const flashMix = new THREE.Color();
  const fog = scene.fog as THREE.Fog;
  // 창 앞 비·눈이 도는 상자와 빗줄기 움직임(매번 새로 만들지 않는다)
  const fallBox: ParticleBox = { cx: centerX, cz: -6.5, y: -0.2, w: 16, h: 10, d: 11 };
  const motion: RainMotion = { tilt: 0, speed: 0, length: 0, width: 0 };

  // 빗줄기(GPU): 날씨 물체를 짓거나 셰이더를 미리 준비할 때 처음 짓는다
  let gpuRain: ReturnType<typeof createVillagePrecipitation> | null = null;
  const ensureRain = () => {
    gpuRain ??= createVillagePrecipitation("rain", 260, seededRandom(501));
    return gpuRain;
  };
  // 방을 준비할 때(창밖 장면 compile과 함께) 아직 짓지 않은 빗줄기의 셰이더도 만들게 대역을 등록한다(warmUpStandInsOf)
  registerWarmUpStandIns(scene, () => weatherStandIns([ensureRain().mesh]));

  // 날씨 물체: 처음 필요할 때 짓는다(맑은 날에는 짓지 않는다)
  let weatherLayer: ReturnType<typeof buildWeatherLayer> | null = null;
  let weatherShown: OutdoorWeather | null = null;
  const buildWeatherLayer = () => {
    const group = new THREE.Group();
    group.name = "outdoor-weather";
    const wrnd = seededRandom(91);
    // 더 띄우는 구름(같은 구름 재질). 처음에는 숨긴다
    const extraClouds: THREE.Mesh[] = [];
    const extraGeometries: THREE.BufferGeometry[] = [];
    for (let i = 0; i < EXTRA_CLOUDS; i += 1) {
      const puffs = (
        [
          [0, 0, 2.4],
          [-2.4, -0.4, 1.8],
          [2.5, -0.3, 1.9],
          [1.0, 1.1, 1.6],
          [-1.2, 0.9, 1.4]
        ] as const
      ).map(([x, y, r]) => [x, y, 0, r * 1.25, r * 0.75, r] as const);
      const g = balls(puffs);
      extraGeometries.push(g);
      const cloud = new THREE.Mesh(g, cloudMaterial);
      cloud.position.set(centerX - 44 + i * 11 + wrnd() * 5, 11 + wrnd() * 9, -40 - wrnd() * 16);
      cloud.visible = false;
      group.add(cloud);
      extraClouds.push(cloud);
    }
    // 비·눈: 창 앞 상자 안을 돈다(창밖 눈은 정면에서 보므로 판을 눕히지 않는다)
    const rain = ensureRain();
    const snow = new ParticleLayer("snow", 180, 502);
    group.add(rain.mesh, snow.mesh);
    // 무지개: 먼 언덕 너머 하늘에 걸린 아치
    const rainbowMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false
    });
    const rainbow = new THREE.Mesh(rainbowArchGeometry(0.1), rainbowMaterial);
    rainbow.name = "outdoor-rainbow";
    rainbow.position.set(centerX + 6, -4, -62);
    rainbow.scale.setScalar(34);
    rainbow.visible = false;
    group.add(rainbow);
    // 별똥별: 하늘 높이 비스듬히 가로지른다
    const meteors = new MeteorShower(2, (random) => ({
      x: centerX - 4 + random() * 26,
      y: 19 + random() * 11,
      angle: Math.PI + 0.35 + random() * 0.3,
      distance: 18 + random() * 8,
      length: 9
    }));
    const sky = new THREE.Group();
    sky.position.set(0, 0, -75);
    for (const m of meteors.meshes) sky.add(m);
    group.add(sky);
    scene.add(group);
    return { group, extraClouds, extraGeometries, rain, snow, rainbow, rainbowMaterial, meteors, rainbowOpacity: 0 };
  };
  const needsWeatherLayer = (w: OutdoorWeather) =>
    w.look.cloudCover > 0.35 || w.look.rain > 0.001 || w.look.snow > 0.001 || w.effects.rainbow || w.effects.meteors;

  return {
    scene,
    setDaylight(ambience, season, phase, weather) {
      const flash = weather?.flash ?? 0;
      if (flash > 0.001) {
        // 번개: 하늘이 희게 번쩍인다(하늘 색을 칠한 값 위에 섞어 칠한다)
        const top = flashMix.setHex(ambience.skyTop).lerp(flashSky, flash * 0.8).getHex();
        const mid = flashMix.setHex(ambience.skyMid ?? ambience.skyTop).lerp(flashSky, flash * 0.75).getHex();
        const horizon = flashMix.setHex(ambience.skyHorizon).lerp(flashSky, flash * 0.7).getHex();
        paintSky(top, mid, horizon);
      } else {
        paintSky(ambience.skyTop, ambience.skyMid ?? ambience.skyTop, ambience.skyHorizon);
      }
      (scene.fog as THREE.Fog).color.setHex(ambience.skyHorizon);
      hemi.intensity = ambience.outdoorHemiIntensity;
      sun.color.setHex(ambience.outdoorSunColor);
      sun.intensity = ambience.outdoorSunIntensity;
      // 구름 빛깔: 아침 흰 구름, 골든아워 황금, 석양 주황·분홍, 어스름 보라(cloudColor). 밤에는 어두운 남색으로 잠긴다
      cloudTint.setHex(ambience.cloudColor ?? 0xffffff);
      cloudLit.copy(cloudDay).multiply(cloudTint);
      cloudMaterial.emissive.copy(cloudNight).lerp(cloudLit, 1 - ambience.stars);
      cloudMaterial.color.copy(cloudWhite).multiply(cloudTint);
      // 안개: 날씨 안개와 여명~이른 아침 물안개(ambience.mist)를 합한 만큼 원경 안개가 창 가까이 당겨진다
      const haze = combinedFog(weather?.look.fog ?? 0, ambience.mist ?? 0);
      fog.near = FOG_CLEAR.near + (FOG_THICK.near - FOG_CLEAR.near) * haze;
      fog.far = FOG_CLEAR.far + (FOG_THICK.far - FOG_CLEAR.far) * haze;
      if (weather) {
        const look = weather.look;
        // 구름: 비·폭우일수록 회색 먹구름이 된다
        cloudMaterial.color.lerp(cloudGrey, look.cloudShade);
        cloudMaterial.emissive.lerp(cloudStorm, look.cloudShade * 0.7);
        if (flash > 0.001) cloudMaterial.emissive.lerp(flashSky, flash * 0.6);
        hemi.intensity = ambience.outdoorHemiIntensity + flash * 1.6;
        if (!weatherLayer && needsWeatherLayer(weather)) weatherLayer = buildWeatherLayer();
        weatherShown = weather;
        if (weatherLayer) {
          const extra = Math.round(EXTRA_CLOUDS * Math.max(0, Math.min(1, (look.cloudCover - 0.3) / 0.7)));
          const extraClouds = weatherLayer.extraClouds;
          for (let i = 0; i < extraClouds.length; i += 1) extraClouds[i].visible = i < extra;
          // 창밖 빗줄기 색도 하늘빛·밤·번개에 맞춘다
          if (look.rain > 0.001) weatherLayer.rain.setLight(ambience.skyHorizon, ambience.night ?? 0, flash);
        }
      } else {
        weatherShown = null;
      }
      const surface = weather?.surface ?? legacySurfaceOf(season);
      paintSurface(surface);
      paintTrees(surface);
      // 나비는 봄·여름·가을의 해가 높은 때(아침·한낮·골든아워)에만 난다(눈에 덮인 날은 날지 않는다)
      const butterfliesOut = season !== "winter" && !surface.hasSnowCover && (phase === "morning" || phase === "day" || phase === "golden_hour");
      for (const b of butterflies) b.g.visible = butterfliesOut;
    },

    update(t, dt) {
      // 나무 잎은 그루마다 다른 위상으로 줄기 밑을 축으로 살짝 흔들린다
      if (planted) {
        for (const { mesh, spots } of planted.foliage) {
          for (let i = 0; i < spots.length; i += 1) {
            const spot = spots[i];
            placeTree(mesh, i, spot, Math.sin(t * 1.1 + spot.phase) * TREE_SWAY, Math.sin(t * 0.8 + spot.phase * 1.7) * TREE_SWAY * 0.6);
          }
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
      for (const s of sway) {
        s.object.rotation.z = Math.sin(t * 1.1 + s.phase) * s.amount;
        s.object.rotation.x = Math.sin(t * 0.8 + s.phase * 1.7) * s.amount * 0.6;
      }
      for (const c of clouds) {
        c.position.x += dt * 0.35;
        if (c.position.x > centerX + 44) c.position.x -= 88;
      }
      if (weatherLayer) {
        const w = weatherShown;
        const look = w?.look;
        const layer = weatherLayer;
        // 날씨 구름은 조금 더 빨리 흐른다(폭우일수록)
        const wind = 0.45 + (look?.storm ?? 0) * 0.6;
        for (const c of layer.extraClouds) {
          c.position.x += dt * wind;
          if (c.position.x > centerX + 48) c.position.x -= 96;
        }
        const rainAmount = look?.rain ?? 0;
        layer.rain.update(t, fallBox, rainAmount, rainAmount > 0 ? rainMotion(look?.storm ?? 0, motion) : undefined);
        layer.snow.update(t, fallBox, look?.snow ?? 0);
        // 무지개는 천천히 나타나고 사라진다
        const goal = w?.effects.rainbow ? 1 : 0;
        // 배경에서 돌아온 첫 그림처럼 dt가 길어도 한 번에 건너뛰지 않게 0.1초로 자른다
        const wdt = Math.min(Math.max(dt, 0), 0.1);
        const step = wdt / 3;
        layer.rainbowOpacity = goal > layer.rainbowOpacity ? Math.min(goal, layer.rainbowOpacity + step) : Math.max(goal, layer.rainbowOpacity - step);
        layer.rainbowMaterial.opacity = 0.45 * layer.rainbowOpacity;
        layer.rainbow.visible = layer.rainbowOpacity > 0.001;
        layer.meteors.update(wdt, Boolean(w?.effects.meteors));
      }
      for (const b of butterflies) {
        const u = t * 0.45 + b.phase;
        b.g.position.set(centerX + Math.sin(u) * 2.6, 1.1 + Math.sin(u * 2.3) * 0.35, -1.6 + Math.cos(u * 0.7) * 0.9);
        b.g.rotation.y = Math.cos(u) > 0 ? 0.4 : -0.4;
        for (const w of b.wings) w.hinge.rotation.z = w.side * (0.3 + Math.abs(Math.sin(t * 14 + b.phase)) * 1.1);
      }
    },
    dispose() {
      removeTrees();
      registerWarmUpStandIns(scene, null);
      gpuRain?.dispose();
      gpuRain = null;
      if (weatherLayer) {
        weatherLayer.snow.dispose();
        weatherLayer.rainbow.geometry.dispose();
        weatherLayer.rainbowMaterial.dispose();
        weatherLayer.meteors.dispose();
        weatherLayer = null;
      }
      for (const g of new Set(geometries)) g.dispose();
      for (const m of materials.values()) m.dispose();
      for (const m of [...hillMats, ...bushMats, groundMat]) m.dispose();
      skyMaterial.dispose();
      cloudMaterial.dispose();
      for (const b of butterflies) b.wings[0].wingMaterial.dispose();
    }
  };
}
