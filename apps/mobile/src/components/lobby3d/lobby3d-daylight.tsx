import { RoomFrame } from "@/lib/lobby3d/room-frame";
import { useFrame } from "@react-three/fiber/native";
import { useEffect, useMemo, type MutableRefObject } from "react";
import * as THREE from "three";
import { ROOM } from "@/lib/lobby3d/engine";
import { blendAmbience, windowLightPanes, type Ambience, type Daylight, type SunPosition } from "@/lib/lobby3d/daylight";
import { WINDOW_OPENING, currentFurnitureLayout } from "@/lib/lobby3d/furniture-layout";
import { viewWindow, type LobbyLayout, type WallPlacementData } from "@/lib/lobby3d/lobby-layout";
import { LIGHTNING_SECONDS, blendWeatherLook, lightningEnvelope, nextLightningDelay, weatherLookOf, type WeatherLook } from "@/lib/lobby3d/weather";
import { emitLightningFlash, takeLightningRequest } from "@/lib/lobby3d/weather-events";
import { surfaceKey } from "@/lib/lobby3d/village-surface";

// 시각에 따른 방의 빛. 방 조명 색·세기, 구운 방에 곱하는 색, 바닥의 창문 빛, 밤의 천장 조명을 맡는다.
// 시각이 바뀌면 그때 보이던 색감에서 새 색감으로 TRANSITION_SECONDS 동안 부드럽게 넘어간다. 창밖 풍경은 이 상태를 읽어 lobby3d-furniture가 그린다.
// 천장 조명은 보이지 않는 등이다(앞이 트인 방이라 천장이 없다). 켜지면 방 전체가 따뜻하게 밝고, 가장자리(바닥 끝, 벽 위쪽과 양 끝)만 빛이 덜 닿아 어둡다.

/** 새 색감으로 넘어가는 시간(초). */
const TRANSITION_SECONDS = 1.5;
/** 날씨가 바뀌었을 때 넘어가는 시간(초). 구름이 몰려오듯 천천히 바뀐다. */
export const WEATHER_TRANSITION_SECONDS = 4;
/** 번개가 칠 때 방 환경광에 더하는 세기(마을은 lobby3d-weather가 따로 비춘다). */
const ROOM_FLASH_INTENSITY = 0.6;

/** 매 프레임 지금 보이는 색감. 창밖 풍경도 함께 읽는다. */
export interface DaylightState {
  ambience: Ambience;
  /** 천장 조명 켜짐 정도(0~1). 켜고 끌 때 부드럽게 바뀐다. */
  ceiling: number;
  target: Daylight;
  /** 넘어가기 시작할 때의 색감·천장 조명과 지난 정도(0~1). 매 프레임 조금씩 다가가면 반올림 때문에 색이 끝까지 가지 못해, 시작 값에서 섞는다. */
  from: Ambience;
  fromCeiling: number;
  progress: number;
  shownTarget: Daylight;
  /** 지금 창문 빛을 비추는 해 자리. 넘어가는 동안 앞뒤 해 자리 사이를 옮겨 가 창문 빛이 튀지 않는다. */
  sun: SunPosition;
  fromSun: SunPosition;
  /** 창 안쪽 크기. 가구 묶음의 창밖 판(windowView)에서 잰 값이 오면 그것을 쓰고, 그 전에는 WINDOW_OPENING이다. */
  opening: { width: number; height: number };
  /** 지금 보이는 날씨 장면 값(안개·구름·비·눈). 색감과 함께 넘어간다. */
  weather: WeatherLook;
  fromWeather: WeatherLook;
  /** 이번에 넘어가는 시간(초). 날씨가 바뀌면 더 길다. */
  duration: number;
  /** 번개 섬광 밝기(0~1)와 섬광이 시작된 뒤 지난 시간(초, 없으면 -1), 다음 번개까지 남은 시간(초). */
  flash: number;
  flashAge: number;
  nextFlashIn: number;
}

export function createDaylightState(daylight: Daylight): DaylightState {
  const ceiling = levelOf(daylight);
  return {
    ambience: daylight.ambience,
    ceiling,
    target: daylight,
    from: daylight.ambience,
    fromCeiling: ceiling,
    progress: 1,
    shownTarget: daylight,
    sun: daylight.sun,
    fromSun: daylight.sun,
    opening: { width: WINDOW_OPENING.width, height: WINDOW_OPENING.height },
    weather: lookOf(daylight),
    fromWeather: lookOf(daylight),
    duration: TRANSITION_SECONDS,
    flash: 0,
    flashAge: -1,
    nextFlashIn: nextLightningDelay(Math.random()) * 0.4
  };
}

// 날씨를 모르는 하루의 때(테스트가 손으로 만든 값 등)는 맑음으로 본다
const lookOf = (daylight: Daylight) => daylight.weather?.look ?? weatherLookOf("CLEAR");
const levelOf = (daylight: Daylight) => daylight.ceilingLevel ?? (daylight.ceilingLight ? 1 : 0);

/** 넘어가는 시간: 날씨가 바뀌면 길게, 시각만 바뀌면 짧게. */
export function transitionSeconds(from: Daylight, to: Daylight): number {
  return (from.weather?.condition ?? "CLEAR") !== (to.weather?.condition ?? "CLEAR") ? WEATHER_TRANSITION_SECONDS : TRANSITION_SECONDS;
}

/**
 * 화면을 활성 속도(60FPS)로 그릴 만큼 크게 바뀌었는지 가르는 열쇠. 하루의 때·계절·천장 조명·날씨와 그 연출(꽃잎·낙엽·무지개·별똥별·번개),
 * 개발 화면의 선택(selection)이 같으면 같은 글자다. 그래서 1분마다 해 자리만 조금 옮기는 정기 갱신은 열쇠가 같아 정지 속도(30FPS)로 넘어간다.
 */
export function daylightActivityKey(daylight: Daylight, selection = ""): string {
  const weather = daylight.weather;
  const e = weather?.effects;
  const effects = e ? `${+e.petals}${+e.leaves}${+e.rainbow}${+e.meteors}${+e.lightning}` : "";
  const surface = daylight.surface ? surfaceKey(daylight.surface) : "";
  return `${daylight.phase}|${daylight.season}|${surface}|${+daylight.ceilingLight}|${weather?.condition ?? ""}|${+(weather?.recentRainEnded ?? false)}|${effects}|${selection}`;
}

/**
 * 하루의 때가 넘어가는 동안 화면을 활성 속도로 그려야 하는지. 크게 바뀌었다고 알린 때(mark: 열쇠가 바뀜)부터 그 넘어감이 끝날 때까지만 그렇다.
 * 열쇠가 같은 정기 갱신으로 시작한 넘어감은 활성으로 보지 않는다(정지 속도로도 부드럽게 넘어간다).
 */
export function createDaylightActivity() {
  let marked = false;
  return {
    /** 크게 바뀌었다(날씨·하루의 때·개발 화면 선택). */
    mark(): void {
      marked = true;
    },
    busy(state: Pick<DaylightState, "progress" | "shownTarget" | "target">): boolean {
      if (!marked) return false;
      // 넘어감이 마지막으로 받은 값까지 다 끝났으면 내린다(크게 바뀐 뒤 시작도 하지 않은 넘어감은 기다린다)
      if (state.progress >= 1 && state.shownTarget === state.target) {
        marked = false;
        return false;
      }
      return state.progress < 1;
    }
  };
}

/** 번개 한 프레임: 폭우면 기다렸다가 치고(개발 화면 부탁이면 바로), 섬광 밝기를 정한다. 섬광이 시작되면 true. dt는 이미 자른 값이다. */
export function stepLightning(state: DaylightState, dt: number, random: () => number = Math.random): boolean {
  let started = false;
  const forced = takeLightningRequest();
  const storm = Boolean(state.target.weather?.effects.lightning);
  if (storm) state.nextFlashIn -= dt;
  if (forced || (storm && state.nextFlashIn <= 0)) {
    state.flashAge = 0;
    state.nextFlashIn = nextLightningDelay(random());
    const strength = 0.7 + random() * 0.3;
    state.flash = 0;
    started = true;
    emitLightningFlash({ strength, forced });
  } else if (state.flashAge >= 0) {
    state.flashAge += dt;
    if (state.flashAge >= LIGHTNING_SECONDS) state.flashAge = -1;
  }
  state.flash = state.flashAge >= 0 ? lightningEnvelope(state.flashAge) : 0;
  return started;
}

/** 두 해 자리 사이(방향은 짧은 쪽으로 돈다). */
function mixSun(a: SunPosition, b: SunPosition, t: number): SunPosition {
  const turn = ((b.azimuth - a.azimuth + 540) % 360) - 180;
  return { elevation: a.elevation + (b.elevation - a.elevation) * t, azimuth: (a.azimuth + turn * t + 360) % 360 };
}

interface DaylightRigProps {
  active?: boolean;
  state: DaylightState;
  daylight: Daylight;
  ambient: THREE.AmbientLight;
  sun: THREE.DirectionalLight;
  /** 구운 방(바닥·벽) 재질이 함께 쓰는 색. 여기서 바꾸면 방 전체 색이 바뀐다. */
  roomTint: THREE.Color;
  /** 창문 빛이 따를 배치(창문이 걸린 벽과 자리). 없으면 지금 배치다. 편집 모드에서는 놓인 배치다. */
  lightLayout?: MutableRefObject<LobbyLayout>;
}

function dataTexture(size: number, alphaAt: (u: number, v: number) => number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const a = Math.max(0, Math.min(1, alphaAt((x + 0.5) / size, (y + 0.5) / size)));
      data.set([255, 255, 255, Math.round(255 * a)], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

// 가장자리만 살짝 옅어지는 네모(창문 빛 한 칸). 그림 좌표 0~1이 한 칸 전체다.
const paneTexture = () => dataTexture(32, (u, v) => smooth(Math.min(u, 1 - u, v, 1 - v) / 0.12));
// 바닥 가장자리 어둠: 가운데는 투명하고 바닥 끝·모서리로 갈수록 진하다
const floorEdgeTexture = () => dataTexture(64, (u, v) => smooth((Math.hypot((u - 0.5) * 2, (v - 0.5) * 2) - 0.4) / 0.75));
// 벽 가장자리 어둠: 아래 가운데는 투명하고 위쪽과 양 끝으로 갈수록 진하다(그림 v = 0이 벽 아래)
const wallEdgeTexture = () => dataTexture(64, (u, v) => smooth((Math.hypot((u - 0.5) * 1.6, v * 1.1) - 0.45) / 0.75));

/** 천장 조명 색과, 켜졌을 때 가장자리 어둠의 진하기. */
const CEILING_COLOR = 0xffe2b4;
const EDGE_COLOR = 0x1c1008;
const EDGE_OPACITY = 0.75;

/**
 * 창문 빛 모양(바닥에 비친 창 네 칸)에 새 꼭짓점 자리·그림 좌표를 쓴다. 해가 움직이는 동안 매 프레임 부른다.
 * 꼭짓점 수가 지금 모양과 같으면 모양을 새로 만들지 않고 그 버퍼에 값만 덮어쓴다(needsUpdate). 다르면(처음, 창 모양이 바뀜) 새 모양으로 바꾸고 앞 것을 버린다.
 * 경계 구는 비워 두어 three가 그릴 때 새 값으로 다시 잰다(새로 만든 모양과 같다).
 */
export function writeWindowLightGeometry(mesh: THREE.Mesh, positions: ArrayLike<number>, uvs: ArrayLike<number>): void {
  const count = positions.length / 3;
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute | undefined;
  if (position && uv && position.count === count && uv.count === count) {
    (position.array as Float32Array).set(positions);
    (uv.array as Float32Array).set(uvs);
    position.needsUpdate = true;
    uv.needsUpdate = true;
    geometry.boundingSphere = null;
    geometry.boundingBox = null;
    return;
  }
  const next = new THREE.BufferGeometry();
  next.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  next.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2).setUsage(THREE.DynamicDrawUsage));
  mesh.geometry = next;
  geometry.dispose();
}

export function DaylightRig({ active = true, state, daylight, ambient, sun, roomTint, lightLayout }: DaylightRigProps) {
  state.target = daylight;

  const parts = useMemo(() => {
    const group = new THREE.Group();
    // 바닥의 창문 빛: 네 칸을 한 모양으로 그린다(해가 움직이면 다시 만든다)
    const paneMap = paneTexture();
    const windowMaterial = new THREE.MeshBasicMaterial({
      map: paneMap,
      transparent: true,
      opacity: 0,
      // 바닥 꼭짓점 차례에 따라 아래를 보는 면이 되기도 해서 양면으로 그린다
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    });
    const windowLight = new THREE.Mesh(new THREE.BufferGeometry(), windowMaterial);
    // 러그(윗면 약 0.03)에 가려지지 않게 그보다 조금 위에 그린다
    windowLight.position.y = 0.04;
    windowLight.raycast = () => {};
    group.add(windowLight);

    // 천장 조명: 방 가운데 위의 보이지 않는 등. 가구·라이트루프를 위에서 비추고, 멀수록 약해진다.
    const W = ROOM.width;
    const D = ROOM.depth;
    const H = ROOM.wallHeight;
    const ceilingLight = new THREE.PointLight(CEILING_COLOR, 0, 16, 1);
    ceilingLight.position.set(W / 2, H + 1.6, D / 2);
    group.add(ceilingLight);

    // 가장자리 어둠: 바닥 전체와 세 벽 안쪽 면에 덮는 옅은 그림자(천장 조명이 켜졌을 때만)
    const floorEdgeMap = floorEdgeTexture();
    const wallEdgeMap = wallEdgeTexture();
    const edgeMaterial = (map: THREE.Texture) =>
      new THREE.MeshBasicMaterial({ map, color: EDGE_COLOR, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const floorEdge = new THREE.Mesh(new THREE.PlaneGeometry(W, D), edgeMaterial(floorEdgeMap));
    floorEdge.rotation.x = -Math.PI / 2;
    floorEdge.position.set(W / 2, 0.012, D / 2);
    const backEdge = new THREE.Mesh(new THREE.PlaneGeometry(W, H), edgeMaterial(wallEdgeMap));
    backEdge.position.set(W / 2, H / 2, 0.006);
    const leftEdge = new THREE.Mesh(new THREE.PlaneGeometry(D, H), edgeMaterial(wallEdgeMap));
    leftEdge.rotation.y = Math.PI / 2;
    leftEdge.position.set(0.006, H / 2, D / 2);
    const rightEdge = new THREE.Mesh(new THREE.PlaneGeometry(D, H), edgeMaterial(wallEdgeMap));
    rightEdge.rotation.y = -Math.PI / 2;
    rightEdge.position.set(W - 0.006, H / 2, D / 2);
    const edges = [floorEdge, backEdge, leftEdge, rightEdge];
    for (const o of edges) {
      o.raycast = () => {};
      group.add(o);
    }
    return { group, windowLight, windowMaterial, paneMap, ceilingLight, edges, floorEdgeMap, wallEdgeMap };
  }, []);

  // 창문 빛 모양을 해 자리와 창 크기로 다시 만든다(넘어가는 동안은 매 프레임, 그 밖에는 바뀔 때만)
  const shown = useMemo(() => ({ sun: null as SunPosition | null, width: 0, height: 0, window: null as WallPlacementData | null, positions: [] as number[], uvs: [] as number[] }), []);
  const buildWindowLight = (sun: SunPosition) => {
    const { width, height } = state.opening;
    const hung = lightLayout ? viewWindow(lightLayout.current) : null;
    if (
      shown.sun &&
      shown.sun.elevation === sun.elevation &&
      shown.sun.azimuth === sun.azimuth &&
      shown.width === width &&
      shown.height === height &&
      shown.window === hung
    )
      return;
    shown.sun = sun;
    shown.width = width;
    shown.height = height;
    shown.window = hung;
    // 창문이 걸린 벽과 벽을 따라간 자리로 계산한다(뒷벽 창은 남쪽, 왼벽 창은 동쪽, 오른벽 창은 서쪽 하늘의 해를 받는다)
    const place = currentFurnitureLayout().find((p) => p.view);
    const opening = { ...WINDOW_OPENING, width, height, x: hung?.along ?? place?.x ?? 4.8, y: place?.y ?? 2.05 };
    const panes = windowLightPanes(sun, opening, ROOM.width, ROOM.depth, hung?.wall ?? "back");
    // 꼭짓점 값은 만들어 둔 배열에 다시 채운다(넘어가는 동안 매 프레임 새 배열·모양을 만들지 않는다)
    const positions = shown.positions;
    const uvs = shown.uvs;
    positions.length = 0;
    uvs.length = 0;
    for (const pane of panes) {
      // 자르기 전 평행사변형(origin + s·u + t·v)으로 그림 좌표 (s, t)를 매긴다
      const det = pane.u.x * pane.v.z - pane.u.z * pane.v.x;
      const corner = (p: { x: number; z: number }) => {
        const dx = p.x - pane.origin.x;
        const dz = p.z - pane.origin.z;
        positions.push(p.x, 0, p.z);
        uvs.push((dx * pane.v.z - dz * pane.v.x) / det, (pane.u.x * dz - pane.u.z * dx) / det);
      };
      for (let i = 1; i < pane.points.length - 1; i += 1) {
        corner(pane.points[0]);
        corner(pane.points[i]);
        corner(pane.points[i + 1]);
      }
    }
    writeWindowLightGeometry(parts.windowLight, positions, uvs);
  };

  useFrame((_, delta) => {
    // 앱을 배경에 두었다 돌아온 첫 프레임은 delta가 배경에 있던 시간 전체라, 한 번에 끝나지 않게 한 프레임 몫을 자른다
    const dt = Math.min(delta, 0.1);
    if (state.shownTarget !== state.target) {
      state.duration = transitionSeconds(state.shownTarget, state.target);
      state.shownTarget = state.target;
      state.from = state.ambience;
      state.fromCeiling = state.ceiling;
      state.fromSun = state.sun;
      state.fromWeather = state.weather;
      state.progress = 0;
    }
    if (state.progress < 1) {
      state.progress = Math.min(1, state.progress + dt / state.duration);
      const t = smooth(state.progress);
      state.ambience = blendAmbience(state.from, state.target.ambience, t);
      state.ceiling = state.fromCeiling + (levelOf(state.target) - state.fromCeiling) * t;
      state.sun = mixSun(state.fromSun, state.target.sun, t);
      state.weather = blendWeatherLook(state.fromWeather, lookOf(state.target), t);
    }
    stepLightning(state, dt);
  }, -1);

  const updateRoom = () => {
    buildWindowLight(state.sun);
    const a = state.ambience;
    ambient.color.setHex(a.ambientColor);
    ambient.intensity = a.ambientIntensity + ROOM_FLASH_INTENSITY * state.flash;
    sun.color.setHex(a.sunColor);
    sun.intensity = a.sunIntensity;
    roomTint.setHex(a.roomTint);
    parts.windowMaterial.color.setHex(a.windowColor);
    parts.windowMaterial.opacity = a.windowStrength;
    parts.ceilingLight.intensity = 3.2 * state.ceiling;
    for (const o of parts.edges) (o.material as THREE.MeshBasicMaterial).opacity = EDGE_OPACITY * state.ceiling;
  };

  useEffect(
    () => () => {
      parts.windowLight.geometry.dispose();
      parts.windowMaterial.dispose();
      parts.paneMap.dispose();
      parts.floorEdgeMap.dispose();
      parts.wallEdgeMap.dispose();
      for (const o of parts.edges) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    },
    [parts]
  );

  // react-three-fiber의 three 객체 속성(object)이라 RN 린트 규칙이 모르는 속성으로 본다.
  return (
    <>
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={parts.group} />
      {active && <RoomFrame update={updateRoom} />}
    </>
  );
}
