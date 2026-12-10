import { useFrame, useThree } from "@react-three/fiber/native";
import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import { ROOM } from "@/lib/lobby3d/engine";
import { combinedFog } from "@/lib/lobby3d/weather";
import { horizonDepth, horizonScreenY, sceneCurve, worldCurveActive } from "@/lib/lobby3d/world-curve";
import { excludeFromWorldCurve } from "@/lib/lobby3d/world-curve-shader";
import { createVillagePrecipitation } from "@/lib/lobby3d/weather-fx";
import type { DaylightState } from "./lobby3d-daylight";
import { moonVisibility, skyClarity, skyCloudCoverage, skySmoothstep, sunTint, sunVisibility } from "@/lib/lobby3d/sky-dome";
import { createSkyDome } from "./sky-dome-fx";
import { ParticleLayer, rainMotion, rainbowArchGeometry, seededRandom, softDotTexture, weatherStandIns, wrapAround, type ParticleBox, type RainMotion } from "./weather-fx";

// 마을의 날씨(그리기). 마을 카메라는 낮게 내려다봐 둥근 지평선(world-curve) 위 화면 위쪽에 하늘이 보인다.
// - 하늘: 카메라에 붙은 하늘 바탕(지평선 색 → 하늘 가운데 → 위 색). 땅·건물이 깊이 검사로 지평선 아래를 덮는다.
// - 먼 하늘 물체(sky-dome-fx): 뭉게구름·별·해·달·별똥별은 화면에 붙이지 않고 세계 공간의 먼 하늘 껍질에 두어, 걷거나 시점이 바뀌면
//   먼 풍경처럼 상대 이동한다(시차). 구름은 흐릴수록 개수·크기가 늘고(뿌연 막을 씌우지 않는다), 아랫면 그늘·윗면 빛이 또렷하다.
// - 구름: 땅 위를 흘러가는 구름 그림자(InstancedMesh 하나). 구름이 많고 어두울수록 짙다. 맑은 날은 없다.
// - 밤하늘: 맑은·구름 조금인 밤은 구름이 걷히고 지평선 위 하늘에 빼곡한 별(잔별·중간 별·밝은 별, 은은히 반짝인다)과 달이 뜬다.
//   별은 맑을수록 또렷하고 흐림·비·눈·안개에는 없다(ambience.stars). 하늘을 덮은 밤은 어두운 밤구름 덩어리가 보인다. 낮·실내(마을 밖)에는 그리지 않는다.
// - 안개: 장면 안개(scene.fog, 선형). 장면은 늘 안개를 달고 있고(셰이더를 다시 짓지 않게), 맑아도 먼 땅에는 지평선 대기가 낀다.
// - 비·폭우·눈: 마을 세계 좌표에 붙은 강수 상자(땅 y=0부터 지붕·나무 위 하늘까지) 안을 GPU가 움직이는 알갱이(종류마다 그리기 1번).
//   상자는 카메라가 보는 땅 둘레를 고르지만 알갱이 자리는 세계 격자에 붙어 있어, 걸으면 눈송이 사이를 지나간다. 건물·나무 뒤는 깊이 검사로 가린다.
// - 벚꽃잎·낙엽: 카메라가 보는 땅 둘레 상자 안을 도는 알갱이(InstancedMesh 하나).
// - 번개: 짧은 환경광 섬광(lobby3d-daylight가 일으킨 state.flash). 천둥 소리는 weather-events 구독자가 붙인다.
// - 무지개·밤하늘 띠: 하늘 바탕과 같은 깊이(카메라 원거리 가까이)의 판이라 지평선 위 하늘에만 보인다(색 그라데이션이라 화면에 붙어도 어색하지 않다).
// 그림자 없음, 이 묶음의 물체는 직접 행렬을 정하고(matrixAutoUpdate 끔) 고르기(raycast)에서 빠진다.
// 묶음은 장면(GL 화면)마다 한 번 짓고 마을을 오가도 다시 쓴다(마을 밖에서는 장면에서 떼고 갱신을 멈춘다). 다시 지으면 셰이더·그림도 다시 만들어 끊긴다.
// 매 프레임 객체를 새로 만들지 않는다(상자·빗줄기 움직임 값은 만들어 둔 것에 쓴다).

/** 맑을 때 안개를 두는 거리(사실상 없음). 카메라 원거리보다 멀되 저사양 GPU mediump 정밀도 안에 둔다. */
export const FOG_OFF = 1e4;

/** 이 짙기 아래의 옅은 안개(아침 물안개, 날씨가 바뀌는 사이)는 거리를 멀리 밀어 0에서 끊김 없이 걷힌다. */
const FOG_FADE = 0.15;

/**
 * 안개 짙기(0~1)와 카메라에서 보는 땅까지 거리로 안개의 가까운 끝·먼 끝을 정한다. 짙어도 라룹이 둘레는 거의 맑다.
 * 짙기가 FOG_FADE 아래면 거리를 짙기에 반비례해 밀어내(최대 FOG_OFF) 맑음으로 이어진다. 그래서 물안개가 걷힐 때 안개가 툭 끊기지 않는다.
 */
export function villageFogRange(fog: number, distance: number): { near: number; far: number } {
  if (fog < 0.01) return { near: FOG_OFF, far: FOG_OFF + 1 };
  const push = Math.min(1, fog / FOG_FADE);
  const near = (distance * (1.3 - 0.55 * fog)) / push;
  if (near >= FOG_OFF) return { near: FOG_OFF, far: FOG_OFF + 1 };
  return { near, far: Math.min(FOG_OFF + 1, near + (distance * (3.5 - 2.25 * fog)) / push) };
}

/** 지평선 대기(맑아도 먼 땅에 끼는 옅은 안개)가 시작하는 깊이: 보는 땅까지 거리의 배수와 지평선 깊이의 비율 중 먼 쪽. */
const HAZE_NEAR_DISTANCE = 2.2;
const HAZE_NEAR_HORIZON = 0.55;

/**
 * 지평선 대기: 거의 평평한 지평선까지 보이는 먼 땅이 하늘 지평선 색(안개 색)으로 옅어져, 지평선에서 하늘 바탕과 끊김 없이 이어진다.
 * 마을 안(라룹이 둘레·건물)은 거의 맑고, 지평선 숲 띠 너머부터 옅어진다. 지평선이 끝없이 멀면(곡률이 꺼짐) 없다.
 */
export function horizonHazeRange(distance: number, horizon: number): { near: number; far: number } {
  if (!Number.isFinite(horizon) || horizon <= 0) return { near: FOG_OFF, far: FOG_OFF + 1 };
  const far = Math.min(FOG_OFF + 1, horizon);
  const near = Math.min(far * HAZE_NEAR_HORIZON * 1.5, Math.max(distance * HAZE_NEAR_DISTANCE, far * HAZE_NEAR_HORIZON));
  return { near, far };
}

/** 두 안개(날씨 안개·지평선 대기) 중 더 짙은 쪽: 가까운 끝·먼 끝 모두 가까운 값. 먼 끝은 가까운 끝보다 늘 멀다. */
export function mergeFogRange(a: { near: number; far: number }, b: { near: number; far: number }): { near: number; far: number } {
  const near = Math.min(a.near, b.near);
  return { near, far: Math.max(near + 1, Math.min(a.far, b.far)) };
}

/** 구름 그림자 진하기(0~1): 구름 양 0.3 아래는 없고, 어두운 구름일수록 짙으며 해가 약하면(밤) 옅다. */
export function cloudShadowOpacity(cloudCover: number, cloudShade: number, sunIntensity: number): number {
  const cover = Math.max(0, Math.min(1, (cloudCover - 0.3) / 0.7));
  const sun = Math.max(0, Math.min(1, sunIntensity / 1.2));
  return cover * (0.1 + 0.16 * cloudShade) * (0.35 + 0.65 * sun);
}

const CLOUD_SHADOWS = 6;
/** 강수 상자 높이(칸): 2층 건물 지붕(8칸)과 나무보다 높은 하늘에서 땅까지 내린다. 고정값이라 줌·이동에 알갱이가 튀지 않는다. */
export const PRECIPITATION_TOP = 16;
/** 강수 상자 가로·깊이를 정하는 카메라 거리 단위(칸). 이 단위로 올림해, 화면 크기가 바뀔 때만 상자 크기가 바뀐다. */
const PRECIPITATION_SPAN_STEP = 10;
/** 강수 상자 가로·깊이(카메라 거리 단위 배수). 보는 땅의 먼 끝과 화면 아래 끝 위로 높이 뜬 알갱이까지 덮고, 상자 가장자리(넘어가는 곳)는 화면 밖에 둔다. */
const PRECIPITATION_WIDTH = 0.55;
const PRECIPITATION_DEPTH = 1.5;

/** 마을 강수 상자: 보는 땅 가운데 둘레, 세계에 붙은 높이(0~PRECIPITATION_TOP)와 카메라 거리 단위로 올림한 가로·깊이. */
export function precipitationBox(targetX: number, targetZ: number, distance: number, out: ParticleBox): ParticleBox {
  const span = Math.max(2, Math.ceil(distance / PRECIPITATION_SPAN_STEP)) * PRECIPITATION_SPAN_STEP;
  out.cx = targetX;
  out.cz = targetZ;
  out.y = 0;
  out.w = span * PRECIPITATION_WIDTH;
  out.h = PRECIPITATION_TOP;
  out.d = span * PRECIPITATION_DEPTH;
  return out;
}
/** 하늘 판(카메라에 붙은 하늘 바탕·구름·무지개·별똥별)을 두는 깊이(카메라 원거리 비율). 땅·건물보다 멀어 깊이 검사로 지평선 아래가 가려진다. */
const SKY_DEPTH_RATIO = 0.9;
/** 하늘 바탕이 화면 끝 너머로 더 뻗는 비율(화면 세로 반 = 1). */
const SKY_EDGE = 1.05;

/**
 * 하늘 바탕의 네 줄 높이(화면 세로, 아래에서 위로): 화면 아래 끝, 지평선, 하늘 가운데 색, 화면 위 끝.
 * 지평선 아래는 지평선 색 하나이고, 그 위에서 화면 위 끝까지 가운데 색을 거쳐 위 색이 된다.
 */
export function skyBackdropRows(horizon: number): [number, number, number, number] {
  const h = Math.min(SKY_EDGE, Math.max(-SKY_EDGE, horizon));
  return [-SKY_EDGE, h, h + (SKY_EDGE - h) * 0.45, SKY_EDGE];
}

const smoothstep = (lo: number, hi: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/** 밤에 하늘 구름이 걷히는 정도(0 낮 ~ 1 밤). 노을·어스름(밤 정도 0.1~0.65) 동안 부드럽게 넘어간다. */
export function skyCloudNightFade(night: number): number {
  return smoothstep(0.1, 0.65, night);
}

/** 하늘을 덮은 날씨(흐림·비·눈)로 보는 구름 양. 이만큼 넘으면 밤에도 어두운 밤구름이 남는다. */
const NIGHT_CLOUD_COVER = 0.9;
/** 하늘 구름층 불투명도(낮). 구름 양(맑음 드문 뭉게구름 ~ 흐림 연속 구름층)은 셰이더 문턱이 정하고, 구름 자체는 또렷하다. */
export const SKY_CLOUD_OPACITY = 0.96;
/** 하늘을 덮은 밤의 구름이 낮 불투명도에서 남는 몫(어두운 밤구름 덩어리가 또렷이 보인다). */
const NIGHT_CLOUD_KEEP = 0.9;

/**
 * 하루의 때까지 본 하늘 구름 불투명도(0~1). 맑거나 구름 조금인 밤은 구름이 걷히고(별·달이 주인공), 하늘을 덮은 밤(흐림·비·눈)은
 * 어두운 밤구름 덩어리로 남는다. night는 날씨와 상관없는 밤 정도(ambience.night)다.
 */
export function skyCloudOpacityAt(cloudCover: number, night: number): number {
  const keep = cloudCover >= NIGHT_CLOUD_COVER ? NIGHT_CLOUD_KEEP : 0;
  return SKY_CLOUD_OPACITY * (1 - skyCloudNightFade(night) * (1 - keep));
}

/** 구름 빛깔: 맑은 날 흰 뭉게구름(그늘 옅은 회청), 먹구름일수록(cloudShade) 빛 회색·그늘 짙은 회청, 밤에는 밤하늘빛에 잠긴다. */
const CLOUD_GREY_LIT = 0xb4bac4;
const CLOUD_GREY_SHADE = 0x535b68;
const CLOUD_CLEAR_SHADE = 0xc3cfe0;

const FLASH_COLOR = 0xdde6ff;
const FLASH_INTENSITY = 2.2;

/** 꽃잎·낙엽 양이 바뀌는 빠르기(초당). */
const FLUTTER_RATE = 0.4;
/** 무지개·밤하늘 띠가 바뀌는 빠르기(초당). */
const SKY_RATE = 0.35;
/** 해가 낮을 때 하늘 띠 그라데이션의 가장 진한 불투명도(bandGlow 1일 때). */
const BAND_GLOW_OPACITY = 0.42;

const approach = (value: number, goal: number, step: number) => (goal > value ? Math.min(goal, value + step) : Math.max(goal, value - step));

/** 마을 날씨 물체. three만 쓰므로 테스트에서 react-three-fiber 없이 지어 움직여 볼 수 있다. */
export function createVillageWeather() {
  const group = new THREE.Group();
  group.name = "village-weather";
  group.matrixAutoUpdate = false;

  // 구름 그림자: 납작한 판, 가운데가 진한 둥근 그림
  const shadowMap = softDotTexture(64, 0.15);
  // 원형 그림 밖 투명한 모서리는 래스터화하지 않는다. 구름 그림자는 수십 칸으로 커지므로, 둥근 지평선에서 가운데가 굽은 땅 밑으로
  // 처지지 않게 고리 여러 겹(가운데 반지름 0)으로 나눈다
  const shadowGeometry = new THREE.RingGeometry(0, 0.5, 16, 6);
  shadowGeometry.rotateX(-Math.PI / 2);
  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x0c1420,
    map: shadowMap,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  const shadows = new THREE.InstancedMesh(shadowGeometry, shadowMaterial, CLOUD_SHADOWS);
  shadows.name = "weather-cloud-shadows";
  shadows.frustumCulled = false;
  shadows.matrixAutoUpdate = false;
  shadows.raycast = () => {};
  shadows.visible = false;
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const shadowRnd = seededRandom(311);
  const shadowSeeds = Array.from({ length: CLOUD_SHADOWS }, () => ({ x: shadowRnd() * 200, z: shadowRnd() * 200, size: 0.35 + shadowRnd() * 0.3, stretch: 1.2 + shadowRnd() * 0.6 }));
  group.add(shadows);

  // 알갱이
  // 비는 땅(상자 바닥 y=0)에 닿은 자리에 튐 고리를 함께 그린다(같은 그리기 1번)
  const rain = createVillagePrecipitation("rain", 1000, seededRandom(401), { splash: true });
  const snow = createVillagePrecipitation("snow", 900, seededRandom(402));
  const petals = new ParticleLayer("petal", 42, 403);
  const leaves = new ParticleLayer("leaf", 38, 404);
  group.add(rain.mesh, snow.mesh, petals.mesh, leaves.mesh);

  // 번개 섬광: 환경광(환경광은 셰이더 종류를 바꾸지 않는다)
  const flashLight = new THREE.AmbientLight(FLASH_COLOR, 0);
  flashLight.matrixAutoUpdate = false;
  group.add(flashLight);

  // 하늘 띠: 카메라 앞 SKY_DEPTH 거리의 판들을 담은 묶음. 좌표는 화면 세로 반을 1로 둔 값(가로는 화면 비율만큼)이다.
  // 묶음의 행렬은 그리기 직전(onBeforeRender, 카메라가 이번 프레임 자리로 옮겨진 뒤) 카메라를 따라 정하고,
  // 묶음 아래 세계 행렬을 three의 방식(부모 × 자기)대로 다시 계산한다. 그래서 카메라를 한 프레임 늦게 따라가지 않는다.
  const skyGroup = new THREE.Group();
  skyGroup.name = "weather-sky";
  skyGroup.matrixAutoUpdate = false;
  const camAt = new THREE.Vector3();
  const camTurn = new THREE.Quaternion();
  const camSize = new THREE.Vector3();
  const followCamera = (camera: THREE.Camera) => {
    const cam = camera as THREE.PerspectiveCamera;
    const depth = (cam.far ?? 200) * SKY_DEPTH_RATIO;
    const half = depth * Math.tan(((cam.fov ?? ROOM.fovDeg) * Math.PI) / 360);
    cam.matrixWorld.decompose(camAt, camTurn, camSize);
    skyGroup.quaternion.copy(camTurn);
    skyGroup.position.set(0, 0, -depth).applyQuaternion(camTurn).add(camAt);
    skyGroup.scale.set(half, half, 1);
    skyGroup.updateMatrix();
    skyGroup.updateMatrixWorld(true);
  };
  const attachToCamera = (object: THREE.Object3D) => {
    object.matrixAutoUpdate = false;
    object.frustumCulled = false;
    object.renderOrder = 1000;
    object.raycast = () => {};
    object.onBeforeRender = (_renderer, _scene, camera) => followCamera(camera);
    // 카메라에 붙은 판은 둥근 지평선으로 굽히지 않는다
    const material = (object as THREE.Mesh).material;
    if (material) for (const m of Array.isArray(material) ? material : [material]) excludeFromWorldCurve(m);
  };
  // 하늘 띠: 화면 위 가장자리가 진하고 아래로 투명해진다(꼭짓점 색의 알파). 색은 위(하늘 위)에서 아래(하늘 가운데)로 꼭짓점 색으로 칠한다.
  // 밤에는 짙고, 여명·아침·골든아워·석양·어스름에는 은은한 그라데이션(bandGlow)으로만 보인다.
  const bandGeometry = new THREE.PlaneGeometry(2, 0.75, 1, 6);
  bandGeometry.translate(0, 1 - 0.75 / 2 + 0.02, 0);
  const bandColors: number[] = [];
  const bandMix: number[] = [];
  const bandPos = bandGeometry.attributes.position;
  for (let i = 0; i < bandPos.count; i += 1) {
    const t = Math.max(0, Math.min(1, (bandPos.getY(i) - 0.27) / 0.75));
    bandColors.push(1, 1, 1, Math.pow(t, 1.6));
    // 0이면 하늘 위 색, 1이면 하늘 가운데 색
    bandMix.push(1 - Math.max(0, Math.min(1, (bandPos.getY(i) - 0.27) / 0.75)));
  }
  const bandColor = new THREE.Float32BufferAttribute(bandColors, 4);
  bandGeometry.setAttribute("color", bandColor);
  const bandMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const bandShown = { top: -1, mid: -1 };
  const bandTop = new THREE.Color();
  const bandMid = new THREE.Color();
  const bandPaint = new THREE.Color();
  /** 하늘 띠 색을 바꾼다(색이 바뀔 때만 꼭짓점 색 14개를 다시 올린다. 셰이더는 그대로다). */
  const paintBand = (top: number, mid: number) => {
    if (bandShown.top === top && bandShown.mid === mid) return;
    bandShown.top = top;
    bandShown.mid = mid;
    bandTop.setHex(top);
    bandMid.setHex(mid);
    for (let i = 0; i < bandMix.length; i += 1) {
      bandPaint.copy(bandTop).lerp(bandMid, bandMix[i]);
      bandColor.setXYZ(i, bandPaint.r, bandPaint.g, bandPaint.b);
    }
    bandColor.needsUpdate = true;
  };
  const band = new THREE.Mesh(bandGeometry, bandMaterial);
  band.name = "weather-night-band";
  attachToCamera(band);
// 하늘 바탕: 화면 전체를 덮는 판(가장 먼저 그린다). 지평선(곡률로 굽은 땅이 끝나는 화면 높이) 아래는 지평선 색이고,
  // 위로 갈수록 하늘 가운데·위 색이다. 땅·건물이 더 가까워 깊이 검사로 지평선 아래를 덮는다. 꼭짓점 8개의 자리·색만 바꾼다(셰이더는 그대로)
  const backdropGeometry = new THREE.BufferGeometry();
  const backdropPos = new THREE.Float32BufferAttribute(new Float32Array(8 * 3), 3);
  const backdropColor = new THREE.Float32BufferAttribute(new Float32Array(8 * 3), 3);
  backdropGeometry.setAttribute("position", backdropPos);
  backdropGeometry.setAttribute("color", backdropColor);
  backdropGeometry.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6, 6, 5, 7]);
  const backdropMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const backdrop = new THREE.Mesh(backdropGeometry, backdropMaterial);
  backdrop.name = "weather-sky-backdrop";
  attachToCamera(backdrop);
  backdrop.renderOrder = -1000;
  // 처음 움직일 때(update) 칠하고 보인다
  backdrop.visible = false;
  const backdropShown = { horizon: NaN, aspect: NaN, top: -1, mid: -1, low: -1 };
  const backdropPaint = new THREE.Color();
  /** 하늘 바탕의 줄 높이(지평선 h)와 색(아래 지평선 색 → 가운데 → 위)을 바꾼다. 바뀐 것만 다시 올린다. */
  const paintBackdrop = (horizon: number, aspectNow: number, top: number, mid: number, low: number) => {
    const h = Math.min(SKY_EDGE, Math.max(-SKY_EDGE, horizon));
    if (Math.abs(h - backdropShown.horizon) > 0.002 || aspectNow !== backdropShown.aspect) {
      backdropShown.horizon = h;
      backdropShown.aspect = aspectNow;
      const rows = skyBackdropRows(h);
      const x = Math.max(0.1, aspectNow) * SKY_EDGE;
      for (let r = 0; r < 4; r += 1) {
        backdropPos.setXYZ(r * 2, -x, rows[r], 0);
        backdropPos.setXYZ(r * 2 + 1, x, rows[r], 0);
      }
      backdropPos.needsUpdate = true;
    }
    if (top !== backdropShown.top || mid !== backdropShown.mid || low !== backdropShown.low) {
      backdropShown.top = top;
      backdropShown.mid = mid;
      backdropShown.low = low;
      const colors = [low, low, mid, top];
      for (let r = 0; r < 4; r += 1) {
        backdropPaint.setHex(colors[r]);
        backdropColor.setXYZ(r * 2, backdropPaint.r, backdropPaint.g, backdropPaint.b);
        backdropColor.setXYZ(r * 2 + 1, backdropPaint.r, backdropPaint.g, backdropPaint.b);
      }
      backdropColor.needsUpdate = true;
    }
  };
  // 먼 하늘 껍질: 구름·별·해·달·별똥별(세계 공간, 걸으면 시차가 생긴다)
  const dome = createSkyDome();
  group.add(dome.group);
  const cloudLit = new THREE.Color();
  const cloudShade = new THREE.Color();
  const cloudRim = new THREE.Color();
  const cloudNightLit = new THREE.Color();
  const cloudNightShade = new THREE.Color();
  const cloudHaze = new THREE.Color();
  const domeInput = {
    t: 0,
    dt: 0,
    horizon: 0,
    stars: 0,
    cloudCoverage: 0,
    cloudOpacity: 0,
    cloudLit,
    cloudShade,
    cloudRim,
    cloudHaze,
    cloudSunLight: 0,
    wind: 1,
    sun: { azimuth: 180, elevation: 0, noonElevation: 53 },
    sunStrength: 0,
    sunDisc: 0xffffff,
    sunGlow: 0xffffff,
    moonStrength: 0,
    meteors: false
  };
  // 무지개: 화면 위쪽을 가로지르는 아치
  const rainbowMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false
  });
  const rainbow = new THREE.Mesh(rainbowArchGeometry(0.12), rainbowMaterial);
  rainbow.name = "weather-rainbow";
  attachToCamera(rainbow);
  let aspect = 0.5;
  const sky = [backdrop, band, rainbow];
  for (const o of sky) skyGroup.add(o);
  group.add(skyGroup);
  for (const o of [band, rainbow]) o.visible = false;

  const state = { time: 0, petals: 0, leaves: 0, rainbow: 0, night: 0, glow: 0, stars: 0, aspect: -1 };
  const box: ParticleBox = { cx: 0, cz: 0, y: 0, w: 0, h: 0, d: 0 };
  const flutterBox: ParticleBox = { cx: 0, cz: 0, y: 0, w: 0, h: 0, d: 0 };
  const motion: RainMotion = { tilt: 0, speed: 0, length: 0, width: 0 };
  const target = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const fogColor = new THREE.Color();
  const lookPoint = new THREE.Vector3();
  const skyFlash = new THREE.Color();
  const flashSky = new THREE.Color(FLASH_COLOR);

  /** 카메라가 보는 땅의 점과 거리(카메라 행렬에서). 땅을 보지 않으면 카메라 아래를 쓴다. */
  const groundTarget = (camera: THREE.Camera) => {
    camera.getWorldDirection(forward);
    const pos = camera.position;
    if (forward.y < -0.05) {
      const horizontal = forward.x * forward.x + forward.z * forward.z;
      const aimDepth = ((sceneCurve.z - pos.x) * forward.x + (sceneCurve.w - pos.z) * forward.z) / horizontal;
      const s = worldCurveActive() && aimDepth > 0 && Number.isFinite(aimDepth) ? aimDepth : -pos.y / forward.y;
      target.copy(pos).addScaledVector(forward, s);
      return s;
    }
    target.set(pos.x, 0, pos.z);
    return Math.max(10, pos.y);
  };

  return {
    group,
    /** 짧은 섬광·별똥별 동안만 활성 속도로 그린다. 지속 날씨는 정지 프레임에서도 진행된다. */
    animating(): boolean {
      return dome.meteors.active || flashLight.intensity > 0;
    },
    /** 개발 화면: 별똥별을 바로 하나 띄운다. */
    launchMeteor() {
      dome.meteors.launch();
    },
    /**
     * 처음 지은 때의 모습으로 되돌린다(마을에 다시 들어올 때). 시간·꽃잎·낙엽·무지개·밤하늘 띠를 0부터 다시 늘려 새로 지은 것과 같이 나타나고,
     * 날던 별똥별·섬광은 지운다. 도형·재질·그림은 그대로 둔다.
     */
    reset() {
      Object.assign(state, { time: 0, petals: 0, leaves: 0, rainbow: 0, night: 0, glow: 0, stars: 0, aspect: -1 });
      dome.reset();
      backdrop.visible = false;
      aspect = 0.5;
      flashLight.intensity = 0;
      shadowMaterial.opacity = 0;
      shadows.visible = false;
      rain.update(0, box, 0);
      snow.update(0, box, 0);
      petals.update(0, flutterBox, 0);
      leaves.update(0, flutterBox, 0);
      bandMaterial.opacity = 0;
      rainbowMaterial.opacity = 0;
      for (const o of [band, rainbow]) o.visible = false;
    },
    /** 셰이더를 미리 컴파일할 대역(숨긴 비·눈·꽃잎·낙엽·구름 그림자·하늘 띠·무지개·별똥별). 장면에 붙이지 않고 버린다. */
    warmUpStandIns(): THREE.Object3D[] {
      return weatherStandIns([shadows, rain.mesh, snow.mesh, petals.mesh, leaves.mesh, backdrop, band, rainbow, ...dome.objects()]);
    },
    update(daylight: DaylightState, camera: THREE.Camera, delta: number, fog: THREE.Fog | null) {
      const dt = Math.min(Math.max(delta, 0), 0.1);
      state.time += dt;
      const t = state.time;
      const look = daylight.weather;
      const effects = daylight.target.weather?.effects;
      const a = daylight.ambience;
      const distance = groundTarget(camera);
      const cam = camera as THREE.PerspectiveCamera;
      if (cam.aspect && cam.aspect !== state.aspect) {
        state.aspect = cam.aspect;
        aspect = cam.aspect;
        band.scale.set(aspect, 1, 1);
        band.updateMatrix();
        // 무지개는 화면 폭보다 조금 크게, 꼭대기가 화면 위 끝 조금 아래에 오게
        const radius = Math.max(0.85, aspect * 1.25);
        rainbow.position.set(0, 0.9 - radius, 0);
        rainbow.scale.setScalar(radius);
        rainbow.updateMatrix();
      }

      // 안개: 하늘 지평선 색(날씨를 덧씌운 값)으로, 카메라 거리에 맞춰. 여명~이른 아침에는 맑아도 옅은 물안개(ambience.mist)가 더해진다.
      // 맑아도 먼 땅은 지평선 대기로 옅어져 지평선에서 하늘 바탕(지평선 색)과 이어진다
      camera.getWorldDirection(forward);
      lookPoint.copy(camera.position).add(forward);
      if (fog) {
        const haze = horizonHazeRange(distance, horizonDepth(camera.position, lookPoint));
        const range = mergeFogRange(villageFogRange(combinedFog(look.fog, a.mist ?? 0), distance), haze);
        fog.near = range.near;
        fog.far = range.far;
        fog.color.copy(fogColor.setHex(a.skyHorizon));
      }

      // 구름 그림자: 땅 위를 바람 따라 흘러간다(카메라 둘레 넓은 상자 안에서 감싼다)
      const shadowOpacity = cloudShadowOpacity(look.cloudCover, look.cloudShade, a.outdoorSunIntensity);
      shadowMaterial.opacity = shadowOpacity;
      shadows.visible = shadowOpacity > 0.005;
      if (shadows.visible) {
        const w = distance * 2.2;
        const d = distance * 3;
        const m = shadows.instanceMatrix.array as Float32Array;
        const wind = 0.6 + look.storm * 1.4;
        for (let i = 0; i < shadowSeeds.length; i += 1) {
          const seed = shadowSeeds[i];
          const size = seed.size * distance;
          const o = i * 16;
          m.fill(0, o, o + 16);
          m[o] = size * seed.stretch;
          m[o + 5] = 1;
          m[o + 10] = size;
          m[o + 12] = wrapAround(seed.x + t * wind, target.x, w);
          m[o + 13] = 0.05;
          m[o + 14] = wrapAround(seed.z + t * wind * 0.3, target.z - distance * 0.3, d);
          m[o + 15] = 1;
        }
        shadows.instanceMatrix.needsUpdate = true;
      }

      // 비·눈: 세계에 붙은 강수 상자(보는 땅 둘레, 땅부터 지붕 위 하늘까지)
      precipitationBox(target.x, target.z, distance, box);
      rain.update(t, box, look.rain, look.rain > 0 ? rainMotion(look.storm, motion) : undefined);
      // 빗줄기 색: 하늘(지평선) 색을 조금 섞고 밤에는 어둡게, 번개 때는 번쩍인다
      if (look.rain > 0) rain.setLight(a.skyHorizon, a.night ?? a.stars, daylight.flash ?? 0);
      snow.update(t, box, look.snow);
      // 꽃잎·낙엽: 계절 연출. 천천히 늘고 준다(화면 위쪽인 먼 쪽으로 더 넓게, 가까운 쪽은 좁게)
      state.petals = approach(state.petals, effects?.petals ? 1 : 0, dt * FLUTTER_RATE);
      state.leaves = approach(state.leaves, effects?.leaves ? 1 : 0, dt * FLUTTER_RATE);
      flutterBox.cx = target.x;
      flutterBox.cz = target.z - distance * 0.3;
      flutterBox.y = 0;
      flutterBox.w = distance * 0.55;
      flutterBox.h = distance * 0.3;
      flutterBox.d = distance;
      petals.update(t, flutterBox, state.petals);
      leaves.update(t, flutterBox, state.leaves);

      // 번개 섬광
      flashLight.intensity = FLASH_INTENSITY * (daylight.flash ?? 0);

      // 하늘 바탕: 지금 카메라에서 굽은 땅의 지평선 높이에 맞춰 칠한다(곡률이 꺼진 때는 수평선)
      const horizon = horizonScreenY(camera.position, lookPoint, cam.fov ?? ROOM.fovDeg);
      const flash = daylight.flash ?? 0;
      const flashed = (hex: number) => (flash > 0.001 ? skyFlash.setHex(hex).lerp(flashSky, flash * 0.7).getHex() : hex);
      paintBackdrop(horizon, aspect, flashed(a.skyTop), flashed(a.skyMid ?? a.skyTop), flashed(a.skyHorizon));
      backdrop.visible = true;
      // 하늘 구름층(먼 하늘 껍질의 셰이더 구름): 구름 양이 늘수록 드문 뭉게구름 → 하늘을 덮은 연속 구름층(은은한 명암 굴곡)이 된다.
      // 아침 흰 구름·노을 빛깔(cloudColor), 먹구름은 회색·짙은 회청 그늘, 지평선 쪽은 지평선 빛(대기)에 녹는다.
      // 맑은·구름 조금인 밤은 걷히고 하늘을 덮은 밤은 밤하늘빛에 잠긴 어두운 구름층이다
      const night = a.night ?? a.stars;
      const nightFade = skyCloudNightFade(night);
      const precipitation = Math.max(look.rain, look.snow);
      const grey = Math.min(1, look.cloudShade * 1.25);
      cloudLit.setHex(a.cloudColor ?? 0xffffff).lerp(skyFlash.setHex(CLOUD_GREY_LIT), grey);
      cloudShade.setHex(a.cloudColor ?? 0xffffff).multiply(skyFlash.setHex(CLOUD_CLEAR_SHADE)).lerp(skyFlash.setHex(CLOUD_GREY_SHADE), grey);
      cloudNightLit.setHex(a.skyMid ?? a.skyTop).lerp(skyFlash.setHex(0x6a7590), 0.35);
      cloudNightShade.setHex(a.skyMid ?? a.skyTop).multiplyScalar(0.55);
      const nightMix = Math.max(0.75 * a.stars, 0.92 * nightFade);
      cloudLit.lerp(cloudNightLit, nightMix);
      cloudShade.lerp(cloudNightShade, nightMix);
      cloudRim.copy(cloudLit).lerp(skyFlash.setHex(0xffffff), (0.55 - 0.4 * grey) * (1 - nightMix));
      if (flash > 0.001) {
        cloudLit.lerp(flashSky, flash * 0.6);
        cloudShade.lerp(flashSky, flash * 0.4);
      }
      domeInput.cloudOpacity = horizon < 0.95 ? skyCloudOpacityAt(look.cloudCover, night) : 0;
      domeInput.cloudCoverage = skyCloudCoverage(look.cloudCover, precipitation);
      cloudHaze.setHex(flashed(a.skyHorizon));
      // 햇빛(해 쪽 하이라이트·그늘 대비): 해가 높을수록, 먹구름일수록 약하다. 밤은 0
      domeInput.cloudSunLight = skySmoothstep(-4, 10, daylight.sun.elevation) * (1 - 0.6 * grey) * (1 - nightMix);
      domeInput.wind = 0.6 + look.storm * 1.4;

      // 하늘 띠: 밤하늘(a.stars가 클 때)과 해가 낮을 때의 은은한 그라데이션(여명·아침·골든아워·석양·어스름), 무지개
      state.night = approach(state.night, a.stars > 0.05 ? a.stars : 0, dt * SKY_RATE);
      state.glow = approach(state.glow, a.bandGlow ?? 0, dt * SKY_RATE);
      paintBand(a.skyTop, a.skyMid ?? a.skyTop);
      // 그라데이션만일 때는 땅·화면 글자가 가려지지 않게 옅게(최대 0.42) 둔다
      bandMaterial.opacity = Math.max(0.8 * state.night, BAND_GLOW_OPACITY * state.glow);
      band.visible = bandMaterial.opacity > 0.004;
      // 별: 별이 보이는 정도(맑은 밤 1, 구름 조금 0.5, 흐림·비·눈·안개 0)를 천천히 따르고, 지평선 위 하늘에만 뜬다
      state.stars = approach(state.stars, a.stars > 0.05 ? a.stars : 0, dt * SKY_RATE);
      // 해·달: 하늘이 트인 정도(clarity)로 흐림·비·눈·안개에 가린다. 해는 해가 떠 있을 때, 달은 밤에만
      const clarity = skyClarity(look);
      const sunNow = daylight.sun;
      const tintNow = sunTint(sunNow.elevation, sunNow.azimuth > 180);
      domeInput.t = t;
      domeInput.dt = dt;
      domeInput.horizon = horizon;
      domeInput.stars = state.stars;
      domeInput.sun.azimuth = sunNow.azimuth;
      domeInput.sun.elevation = sunNow.elevation;
      domeInput.sun.noonElevation = sunNow.noonElevation ?? 53;
      domeInput.sunStrength = sunVisibility(sunNow.elevation, clarity);
      domeInput.sunDisc = tintNow.disc;
      domeInput.sunGlow = tintNow.glow;
      domeInput.moonStrength = moonVisibility(night, clarity);
      domeInput.meteors = Boolean(effects?.meteors);
      dome.update(domeInput);
      state.rainbow = approach(state.rainbow, effects?.rainbow ? 1 : 0, dt * SKY_RATE);
      rainbowMaterial.opacity = 0.38 * state.rainbow;
      rainbow.visible = state.rainbow > 0.005;
    },
    /** 마을을 떠날 때 안개를 걷는다. */
    clearFog(fog: THREE.Fog | null) {
      if (!fog) return;
      fog.near = FOG_OFF;
      fog.far = FOG_OFF + 1;
    },
    dispose() {
      shadowGeometry.dispose();
      shadowMaterial.dispose();
      shadowMap.dispose();
      shadows.dispose();
      for (const layer of [rain, snow, petals, leaves]) layer.dispose();
      bandGeometry.dispose();
      bandMaterial.dispose();
      backdropGeometry.dispose();
      backdropMaterial.dispose();
      rainbow.geometry.dispose();
      rainbowMaterial.dispose();
      dome.dispose();
    }
  };
}

export type VillageWeatherFx = ReturnType<typeof createVillageWeather>;

/** 장면에 늘 다는 안개(처음에는 아주 멀다). 마을에서만 VillageWeather가 가깝게 당긴다. */
export function useSceneFog(scene: THREE.Scene): void {
  useLayoutEffect(() => {
    const fog = new THREE.Fog(0x000000, FOG_OFF, FOG_OFF + 1);
    scene.fog = fog;
    return () => {
      if (scene.fog === fog) scene.fog = null;
    };
  }, [scene]);
}

interface VillageWeatherProps {
  daylight: DaylightState;
  /** 마을에 있는지. 아니면 날씨 묶음을 장면에서 떼고 갱신을 멈춘다(묶음은 버리지 않고 다음 마을 방문에 다시 쓴다). 기본은 true. */
  active?: boolean;
  /** 날씨가 빨리 움직이는 중인지 화면 그리기 루프가 묻는 곳 */
  activity?: MutableRefObject<(() => boolean) | null>;
  /** 셰이더를 미리 컴파일할 대역을 만드는 함수를 두는 곳(방·마을 준비 때 화면이 부른다) */
  standIns?: MutableRefObject<(() => THREE.Object3D[]) | null>;
  /** 개발 화면: 별똥별 바로 띄우기 요청 번호(바뀔 때마다 하나) */
  meteorRequest?: number;
}

/** 마을 날씨. 늘 마운트해 두고 마을에서만 장면에 붙인다(방·가게 안은 밖이 검다). 묶음은 마운트할 때 한 번 짓고 언마운트할 때 버린다. */
export function VillageWeather({ daylight, active = true, activity, standIns, meteorRequest = 0 }: VillageWeatherProps) {
  const { scene } = useThree();
  const fx = useMemo(() => createVillageWeather(), []);
  // 별똥별 요청: 마을에 있는 동안 번호가 바뀌면 하나 띄운다. 마을에 들어올 때 요청이 있었으면(0이 아니면) 들어오며 하나 띄운다(예전에 마을마다 새로 지을 때와 같다)
  const request = useRef({ latest: meteorRequest, shown: meteorRequest });
  request.current.latest = meteorRequest;
  useEffect(() => {
    const r = request.current;
    if (r.shown === meteorRequest) return;
    r.shown = meteorRequest;
    if (active && meteorRequest > 0) fx.launchMeteor();
  }, [fx, meteorRequest, active]);
  // 마을에 들어오면 처음 지은 모습으로 되돌려 붙이고(꽃잎·무지개·밤하늘이 0부터 다시 나타난다), 나가면 떼고 안개를 걷는다
  useLayoutEffect(() => {
    if (!active) return;
    fx.reset();
    if (request.current.latest > 0) fx.launchMeteor();
    scene.add(fx.group);
    if (activity) activity.current = fx.animating;
    return () => {
      scene.remove(fx.group);
      if (activity && activity.current === fx.animating) activity.current = null;
      fx.clearFog(scene.fog instanceof THREE.Fog ? scene.fog : null);
    };
  }, [fx, active, activity, scene]);
  useEffect(() => {
    if (!standIns) return;
    const make = () => fx.warmUpStandIns();
    standIns.current = make;
    return () => {
      if (standIns.current === make) standIns.current = null;
    };
  }, [fx, standIns]);
  useEffect(() => () => fx.dispose(), [fx]);
  useFrame((state, delta) => {
    if (!active) return;
    fx.update(daylight, state.camera, delta, scene.fog instanceof THREE.Fog ? scene.fog : null);
  });
  return null;
}
