import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { DESK_STOOL } from "@/lib/lobby3d/furniture-interactions";
import { currentFurnitureLayout } from "@/lib/lobby3d/furniture-layout";
import { activeLobbyLayout, type FurnitureCue, type LobbySim } from "@/lib/lobby3d/engine";
import { PLAYER_SCALE } from "@/lib/lobby3d/player";

// 방 가구 상호작용의 3D 효과: 눕기 Zzz·별빛, 책상 집중 반짝임, 물방울, 화분 통통 흔들림, 스탠드 불빛(빛 덩어리 + 방 무드등), 책상 앞 둥근 의자.
// 매 프레임 sim 상태만 읽어 three 물체를 직접 바꾼다(React 다시 그리기 없음). 입자는 종류마다 InstancedMesh 하나에 모아 그린다.
// "동작 줄이기"면 입자·흔들림·카메라 확대를 하지 않는다(불빛과 의자는 그대로 보인다).

/** 입자 한 종류의 모양과 움직임. */
interface ParticleKind {
  mesh: THREE.InstancedMesh;
  /** 살아 있는 입자: 태어난 때(초), 수명, 자리, 속도, 크기, 돌기. */
  live: { born: number; life: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; spin: number; gravity: number }[];
  max: number;
  /** 수명 동안의 크기 곡선(0~1 → 배율). */
  scaleAt: (u: number, p: { size: number }, nowSec: number, born: number) => number;
}

const NO_RAYCAST = () => {};

function zShape(): THREE.ShapeGeometry {
  // 굵은 Z(가로 0.22, 세로 0.24)
  const s = new THREE.Shape();
  const w = 0.22;
  const h = 0.24;
  const t = 0.06;
  s.moveTo(-w / 2, h / 2);
  s.lineTo(w / 2, h / 2);
  s.lineTo(w / 2, h / 2 - t);
  s.lineTo(-w / 2 + t * 1.6, -h / 2 + t);
  s.lineTo(w / 2, -h / 2 + t);
  s.lineTo(w / 2, -h / 2);
  s.lineTo(-w / 2, -h / 2);
  s.lineTo(-w / 2, -h / 2 + t);
  s.lineTo(w / 2 - t * 1.6, h / 2 - t);
  s.lineTo(-w / 2, h / 2 - t);
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

function starShape(points: number, outer: number, inner: number): THREE.ShapeGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

function particleMesh(geometry: THREE.BufferGeometry, color: number, max: number, additive = false): THREE.InstancedMesh {
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    side: THREE.DoubleSide,
    ...(additive ? { blending: THREE.AdditiveBlending } : {})
  });
  const mesh = new THREE.InstancedMesh(geometry, material, max);
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.raycast = NO_RAYCAST;
  mesh.renderOrder = 5;
  return mesh;
}

/** 가구 상호작용 효과 묶음. 방(world.room)에 붙이고, 매 프레임 update로 움직인다. */
export interface FurnitureFx {
  group: THREE.Group;
  /** 매 프레임: sim을 읽어 입자·불빛·흔들림·의자를 맞춘다. editing이면 모두 숨긴다. */
  update(sim: LobbySim, nowMs: number, dt: number, scene: THREE.Object3D, editing: boolean): void;
  /** 그리기를 이어 가야 하는지(입자가 살아 있거나, 불빛이 바뀌는 중, 흔들리는 중, 누워·앉아 있는 동안의 Zzz·반짝임). */
  busy(): boolean;
  /** 카메라를 가까이 당기는 정도(1 그대로, 작을수록 가까이). 누워·앉아 있으면 포근하게 당긴다. "동작 줄이기"면 1. */
  cozyZoom(sim: LobbySim): number;
}

/** 누웠을 때·책상에 앉았을 때 화면 폭을 줄이는 배율(카메라 확대). */
export const COZY_ZOOM = { lie: 0.72, desk: 0.85 } as const;
/** 무드등 빛의 세기·색·닿는 거리. */
const MOOD_LIGHT = { intensity: 1.4, color: 0xffb46b, distance: 7.5, decay: 1.6 } as const;
/** 화분 흔들림 시간(초). */
const WIGGLE_SECONDS = 1.1;

export function createFurnitureFx(): FurnitureFx {
  const group = new THREE.Group();
  group.name = "furniture-fx";
  const geometries: THREE.BufferGeometry[] = [];
  const keep = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // ---------- 입자 ----------
  const kinds = {
    zzz: { mesh: particleMesh(keep(zShape()), 0x8fa8ff, 6), live: [], max: 6, scaleAt: (u: number, p: { size: number }) => p.size * Math.sin(Math.PI * Math.min(1, u * 1.15)) },
    stars: {
      mesh: particleMesh(keep(starShape(5, 0.09, 0.04)), 0xfff2a8, 14, true),
      live: [],
      max: 14,
      scaleAt: (u: number, p: { size: number }, nowSec: number, born: number) => p.size * Math.sin(Math.PI * u) * (0.75 + 0.25 * Math.sin((nowSec - born) * 9))
    },
    sparkle: { mesh: particleMesh(keep(starShape(4, 0.08, 0.025)), 0xffe082, 16, true), live: [], max: 16, scaleAt: (u: number, p: { size: number }) => p.size * Math.sin(Math.PI * u) },
    drops: { mesh: particleMesh(keep(new THREE.SphereGeometry(0.045, 8, 6)), 0x7cc8ff, 16), live: [], max: 16, scaleAt: (u: number, p: { size: number }) => p.size * (u < 0.85 ? 1 : (1 - u) / 0.15) },
    leafSparkle: { mesh: particleMesh(keep(starShape(4, 0.07, 0.022)), 0xb6f5a2, 10, true), live: [], max: 10, scaleAt: (u: number, p: { size: number }) => p.size * Math.sin(Math.PI * u) }
  } satisfies Record<string, ParticleKind>;
  for (const kind of Object.values(kinds)) group.add(kind.mesh);
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  const spawn = (kind: ParticleKind, p: ParticleKind["live"][number]) => {
    if (kind.live.length >= kind.max) kind.live.shift();
    kind.live.push(p);
  };

  const stepParticles = (nowSec: number, dt: number) => {
    let alive = false;
    for (const kind of Object.values(kinds) as ParticleKind[]) {
      let n = 0;
      kind.live = kind.live.filter((p) => nowSec - p.born < p.life);
      for (const p of kind.live) {
        // 아직 태어나지 않은 입자(차례로 떨어지는 물방울)는 기다린다
        if (nowSec < p.born) continue;
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const u = (nowSec - p.born) / p.life;
        const s = Math.max(0.0001, kind.scaleAt(u, p, nowSec, p.born));
        euler.set(0, 0, p.spin * (nowSec - p.born));
        quat.setFromEuler(euler);
        matrix.compose(pos.set(p.x, p.y, p.z), quat, scl.set(s, s * (kind === kinds.drops ? 1.4 : 1), s));
        kind.mesh.setMatrixAt(n, matrix);
        n += 1;
      }
      kind.mesh.count = n;
      kind.mesh.visible = n > 0;
      if (n > 0) {
        kind.mesh.instanceMatrix.needsUpdate = true;
        alive = true;
      }
    }
    return alive;
  };

  // ---------- 스탠드 불빛과 무드등 ----------
  const glowGeometry = keep(new THREE.SphereGeometry(0.22, 16, 12));
  const haloGeometry = keep(new THREE.SphereGeometry(0.55, 16, 12));
  const glowMaterial = new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const haloMaterial = new THREE.MeshBasicMaterial({ color: 0xffa64d, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const glows = new THREE.Group();
  group.add(glows);
  const mood = new THREE.PointLight(MOOD_LIGHT.color, 0, MOOD_LIGHT.distance, MOOD_LIGHT.decay);
  mood.position.set(0, 2, 0);
  group.add(mood);
  /** 불빛 세기(0~1). 켜고 끌 때 부드럽게 바뀐다. */
  let glowLevel = 0;
  let glowTarget = 0;
  let lightsSeen = -1;
  let layoutSeen: unknown = null;
  const rebuildGlows = (sim: LobbySim) => {
    const placements = currentFurnitureLayout();
    const lit = placements.filter((p) => sim.lightsOn.has(p.item) && !p.companion && !p.stowed);
    // 모두 끄면 지금 불빛을 그대로 두고 서서히 꺼진다(다 꺼지면 치운다)
    if (lit.length === 0) {
      glowTarget = 0;
      return;
    }
    glows.clear();
    let last: THREE.Vector3 | null = null;
    for (const id of sim.lightsOn) {
      const place = placements.find((p) => p.item === id && !p.companion && !p.stowed);
      if (!place) continue;
      const height = place.box?.height ?? 1;
      const at = new THREE.Vector3(place.x, place.y + height * 0.78, place.z);
      const glow = new THREE.Mesh(glowGeometry, glowMaterial);
      glow.position.copy(at);
      glow.raycast = NO_RAYCAST;
      const halo = new THREE.Mesh(haloGeometry, haloMaterial);
      halo.position.copy(at);
      halo.raycast = NO_RAYCAST;
      glows.add(glow, halo);
      last = at;
    }
    glowTarget = last ? 1 : 0;
    if (last) mood.position.set(last.x, last.y + 0.2, last.z);
  };

  // ---------- 화분 흔들림 ----------
  let wiggle: { objects: { o: THREE.Object3D; scale: THREE.Vector3; rotZ: number }[]; start: number } | null = null;
  const endWiggle = () => {
    if (!wiggle) return;
    for (const { o, scale, rotZ } of wiggle.objects) {
      o.scale.copy(scale);
      o.rotation.z = rotZ;
    }
    wiggle = null;
  };

  // ---------- 책상 앞 둥근 의자 ----------
  const stoolMaterial = new THREE.MeshLambertMaterial({ color: 0xc98a55 });
  const cushionMaterial = new THREE.MeshLambertMaterial({ color: 0xf3c4a0 });
  const stool = new THREE.Group();
  const seat = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.26, 0.24, 0.1, 18)), stoolMaterial);
  seat.position.y = DESK_STOOL.seatHeight - 0.08;
  const cushion = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.22, 0.24, 0.06, 18)), cushionMaterial);
  cushion.position.y = DESK_STOOL.seatHeight - 0.01;
  stool.add(seat, cushion);
  const legGeometry = keep(new RoundedBoxGeometry(0.06, DESK_STOOL.seatHeight - 0.1, 0.06, 2, 0.02));
  for (const [lx, lz] of [[0.15, 0.15], [-0.15, 0.15], [0.15, -0.15], [-0.15, -0.15]]) {
    const leg = new THREE.Mesh(legGeometry, stoolMaterial);
    leg.position.set(lx, (DESK_STOOL.seatHeight - 0.1) / 2, lz);
    stool.add(leg);
  }
  stool.traverse((o) => ((o as THREE.Mesh).raycast = NO_RAYCAST));
  stool.visible = false;
  group.add(stool);

  let lastCueSeq = 0;
  let nextZzz = 0;
  let nextStar = 0;
  let nextSparkle = 0;
  let particlesAlive = false;
  let stoolChanging = false;

  const random = (a: number, b: number) => a + Math.random() * (b - a);

  const startCue = (cue: FurnitureCue, scene: THREE.Object3D, nowSec: number, reduceMotion: boolean) => {
    if (cue.kind === "waterPlant") {
      if (!reduceMotion) {
        for (let i = 0; i < 12; i += 1) {
          spawn(kinds.drops, {
            born: nowSec + i * 0.07,
            life: 0.75,
            x: cue.x + random(-0.12, 0.12),
            y: cue.y + 0.75 + random(0, 0.15),
            z: cue.z + random(-0.12, 0.12),
            vx: random(-0.1, 0.1),
            vy: -0.4,
            vz: random(-0.1, 0.1),
            size: random(0.8, 1.15),
            spin: 0,
            gravity: 1.6
          });
        }
        for (let i = 0; i < 7; i += 1) {
          spawn(kinds.leafSparkle, {
            born: nowSec + 0.7 + i * 0.06,
            life: 0.8,
            x: cue.x + random(-0.3, 0.3),
            y: cue.y + random(-0.1, 0.25),
            z: cue.z + random(-0.2, 0.25),
            vx: 0,
            vy: 0.35,
            vz: 0,
            size: random(0.8, 1.3),
            spin: random(-3, 3),
            gravity: 0
          });
        }
        // 화분을 통통 흔든다(보이는 그 가구 모델·대체 상자)
        endWiggle();
        const objects: { o: THREE.Object3D; scale: THREE.Vector3; rotZ: number }[] = [];
        scene.traverse((o) => {
          if (o.userData.furnitureOf === cue.itemId && o.visible) objects.push({ o, scale: o.scale.clone(), rotZ: o.rotation.z });
        });
        wiggle = { objects, start: nowSec };
      }
    } else if (cue.kind === "toggleLight" && cue.lightOn && !reduceMotion) {
      for (let i = 0; i < 6; i += 1) {
        spawn(kinds.sparkle, {
          born: nowSec,
          life: 0.7,
          x: cue.x,
          y: cue.y,
          z: cue.z,
          vx: random(-0.6, 0.6),
          vy: random(0.2, 0.7),
          vz: random(-0.6, 0.6),
          size: random(0.8, 1.2),
          spin: random(-4, 4),
          gravity: 0.6
        });
      }
    }
  };

  return {
    group,
    update(sim, nowMs, dt, scene, editing) {
      const nowSec = nowMs / 1000;
      group.visible = !editing;
      const reduceMotion = sim.reduceMotion;
      // 한 번 하는 연출(조명·물주기)
      const cue = sim.furnitureCue;
      if (cue && cue.seq !== lastCueSeq) {
        lastCueSeq = cue.seq;
        if (nowMs - cue.atMs < 1500) startCue(cue, scene, nowSec, reduceMotion);
      }
      // 불빛: 켠 조명이 바뀌었거나 배치가 바뀌면 다시 놓는다
      const layoutNow = activeLobbyLayout();
      if (!editing && (sim.lightsVersion !== lightsSeen || layoutSeen !== layoutNow)) {
        lightsSeen = sim.lightsVersion;
        layoutSeen = layoutNow;
        rebuildGlows(sim);
      }
      const k = reduceMotion ? 1 : Math.min(1, dt * 5);
      glowLevel += (glowTarget - glowLevel) * k;
      if (Math.abs(glowTarget - glowLevel) < 0.002) glowLevel = glowTarget;
      if (glowLevel === 0 && glowTarget === 0 && glows.children.length > 0) glows.clear();
      glowMaterial.opacity = 0.85 * glowLevel;
      haloMaterial.opacity = 0.28 * glowLevel;
      mood.intensity = MOOD_LIGHT.intensity * glowLevel * (glows.children.length > 0 ? 1 : 0);
      glows.visible = glowLevel > 0.001;

      // 누워·앉아 있는 동안의 입자
      const use = sim.furnitureUse;
      if (!reduceMotion && use && use.phase === "hold" && use.anchor) {
        const a = use.anchor;
        if (use.kind === "lie") {
          // 머리(발에서 머리맡 쪽으로 키만큼) 위에서 Zzz가 몽글몽글 떠오른다
          const hx = a.x - Math.sin(a.heading) * PLAYER_SCALE * 0.85;
          const hz = a.z - Math.cos(a.heading) * PLAYER_SCALE * 0.85;
          if (nowSec >= nextZzz) {
            nextZzz = nowSec + 0.85;
            spawn(kinds.zzz, { born: nowSec, life: 2.6, x: hx + random(-0.05, 0.1), y: a.y + 0.45, z: hz, vx: random(0.08, 0.2), vy: 0.42, vz: 0.05, size: random(0.8, 1.25), spin: random(-0.5, 0.5), gravity: 0 });
          }
          if (use.sparkle === "stars" && nowSec >= nextStar) {
            nextStar = nowSec + 0.22;
            const along = random(-1.6, 0.6);
            const side = random(-0.8, 0.8);
            spawn(kinds.stars, {
              born: nowSec,
              life: 1.6,
              x: a.x + Math.sin(a.heading) * along + Math.cos(a.heading) * side,
              y: a.y + random(0.5, 1.3),
              z: a.z + Math.cos(a.heading) * along - Math.sin(a.heading) * side,
              vx: 0,
              vy: 0.05,
              vz: 0,
              size: random(0.7, 1.3),
              spin: random(-1, 1),
              gravity: 0
            });
          }
        } else if (use.kind === "desk" && nowSec >= nextSparkle) {
          // 집중 반짝임: 머리 둘레에서 반짝이며 떠오른다
          nextSparkle = nowSec + 0.4;
          const angle = random(0, Math.PI * 2);
          spawn(kinds.sparkle, {
            born: nowSec,
            life: 1.1,
            x: a.x + Math.cos(angle) * 0.45,
            y: a.y + PLAYER_SCALE * random(0.75, 1.0),
            z: a.z + Math.sin(angle) * 0.45,
            vx: 0,
            vy: 0.3,
            vz: 0,
            size: random(0.8, 1.3),
            spin: random(-3, 3),
            gravity: 0
          });
        }
      }
      particlesAlive = stepParticles(nowSec, dt);

      // 화분 흔들림: 통통 튀듯 납작해졌다 늘어나며 좌우로 흔들린다
      if (wiggle) {
        const u = (nowSec - wiggle.start) / WIGGLE_SECONDS;
        if (u >= 1 || reduceMotion) endWiggle();
        else {
          const decay = 1 - u;
          const bounce = Math.sin(u * Math.PI * 5) * decay;
          for (const { o, scale, rotZ } of wiggle.objects) {
            o.scale.set(scale.x * (1 - 0.06 * bounce), scale.y * (1 + 0.12 * bounce), scale.z * (1 - 0.06 * bounce));
            o.rotation.z = rotZ + 0.09 * Math.sin(u * Math.PI * 4) * decay;
          }
        }
      }

      // 책상 앞 둥근 의자: 책상에 앉는 동안 나타난다(들어갈 때 쏙 커지고, 일어나 나오면 작아져 사라진다)
      const deskUse = use && use.kind === "desk" && use.phase !== "approach" && use.anchor ? use : null;
      if (deskUse && deskUse.anchor) {
        const grow = reduceMotion ? 1 : Math.min(1, deskUse.k / 0.35);
        const s = grow * grow * (3 - 2 * grow);
        stool.visible = s > 0.01;
        stool.position.set(deskUse.anchor.x, 0, deskUse.anchor.z);
        stool.scale.setScalar(Math.max(0.01, s));
        stoolChanging = s < 1;
      } else {
        stool.visible = false;
        stoolChanging = false;
      }
    },
    busy() {
      return particlesAlive || wiggle !== null || stoolChanging || Math.abs(glowTarget - glowLevel) > 0.002;
    },
    cozyZoom(sim) {
      if (sim.reduceMotion) return 1;
      const use = sim.furnitureUse;
      if (!use || use.phase === "approach" || !use.anchor) return 1;
      const target = use.kind === "lie" ? COZY_ZOOM.lie : COZY_ZOOM.desk;
      return 1 + (target - 1) * Math.min(1, use.k);
    }
  };
}
