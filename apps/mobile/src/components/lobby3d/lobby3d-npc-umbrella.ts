import * as THREE from "three";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";

// 비 오는 마을에서 산책 이웃이 드는 시그니처 우산(텍스처 없는 저폴리 프로시저럴 메시, 이웃당 약 94~114삼각형).
// 8각 캐노피(꼭짓점·가운데 고리·테두리 2단으로 살짝 둥근 지붕) + 둥근 꼭지 + 얇은 대 + J자 나무 손잡이. 색은 꼭짓점 색 하나의 카툰 재질로 칠한다.
// 원점은 손잡이를 쥐는 곳(오른손)이고 +Y로 대가 선다. 그리기(village-roamers)가 매 프레임 손 자리에 옮기고 펴기·젖히기를 정한다(poseUmbrella).

export type UmbrellaPattern = "rim" | "dots" | "stripes" | "accentPanels";

export interface UmbrellaStyle {
  /** 캐노피 바탕색과 포인트 색(테두리·점·줄무늬·꼭지). */
  canopy: number;
  accent: number;
  pattern: UmbrellaPattern;
}

/** 이웃별 우산 색감. */
export const UMBRELLA_STYLES: Record<NeighborId, UmbrellaStyle> = {
  /** 올리버: 하늘색 캐노피 + 구름 크림 테두리 */
  oliver: { canopy: 0x8ec9ec, accent: 0xfff4dc, pattern: "rim" },
  /** 헤이즐: 버섯 빨강 캐노피 + 크림 흰 점박이 */
  hazel: { canopy: 0xc9352c, accent: 0xfff7e8, pattern: "dots" },
  /** 마일로: 따뜻한 테라코타 + 크림 줄무늬 */
  milo: { canopy: 0xc8653d, accent: 0xf7e3c1, pattern: "stripes" },
  /** 루나: 딥 인디고 + 연한 금빛 테두리·꼭지 */
  luna: { canopy: 0x2c2d6e, accent: 0xf1d98c, pattern: "rim" },
  /** 카일: 포레스트 틸 + 크림 포인트 조각 */
  kyle: { canopy: 0x1f6e64, accent: 0xf4ebd3, pattern: "accentPanels" }
};

const HANDLE_WOOD = 0x8b5a32;
const SHAFT_COLOR = 0x4f3f33;

/** 우산 치수(세계 m). */
export const UMBRELLA = {
  /** 캐노피 반지름과, 꼭짓점에서 가운데 고리·테두리까지 내려오는 높이. */
  radius: 0.92,
  midRadius: 0.55,
  midDrop: 0.1,
  rimDrop: 0.32,
  /** 편 우산의 테두리가 머리 꼭대기(귀 포함)보다 이만큼 위에 온다. */
  headClear: 0.14,
  /** 편 우산 대 길이의 최소값과, 접은 우산의 대 길이(손에서 꼭지까지 짧게 들어 땅에 닿지 않는다). */
  minShaft: 0.55,
  closedShaft: 0.42,
  /** 접은 캐노피 배율(가로는 대에 감기고 세로는 그대로). */
  closedWidth: 0.14,
  /** 대화 중 어깨 뒤로 젖히는 각(라디안). 캐노피가 얼굴·대화 카메라를 가리지 않게 머리 뒤로 간다. */
  shoulderTilt: 0.85,
  /** 걸을 때 앞으로 살짝 기울이는 각(라디안). */
  walkTilt: 0.08
} as const;

export interface BuiltUmbrella {
  group: THREE.Group;
  /** 삼각형 수(메시 넷의 합). */
  readonly triangles: number;
  /** 메시들(테스트·재질 확인용). */
  readonly meshes: readonly THREE.Mesh[];
  readonly material: THREE.MeshToonMaterial;
  /** 캐노피 묶음(대 끝에 붙는다). 펴기·접기는 이 배율로 한다. */
  readonly canopy: THREE.Group;
  dispose(): void;
}

/** 꼭짓점 색을 붙인 비색인 도형. 삼각형마다 color 하나. */
function coloredGeometry(triangles: { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; color: THREE.Color }[]): THREE.BufferGeometry {
  const pos = new Float32Array(triangles.length * 9);
  const col = new Float32Array(triangles.length * 9);
  triangles.forEach((t, i) => {
    [t.a, t.b, t.c].forEach((v, k) => {
      pos.set([v.x, v.y, v.z], i * 9 + k * 3);
      col.set([t.color.r, t.color.g, t.color.b], i * 9 + k * 3);
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** 이미 있는 도형에 한 가지 꼭짓점 색을 칠한다(비색인으로 바꿔 삼각형 수를 셀 수 있게 한다). */
function paint(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  const c = new THREE.Color(hex);
  const count = g.getAttribute("position").count;
  const col = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

/** 캐노피(꼭짓점이 원점, 아래로 퍼진다): 8조각 × (꼭짓점 삼각형 + 고리~테두리 사각형) + 무늬. */
function canopyGeometry(style: UmbrellaStyle): THREE.BufferGeometry {
  const base = new THREE.Color(style.canopy);
  const accent = new THREE.Color(style.accent);
  const apex = new THREE.Vector3(0, 0, 0);
  const ring = (r: number, y: number, i: number) => {
    const a = (i / 8) * Math.PI * 2;
    return new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
  };
  const tris: { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; color: THREE.Color }[] = [];
  for (let i = 0; i < 8; i += 1) {
    const color = (style.pattern === "stripes" && i % 2 === 1) || (style.pattern === "accentPanels" && i % 4 === 0) ? accent : base;
    const m0 = ring(UMBRELLA.midRadius, -UMBRELLA.midDrop, i);
    const m1 = ring(UMBRELLA.midRadius, -UMBRELLA.midDrop, i + 1);
    const r0 = ring(UMBRELLA.radius, -UMBRELLA.rimDrop, i);
    const r1 = ring(UMBRELLA.radius, -UMBRELLA.rimDrop, i + 1);
    // 바깥(위)이 앞면이 되게 감는다
    tris.push({ a: apex, b: m0, c: m1, color });
    tris.push({ a: m0, b: r0, c: r1, color }, { a: m0, b: r1, c: m1, color });
    if (style.pattern === "rim") {
      // 테두리 띠: 테두리에서 조금 더 넓고 낮게
      const b0 = ring(UMBRELLA.radius * 1.04, -UMBRELLA.rimDrop - 0.06, i);
      const b1 = ring(UMBRELLA.radius * 1.04, -UMBRELLA.rimDrop - 0.06, i + 1);
      tris.push({ a: r0, b: b0, c: b1, color: accent }, { a: r0, b: b1, c: r1, color: accent });
    }
    if (style.pattern === "dots" && i % 2 === 0) {
      // 점박이: 조각 가운데(고리~테두리 사이) 위에 오각형 점 하나를 살짝 띄운다
      const center = m0.clone().add(m1).add(r0).add(r1).multiplyScalar(0.25);
      const normal = new THREE.Vector3().subVectors(r0, m0).cross(new THREE.Vector3().subVectors(m1, m0)).normalize();
      // 바깥(위)을 보게
      if (normal.y < 0) normal.multiplyScalar(-1);
      center.addScaledVector(normal, 0.008);
      const u = new THREE.Vector3().subVectors(m1, m0).normalize();
      const v = new THREE.Vector3().crossVectors(normal, u).normalize();
      const dot = (k: number) => {
        const a = (k / 5) * Math.PI * 2;
        return center.clone().addScaledVector(u, Math.cos(a) * 0.1).addScaledVector(v, Math.sin(a) * 0.1);
      };
      for (let k = 0; k < 5; k += 1) tris.push({ a: center, b: dot(k), c: dot(k + 1), color: accent });
    }
  }
  return coloredGeometry(tris);
}

/** J자 손잡이(원점에서 아래로 내려가 앞(+Z)으로 감아 올라온다). */
function handleGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.02, 0),
    new THREE.Vector3(0, -0.12, 0),
    new THREE.Vector3(0, -0.2, 0.05),
    new THREE.Vector3(0, -0.17, 0.12),
    new THREE.Vector3(0, -0.11, 0.13)
  ]);
  return paint(new THREE.TubeGeometry(curve, 5, 0.026, 4, false), HANDLE_WOOD);
}

const triangleCount = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute("position").count) / 3;

/** 이웃의 우산을 짓는다. 재질은 카툰 명암(kit.gradient)을 쓰고 kit.toonMaterials에 올려 명암 단계를 따른다. */
export function buildUmbrella(id: NeighborId, kit: { gradient: THREE.Texture; toonMaterials: THREE.MeshToonMaterial[] }): BuiltUmbrella {
  const style = UMBRELLA_STYLES[id];
  const material = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: kit.gradient, side: THREE.DoubleSide });
  kit.toonMaterials.push(material);
  const group = new THREE.Group();
  group.name = `umbrella-${id}`;
  // 대: 높이 1의 육각보다 가벼운 오각 기둥(y 0~1). 길이는 shaft.scale.y로 정한다
  const shaftGeometry = paint(new THREE.CylinderGeometry(0.018, 0.018, 1, 5, 1, true).translate(0, 0.5, 0), SHAFT_COLOR);
  const shaft = new THREE.Mesh(shaftGeometry, material);
  shaft.name = "umbrella-shaft";
  const canopy = new THREE.Group();
  canopy.name = "umbrella-canopy";
  const cloth = new THREE.Mesh(canopyGeometry(style), material);
  cloth.name = "umbrella-cloth";
  const tip = new THREE.Mesh(paint(new THREE.IcosahedronGeometry(0.05, 0).translate(0, 0.03, 0), style.accent), material);
  tip.name = "umbrella-tip";
  canopy.add(cloth, tip);
  const handle = new THREE.Mesh(handleGeometry(), material);
  handle.name = "umbrella-handle";
  group.add(shaft, canopy, handle);
  const meshes = [shaft, cloth, tip, handle];
  for (const m of meshes) {
    // 우산은 누르기 판정에 쓰지 않는다(이웃 캡슐이 받는다)
    m.raycast = () => {};
    m.castShadow = false;
  }
  group.visible = false;
  return {
    group,
    meshes,
    material,
    canopy,
    triangles: meshes.reduce((sum, m) => sum + triangleCount(m.geometry), 0),
    dispose() {
      group.removeFromParent();
      for (const m of meshes) m.geometry.dispose();
      const at = kit.toonMaterials.indexOf(material);
      if (at >= 0) kit.toonMaterials.splice(at, 1);
      material.dispose();
    }
  };
}

/** 우산 드는 모양: 펴서 머리 위(open), 대화 중 어깨 뒤로 젖힘(shoulder), 접어 손에 늘어뜨림(closed). */
export type UmbrellaMode = "open" | "shoulder" | "closed";

export interface UmbrellaPose {
  /** 손 자리(이웃 묶음 기준 지역 좌표, m). */
  hand: THREE.Vector3;
  /** 비 무게(0이면 숨긴다, 0~1로 톡 커지며 나타나고 줄어들며 사라진다). */
  rain: number;
  /** 펴진 정도(1 펴짐, 0 접힘). */
  open: number;
  /** 어깨 뒤로 젖힌 정도(0~1). */
  shoulder: number;
  /** 머리 꼭대기 높이(m, 귀 포함). 편 캐노피 테두리가 이보다 headClear 위에 온다. */
  top: number;
  /** 걷는 중인지(앞으로 살짝 기울인다). */
  walking: boolean;
}

/**
 * 우산을 손 자리에 옮기고 펴기·접기·젖히기를 정한다(매 프레임). 편 우산은 대 길이를 늘여 캐노피가 머리 위에 오고,
 * 대화 중(shoulder)에는 뒤(−Z)로 젖혀 얼굴 앞을 비우며, 접힌 우산은 거꾸로 들어 꼭지가 아래로 늘어진다(땅에 닿지 않게 짧게).
 */
export function poseUmbrella(u: BuiltUmbrella, p: UmbrellaPose): void {
  u.group.visible = p.rain > 0.001;
  if (!u.group.visible) return;
  const s = p.rain * p.rain * (3 - 2 * p.rain);
  u.group.scale.setScalar(Math.max(0.001, s));
  u.group.position.copy(p.hand);
  const open = Math.min(1, Math.max(0, p.open));
  const shaftOpen = Math.max(UMBRELLA.minShaft, p.top + UMBRELLA.headClear + UMBRELLA.rimDrop - p.hand.y);
  const shaftLength = UMBRELLA.closedShaft + (shaftOpen - UMBRELLA.closedShaft) * open;
  const shaft = u.meshes[0];
  shaft.scale.set(1, shaftLength, 1);
  u.canopy.position.set(0, shaftLength, 0);
  const width = UMBRELLA.closedWidth + (1 - UMBRELLA.closedWidth) * open;
  u.canopy.scale.set(width, 1, width);
  // 젖히기(X축 음수면 위가 뒤로 간다), 접히면 거꾸로(π) 들어 꼭지가 아래로
  const tilt = -UMBRELLA.shoulderTilt * p.shoulder * open + (p.walking ? UMBRELLA.walkTilt * open : 0);
  u.group.rotation.set(tilt + Math.PI * (1 - open), 0, 0);
}
