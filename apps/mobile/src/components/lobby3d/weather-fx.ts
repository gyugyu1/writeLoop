import * as THREE from "three";

// 날씨 그림 조각(마을 lobby3d-weather와 방 창밖 lobby3d-outdoor가 함께 쓴다). three만 쓰고 react-three-fiber는 쓰지 않는다.
// - 빗줄기·눈송이·꽃잎·낙엽은 종류마다 InstancedMesh 하나(그리기 1번)다. 정해 둔 상자 안을 돌고(바닥에 닿으면 위로),
//   상자 가로·깊이는 세계 좌표에 고정된 격자로 감싸서(wrap) 카메라가 움직여도 알갱이가 카메라를 따라 미끄러지지 않는다.
// - 알갱이 행렬은 Matrix4를 만들지 않고 배열에 바로 쓴다(Hermes에서 수백 개를 매 프레임 옮긴다). 보일 개수(count)만 옮긴다.

export type ParticleKind = "rain" | "snow" | "petal" | "leaf";

/** 알갱이가 도는 상자. 가운데(cx, cz), 바닥 높이 y, 크기 w(가로)·h(높이)·d(깊이). */
export interface ParticleBox {
  cx: number;
  cz: number;
  y: number;
  w: number;
  h: number;
  d: number;
}

/** 같은 씨앗이면 늘 같은 차례의 수(0~1). */
export function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** value를 [center - size/2, center + size/2)로 감싼다. */
export function wrapAround(value: number, center: number, size: number): number {
  const start = center - size / 2;
  return start + (((value - start) % size) + size) % size;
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

/** 가운데가 진하고 가장자리로 옅어지는 둥근 점(눈송이·구름 그림자). */
export function softDotTexture(size = 32, hardness = 0.35): THREE.DataTexture {
  return dataTexture(size, (u, v) => {
    const r = Math.hypot(u - 0.5, v - 0.5) * 2;
    if (r >= 1) return 0;
    const t = Math.max(0, (r - hardness) / (1 - hardness));
    return 1 - t * t * (3 - 2 * t);
  });
}

interface KindSpec {
  width: number;
  height: number;
  color: number;
  opacity: number;
  /** 낙엽·꽃잎은 알갱이마다 색이 조금 다르다 */
  colors?: number[];
  round?: boolean;
}

const KIND: Record<ParticleKind, KindSpec> = {
  rain: { width: 0.035, height: 0.9, color: 0xc8d6e8, opacity: 0.5 },
  snow: { width: 0.13, height: 0.13, color: 0xffffff, opacity: 0.95, round: true },
  petal: { width: 0.16, height: 0.11, color: 0xffffff, opacity: 0.95, colors: [0xf9c6d7, 0xf6b3ca, 0xfbd7e3, 0xf3a6c0] },
  leaf: { width: 0.2, height: 0.14, color: 0xffffff, opacity: 1, colors: [0xe8892e, 0xd65a30, 0xe9b83a, 0xc9752a, 0xb8502a] }
};

/** 빗줄기 기울기·빠르기·길이·굵기. */
export interface RainMotion {
  tilt: number;
  speed: number;
  length: number;
  width: number;
}

/** 바람 세기·기울기(폭우일수록 굵고 빠르고 기운다). out을 주면 새 객체를 만들지 않고 거기에 써서 돌려준다(매 프레임 부르는 곳). */
export function rainMotion(storm: number, out?: RainMotion): RainMotion {
  const s = Math.max(0, Math.min(1, storm));
  const motion = out ?? { tilt: 0, speed: 0, length: 0, width: 0 };
  motion.tilt = 0.06 + 0.28 * s;
  motion.speed = 15 + 11 * s;
  motion.length = 1 + 0.45 * s;
  motion.width = 1 + 0.7 * s;
  return motion;
}

/** 장면마다 셰이더 미리 준비용 대역을 만드는 함수(창밖 장면처럼 아직 짓지 않은 날씨 물체가 있는 장면이 등록한다). */
const sceneStandIns = new WeakMap<THREE.Scene, () => THREE.Object3D[]>();

/** scene의 대역 함수를 등록한다(null이면 지운다). */
export function registerWarmUpStandIns(scene: THREE.Scene, make: (() => THREE.Object3D[]) | null): void {
  if (make) sceneStandIns.set(scene, make);
  else sceneStandIns.delete(scene);
}

/**
 * scene이 등록한 대역(장면 compile이 모르는 아직 짓지 않은 날씨 물체의 것). 장면에 붙이지 않고 그 장면의 빛·안개로 compile한 뒤 버린다.
 * 등록하지 않은 장면이면 빈 배열이다.
 */
export function warmUpStandInsOf(scene: THREE.Scene | null | undefined): THREE.Object3D[] {
  return scene ? sceneStandIns.get(scene)?.() ?? [] : [];
}

const STAND_IN_MATRIX = new THREE.Matrix4();
const STAND_IN_COLOR = new THREE.Color(0xffffff);

/**
 * 셰이더를 미리 컴파일할 때 쓸 대역(물체마다 같은 도형·재질의 보이는 물체 하나. 인스턴스 메시는 인스턴스 하나짜리, 색이 있으면 색도).
 * 날씨 물체는 대부분 숨긴 채 있다가 날씨가 바뀌는 순간 처음 그려져 그때 컴파일로 끊기므로, 준비 표시가 가린 동안 이것으로 미리 만든다.
 * 다 쓰면 dispose하지 않고 버린다(도형·재질은 원본 것. instance-culling의 warmUpStandIns와 같은 방식).
 */
export function weatherStandIns(objects: readonly THREE.Object3D[]): THREE.Object3D[] {
  const standIns: THREE.Object3D[] = [];
  for (const object of objects) {
    if (object instanceof THREE.InstancedMesh) {
      const standIn = new THREE.InstancedMesh(object.geometry, object.material, 1);
      standIn.setMatrixAt(0, STAND_IN_MATRIX);
      if (object.instanceColor) standIn.setColorAt(0, STAND_IN_COLOR);
      standIns.push(standIn);
    } else if (object instanceof THREE.Points) {
      standIns.push(new THREE.Points(object.geometry, object.material));
    } else if (object instanceof THREE.Mesh) {
      standIns.push(new THREE.Mesh(object.geometry, object.material));
    }
  }
  for (const standIn of standIns) {
    standIn.frustumCulled = false;
    standIn.raycast = () => {};
  }
  return standIns;
}

/**
 * 한 종류의 알갱이 묶음(InstancedMesh 하나).
 * facePitch: 판을 카메라 쪽으로 눕히는 각(라디안). 마을은 내려다보는 카메라 기울기, 창밖은 0(정면)이다. 빗줄기는 세워 둔다.
 */
export class ParticleLayer {
  readonly mesh: THREE.InstancedMesh;
  private readonly seeds: Float32Array;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly map: THREE.Texture | null;
  private shownTilt = Number.NaN;
  private shownLength = Number.NaN;
  private shownWidth = Number.NaN;
  private readonly temp = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly at = new THREE.Vector3();
  private readonly size = new THREE.Vector3();
  private readonly motion: RainMotion = { tilt: 0, speed: 0, length: 0, width: 0 };

  constructor(readonly kind: ParticleKind, readonly max: number, seed: number, facePitch = 0) {
    const spec = KIND[kind];
    const geometry = new THREE.PlaneGeometry(spec.width, spec.height);
    if (kind === "snow" && facePitch) geometry.rotateX(-facePitch);
    this.map = spec.round ? softDotTexture(32, 0.25) : null;
    this.material = new THREE.MeshBasicMaterial({
      color: spec.color,
      map: this.map,
      transparent: true,
      opacity: spec.opacity,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.mesh = new THREE.InstancedMesh(geometry, this.material, max);
    this.mesh.name = `weather-${kind}`;
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.raycast = () => {};
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const rnd = seededRandom(seed);
    this.seeds = new Float32Array(max * 4);
    for (let i = 0; i < max * 4; i += 1) this.seeds[i] = rnd();
    if (spec.colors) {
      const color = new THREE.Color();
      for (let i = 0; i < max; i += 1) this.mesh.setColorAt(i, color.setHex(spec.colors[Math.floor(this.seeds[i * 4 + 3] * spec.colors.length) % spec.colors.length]));
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
    // 처음 한 번 모든 행렬을 단위 행렬로 둔다(보이지 않는 칸이 이상한 값을 갖지 않게)
    for (let i = 0; i < max; i += 1) this.mesh.setMatrixAt(i, this.temp.identity());
  }

  /** 보일 개수 */
  get count(): number {
    return this.mesh.count;
  }

  /** t: 지난 시간(초), amount: 양(0~1), storm: 폭우 정도(빗줄기만). 보이는 알갱이가 없으면 행렬을 건드리지 않는다. */
  update(t: number, box: ParticleBox, amount: number, storm = 0): void {
    const count = Math.round(this.max * Math.max(0, Math.min(1, amount)));
    this.mesh.count = count;
    this.mesh.visible = count > 0;
    if (count === 0) return;
    const m = this.mesh.instanceMatrix.array as Float32Array;
    const seeds = this.seeds;
    if (this.kind === "rain") {
      const { tilt, speed, length, width } = rainMotion(storm, this.motion);
      // 기울기·크기는 모든 빗줄기가 같아 바뀔 때만 앞 12칸(돌림·크기)을 쓴다
      const fresh = tilt !== this.shownTilt || length !== this.shownLength || width !== this.shownWidth || this.mesh.userData.filled !== count;
      if (fresh) {
        this.shownTilt = tilt;
        this.shownLength = length;
        this.shownWidth = width;
        this.mesh.userData.filled = count;
        const c = Math.cos(-tilt);
        const s = Math.sin(-tilt);
        for (let i = 0; i < count; i += 1) {
          const o = i * 16;
          m[o] = c * width; m[o + 1] = s * width; m[o + 2] = 0; m[o + 3] = 0;
          m[o + 4] = -s * length; m[o + 5] = c * length; m[o + 6] = 0; m[o + 7] = 0;
          m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = 1; m[o + 11] = 0;
          m[o + 15] = 1;
        }
      }
      const drift = Math.tan(tilt);
      for (let i = 0; i < count; i += 1) {
        const o = i * 16;
        const k = i * 4;
        const fall = t * speed * (0.85 + 0.3 * seeds[k + 3]) + seeds[k + 1] * box.h;
        m[o + 12] = wrapAround(seeds[k] * 97 - fall * drift, box.cx, box.w);
        m[o + 13] = box.y + box.h - (fall % box.h);
        m[o + 14] = wrapAround(seeds[k + 2] * 97, box.cz, box.d);
      }
    } else if (this.kind === "snow") {
      for (let i = 0; i < count; i += 1) {
        const o = i * 16;
        const k = i * 4;
        const v = seeds[k + 3];
        const phase = v * Math.PI * 2;
        const fall = t * (0.9 + 0.6 * v) + seeds[k + 1] * box.h;
        const s = 0.7 + 0.6 * v;
        m[o] = s; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
        m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0;
        m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = s; m[o + 11] = 0;
        m[o + 12] = wrapAround(seeds[k] * 97 + Math.sin(t * 0.9 + phase) * 0.35 + t * 0.15, box.cx, box.w);
        m[o + 13] = box.y + box.h - (fall % box.h);
        m[o + 14] = wrapAround(seeds[k + 2] * 97 + Math.cos(t * 0.7 + phase) * 0.2, box.cz, box.d);
        m[o + 15] = 1;
      }
    } else {
      // 꽃잎·낙엽: 바람에 옆으로 날리며 천천히 떨어지고, 알갱이마다 다른 빠르기로 돈다
      const leaf = this.kind === "leaf";
      for (let i = 0; i < count; i += 1) {
        const k = i * 4;
        const v = seeds[k + 3];
        const phase = v * Math.PI * 2;
        const fall = t * (leaf ? 0.75 + 0.4 * v : 0.45 + 0.3 * v) + seeds[k + 1] * box.h;
        this.at.set(
          wrapAround(seeds[k] * 97 + t * (leaf ? 0.6 : 0.9) + Math.sin(t * 1.3 + phase) * 0.5, box.cx, box.w),
          box.y + box.h - (fall % box.h),
          wrapAround(seeds[k + 2] * 97 + Math.cos(t * 0.8 + phase) * 0.3, box.cz, box.d)
        );
        this.quat.setFromEuler(this.euler.set(t * (1.2 + 2 * v) + phase, t * (0.8 + v), Math.sin(t * 1.7 + phase) * 1.2));
        this.temp.compose(this.at, this.quat, this.size.setScalar(0.8 + 0.5 * seeds[k + 2]));
        this.temp.toArray(m, i * 16);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.map?.dispose();
    this.mesh.dispose();
  }
}

/** 무지개 일곱 빛(바깥 빨강 → 안쪽 보라). */
const RAINBOW = [0xff4a4a, 0xff9a3c, 0xffe14d, 0x5fd16a, 0x4aa8ff, 0x5a62e0, 0x9a5ad8];

/**
 * 반지름 1인 무지개 아치(윗반원, 원점이 가운데). 띠 두께는 thickness다. 색은 꼭짓점 색(RGBA)이고,
 * 띠 안팎 가장자리와 아치 양 끝(지평선 쪽)은 투명하게 옅어진다.
 */
export function rainbowArchGeometry(thickness = 0.12, segments = 48): THREE.BufferGeometry {
  const rows = RAINBOW.length + 2;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i <= segments; i += 1) {
    const a = (i / segments) * Math.PI;
    const endFade = Math.min(1, Math.sin(a) * 2.2);
    for (let r = 0; r < rows; r += 1) {
      const radius = 1 - thickness / 2 + (thickness * r) / (rows - 1);
      positions.push(Math.cos(a) * radius, Math.sin(a) * radius, 0);
      // 바깥(반지름 큰 쪽)이 빨강이다. 맨 안·맨 바깥 줄은 투명한 가장자리
      const band = Math.min(RAINBOW.length - 1, Math.max(0, rows - 2 - r));
      c.setHex(RAINBOW[band]);
      const edge = r === 0 || r === rows - 1 ? 0 : 1;
      colors.push(c.r, c.g, c.b, edge * endFade);
    }
  }
  for (let i = 0; i < segments; i += 1) {
    for (let r = 0; r < rows - 1; r += 1) {
      const a = i * rows + r;
      const b = (i + 1) * rows + r;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * 별똥별 꼬리(길이 1, 굵기 thickness). +x 끝이 머리(밝고 굵다), -x 끝이 꼬리(투명하고 가늘다).
 * 머리 쪽으로 갈수록 밝기가 곡선(u²)으로 늘어 부드러운 꼬리가 되고, 머리 끝은 조금 둥글게 굵다.
 */
export function meteorGeometry(thickness = 0.012): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const h = thickness / 2;
  const columns = [0, 0.35, 0.65, 0.88, 0.96, 1];
  const positions: number[] = [];
  const colors: number[] = [];
  for (const u of columns) {
    const width = h * (0.15 + 0.85 * Math.pow(u, 1.5)) * (u > 0.97 ? 0.75 : 1);
    const alpha = Math.pow(u, 2);
    positions.push(u - 0.5, -width, 0, u - 0.5, width, 0);
    colors.push(1, 1, 1, alpha, 1, 1, 1, alpha);
  }
  const indices: number[] = [];
  for (let i = 0; i < columns.length - 1; i += 1) {
    const a = i * 2;
    indices.push(a, a + 2, a + 3, a, a + 3, a + 1);
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  return geometry;
}

/** 별똥별 하나의 움직임(0~1 진행). 시작점에서 방향으로 거리만큼 가며, 밝기는 가운데가 가장 밝다. */
export interface MeteorPath {
  x: number;
  y: number;
  angle: number;
  distance: number;
  length: number;
  /** 이 별똥별이 나는 시간(초). 없으면 METEOR_SECONDS */
  seconds?: number;
}

/** 별똥별 시간(초). */
export const METEOR_SECONDS = 0.8;
/** 다음 별똥별까지 기다리는 시간(초): 20~45초(정말 가끔, 우연히 보는 느낌). random은 0~1. */
export function nextMeteorDelay(random: number): number {
  return 20 + Math.max(0, Math.min(1, random)) * 25;
}

/** 진행 p(0~1)에서 머리 자리와 밝기. out을 주면 새 객체를 만들지 않고 거기에 써서 돌려준다. */
export function meteorAt(path: MeteorPath, p: number, out?: { x: number; y: number; opacity: number }) {
  const k = Math.max(0, Math.min(1, p));
  const head = out ?? { x: 0, y: 0, opacity: 0 };
  head.x = path.x + Math.cos(path.angle) * path.distance * k;
  head.y = path.y + Math.sin(path.angle) * path.distance * k;
  head.opacity = Math.sin(Math.PI * k);
  return head;
}

/** 별똥별 묶음이 처음 기다리는 시간(초): 다음 기다림(20~45초)의 절반쯤이라 밤이 되자마자 쏟아지지 않는다. */
export function firstMeteorWait(random: number): number {
  return nextMeteorDelay(random) * 0.5;
}

/** 별똥별 하나(여러 개를 번갈아 쓴다): 기다렸다가 진행하고 끝나면 다음을 기다린다. */
export class MeteorShower {
  readonly meshes: THREE.Mesh[];
  private readonly material: THREE.MeshBasicMaterial;
  private readonly geometry: THREE.BufferGeometry;
  private readonly slots: { path: MeteorPath | null; age: number }[];
  private wait: number;
  private readonly head = { x: 0, y: 0, opacity: 0 };

  constructor(
    count: number,
    private readonly spawn: (random: () => number) => MeteorPath,
    private readonly random: () => number = Math.random
  ) {
    this.geometry = meteorGeometry();
    this.material = new THREE.MeshBasicMaterial({
      color: 0xfff6dc,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false
    });
    this.meshes = Array.from({ length: count }, (_, i) => {
      const mesh = new THREE.Mesh(this.geometry, this.material.clone());
      mesh.name = `weather-meteor-${i}`;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.raycast = () => {};
      return mesh;
    });
    this.material.dispose();
    this.slots = this.meshes.map(() => ({ path: null, age: 0 }));
    this.wait = firstMeteorWait(this.random());
  }

  /** 처음 만든 때로 되돌린다(날던 것을 지우고 첫 별똥별까지 다시 기다린다). 다시 짓지 않고 다시 쓸 때 부른다. */
  reset(): void {
    for (let i = 0; i < this.slots.length; i += 1) {
      this.slots[i].path = null;
      this.slots[i].age = 0;
      this.meshes[i].visible = false;
    }
    this.wait = firstMeteorWait(this.random());
  }

  /** 하나라도 날고 있는지 */
  get active(): boolean {
    for (const slot of this.slots) if (slot.path !== null) return true;
    return false;
  }

  /** 바로 하나 띄운다(개발 화면). */
  launch(): void {
    const free = this.slots.find((s) => s.path === null);
    if (!free) return;
    free.path = this.spawn(this.random);
    free.age = 0;
  }

  /** dt만큼 진행한다. enabled면 기다렸다가 새로 띄우고, 아니면 날던 것만 마저 난다. */
  update(dt: number, enabled: boolean): void {
    // 날던 것을 먼저 옮기고, 새로 띄운 것은 다음 프레임부터 난다(띄운 프레임에 dt만큼 건너뛰지 않게)
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      const mesh = this.meshes[i];
      if (!slot.path) {
        mesh.visible = false;
        continue;
      }
      slot.age += dt;
      const p = slot.age / (slot.path.seconds ?? METEOR_SECONDS);
      if (p >= 1) {
        slot.path = null;
        mesh.visible = false;
        continue;
      }
      const head = meteorAt(slot.path, p, this.head);
      mesh.visible = true;
      (mesh.material as THREE.MeshBasicMaterial).opacity = head.opacity;
      // 꼬리 판(길이 1)을 머리가 진행 방향 앞에 오게 놓는다(자리·방향·크기로 정하고 행렬은 그때 한 번 계산한다)
      mesh.position.set(head.x - (Math.cos(slot.path.angle) * slot.path.length) / 2, head.y - (Math.sin(slot.path.angle) * slot.path.length) / 2, 0);
      mesh.rotation.set(0, 0, slot.path.angle);
      mesh.scale.set(slot.path.length, slot.path.length * 2.5, 1);
      mesh.updateMatrix();
    }
    if (enabled) {
      this.wait -= dt;
      if (this.wait <= 0) {
        this.wait = nextMeteorDelay(this.random());
        this.launch();
      }
    }
  }

  dispose(): void {
    this.geometry.dispose();
    for (const m of this.meshes) (m.material as THREE.Material).dispose();
  }
}
