import * as THREE from "three";
import {
  boardGlowLevel,
  boardMarkerBob,
  boardPulseScale,
  boardTapFlash,
  type SuggestionBoardCue
} from "@/lib/lobby3d/suggestion-board";
import { SUGGESTION_BOARD_MARKER_Y, suggestionBoardSpot } from "@/lib/lobby3d/village";
import { createPoolTexture, NIGHT_POOL_Y } from "./village-night-lights";

// 시청 오른쪽 현관에 구워 넣은 목재 게시판(town-hall.glb)을 누를 수 있는 물체로 보이게 하는 3D 단서. 새 GLB 없이 코드 도형만 쓴다.
// - 누르기 상자: 게시판과 그 위 표시를 넉넉히 덮는 보이지 않는 상자(userData.suggestionBoard). 마을 누르기 판정이 시청 건물보다 먼저 본다(canvas/picking).
// - 떠 있는 표시: 크림 원판·진갈색 테두리·쪽지 그림·아래 꼬리의 말풍선 배지. 카메라를 보고 천천히 위아래로 흔들린다(동작 줄이기면 멈춤).
//   새 쪽지(cue.hasActivity)가 있으면 오른쪽 위 따뜻한 주황 점이 숨 쉬듯 커졌다 작아진다.
// - 빛: 게시판 둘레 헤일로와 앞 바닥 빛 웅덩이(가산 혼합 판, 실제 광원 없음). 창 불빛과 같은 신호(daylight.ceiling)로 노을·밤에 켜진다.
// - 누르면(cue.tappedAt) 배지가 짧게 커졌다 돌아오고 빛이 번쩍인다.
// 매 프레임 update는 이 묶음의 행렬·재질 값만 바꾼다(React 다시 그리기 없음). 표시는 깊이 판정을 끄고 늦게 그려 처마·건물에 묻히지 않는다.

/** 누르기 상자 크기(칸): 가로·높이·앞뒤. 게시판(약 1.4칸 폭)과 떠 있는 표시까지 넉넉히 덮고, 시청 정문(가운데 ±0.96)과는 떨어져 있다. */
export const SUGGESTION_BOARD_HITBOX: readonly [number, number, number] = [2, 2.9, 1.4];

const CREAM = 0xfff6e0;
const BROWN = 0x5a3a22;
const PAPER = 0xffffff;
const PIN = 0xe0644a;
const ALERT = 0xff7a45;
const GLOW = 0xffc070;

export interface VillageSuggestionBoard {
  root: THREE.Group;
  /** 마을 누르기 대상에 넣을 보이지 않는 상자. */
  hitbox: THREE.Mesh;
  /** 떠 있는 표시(테스트·디버그용). */
  marker: THREE.Group;
  alert: THREE.Mesh;
  halo: THREE.Mesh;
  pool: THREE.Mesh;
  /** 매 프레임. ceiling은 창 불빛과 같은 점등 세기(0 낮~1 밤). */
  update(nowMs: number, camera: THREE.Camera | undefined, ceiling: number, cue: SuggestionBoardCue | undefined, reduceMotion: boolean): void;
  dispose(): void;
}

function disc(radius: number, color: number, order: number, owned: { dispose(): void }[]): THREE.Mesh {
  const geometry = new THREE.CircleGeometry(radius, 28);
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  owned.push(geometry, material);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = order;
  mesh.raycast = () => {};
  return mesh;
}

function rect(w: number, h: number, color: number, order: number, owned: { dispose(): void }[]): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(w, h);
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  owned.push(geometry, material);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = order;
  mesh.raycast = () => {};
  return mesh;
}

/** 시청 땅(rect)에 맞춰 게시판 단서를 짓는다. */
export function buildVillageSuggestionBoard(hallRect: readonly [number, number, number, number], baseY = 0): VillageSuggestionBoard {
  const spot = suggestionBoardSpot(hallRect);
  const k = spot.scale;
  const owned: { dispose(): void }[] = [];
  const root = new THREE.Group();
  root.position.y = baseY;
  root.name = "suggestion-board";

  // 누르기 상자: 그리지 않고(재질 visible false) 광선 판정만 받는다. 앞쪽으로 조금 내어 현관 계단 위 손가락도 받는다
  const [w, h, d] = SUGGESTION_BOARD_HITBOX;
  const hitGeometry = new THREE.BoxGeometry(w * k, h * k, d * k);
  const hitMaterial = new THREE.MeshBasicMaterial({ visible: false });
  owned.push(hitGeometry, hitMaterial);
  const hitbox = new THREE.Mesh(hitGeometry, hitMaterial);
  hitbox.name = "suggestion-board-hitbox";
  hitbox.position.set(spot.x, (h * k) / 2, spot.z + 0.2 * k);
  hitbox.userData.suggestionBoard = true;
  root.add(hitbox);

  // 떠 있는 표시: 말풍선 배지(테두리 → 원판 → 쪽지 → 핀·글줄) + 아래 꼬리, 오른쪽 위 알림 점
  const marker = new THREE.Group();
  marker.name = "suggestion-board-marker";
  const badge = new THREE.Group();
  const ring = disc(0.36, BROWN, 20, owned);
  const face = disc(0.3, CREAM, 21, owned);
  const tailGeometry = new THREE.BufferGeometry();
  tailGeometry.setAttribute("position", new THREE.Float32BufferAttribute([-0.13, -0.3, 0, 0.13, -0.3, 0, 0, -0.5, 0], 3));
  const tailMaterial = new THREE.MeshBasicMaterial({ color: BROWN, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  owned.push(tailGeometry, tailMaterial);
  const tail = new THREE.Mesh(tailGeometry, tailMaterial);
  tail.renderOrder = 20;
  tail.raycast = () => {};
  const paper = rect(0.25, 0.3, PAPER, 22, owned);
  paper.rotation.z = -0.12;
  const line1 = rect(0.15, 0.03, BROWN, 23, owned);
  line1.position.set(0, 0.0, 0);
  const line2 = rect(0.11, 0.03, BROWN, 23, owned);
  line2.position.set(-0.02, -0.07, 0);
  const pin = disc(0.045, PIN, 23, owned);
  pin.position.set(0.01, 0.11, 0);
  paper.add(line1, line2, pin);
  badge.add(ring, face, tail, paper);
  const alertRing = disc(0.12, CREAM, 24, owned);
  const alert = disc(0.09, ALERT, 25, owned);
  alert.name = "suggestion-board-alert";
  const alertGroup = new THREE.Group();
  alertGroup.position.set(0.27, 0.25, 0);
  alertGroup.add(alertRing, alert);
  alertGroup.visible = false;
  badge.add(alertGroup);
  marker.add(badge);
  marker.scale.setScalar(k);
  const markerY = SUGGESTION_BOARD_MARKER_Y * k;
  marker.position.set(spot.x, markerY, spot.z + 0.25 * k);
  root.add(marker);

  // 빛: 게시판 앞 세운 헤일로와 앞 바닥 빛 웅덩이(같은 둥근 빛 그림, 가산 혼합)
  const texture = createPoolTexture();
  owned.push(texture);
  const glowGeometry = new THREE.PlaneGeometry(1, 1);
  owned.push(glowGeometry);
  const haloMaterial = new THREE.MeshBasicMaterial({ map: texture, color: GLOW, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const poolMaterial = haloMaterial.clone();
  owned.push(haloMaterial, poolMaterial);
  const halo = new THREE.Mesh(glowGeometry, haloMaterial);
  halo.name = "suggestion-board-halo";
  halo.scale.set(2.4 * k, 2.2 * k, 1);
  halo.position.set(spot.x, spot.y + 0.15 * k, spot.z + 0.12 * k);
  halo.renderOrder = 5;
  halo.raycast = () => {};
  const pool = new THREE.Mesh(glowGeometry, poolMaterial);
  pool.name = "suggestion-board-pool";
  pool.rotation.x = -Math.PI / 2;
  pool.scale.set(3 * k, 2.6 * k, 1);
  pool.position.set(spot.x, NIGHT_POOL_Y + 0.005, hallRect[3] + 0.5);
  pool.raycast = () => {};
  halo.visible = false;
  pool.visible = false;
  root.add(halo, pool);

  const update: VillageSuggestionBoard["update"] = (nowMs, camera, ceiling, cue, reduceMotion) => {
    const since = cue && cue.tappedAt > 0 ? nowMs - cue.tappedAt : Infinity;
    const seconds = nowMs / 1000;
    marker.position.y = markerY + boardMarkerBob(seconds, reduceMotion) * k;
    // 카메라를 본다(마을 카메라는 옆으로 거의 돌지 않지만 대화 구도에서 조금 돈다)
    if (camera) marker.quaternion.copy(camera.quaternion);
    badge.scale.setScalar(boardPulseScale(since, reduceMotion));
    const activity = Boolean(cue?.hasActivity);
    alertGroup.visible = activity;
    if (activity) alert.scale.setScalar(reduceMotion ? 1 : 1 + 0.18 * (0.5 + 0.5 * Math.sin(seconds * 3.4)));
    const flash = boardTapFlash(since);
    const level = boardGlowLevel(ceiling, activity, flash);
    haloMaterial.opacity = 0.55 * level;
    poolMaterial.opacity = 0.45 * Math.min(1, Math.max(0, ceiling) + flash * 0.4);
    halo.visible = haloMaterial.opacity > 0.01;
    pool.visible = poolMaterial.opacity > 0.01;
  };

  return {
    root, hitbox, marker, alert, halo, pool, update,
    dispose: () => {
      for (const item of owned) item.dispose();
    }
  };
}
