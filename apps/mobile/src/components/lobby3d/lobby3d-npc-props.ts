import * as THREE from "three";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import { ACTIVITY } from "@/lib/lobby3d/village-activities";
import { UMBRELLA_STYLES } from "./lobby3d-npc-umbrella";

// 마을 이웃의 느긋한 활동 소품(2026-12-06, 텍스처 없는 저폴리 프로시저럴 메시, 꼭짓점 색 하나의 카툰 재질).
//   책(벤치 책 읽기): 이웃 시그니처 색 표지 + 크림 양면 페이지가 얕은 V로 펼쳐진다(48삼각형).
//   낚시: 오른손에 쥔 얇은 나무 낚싯대(손잡이 포함) + 낚싯줄(선) + 바다 위에 뜬 빨강·흰색 찌(56삼각형).
//   물뿌리개(물주기): 몸통 + 손잡이 + 주둥이 + 꼭지(54삼각형), 기울이면 가는 물줄기(선)가 나온다.
// 소품 묶음은 이웃 묶음(npc.group: 자리·방향, 배율 없음)의 자식이고, 그리기(village-roamers)가 매 프레임 손 자리에 옮긴다.
// 이웃 묶음 지역 좌표는 +Z 앞, +Y 위(m)다. 이웃을 버리거나 장면을 바꾸면 dispose가 도형·재질을 모두 버린다.

const PAGE_CREAM = 0xfff4dc;
const ROD_WOOD = 0x9a6a3c;
const GRIP_CORK = 0x5b3a22;
const BOBBER_RED = 0xd8342c;
const BOBBER_WHITE = 0xfafafa;
const CAN_BODY = 0x6fa58c;
const CAN_DARK = 0x4f7f69;
const CAN_ROSE = 0xd8b86a;

/** 소품 치수(m, 소품 지역 좌표). */
export const PROP = {
  /** 낚싯대 길이와, 손에서 앞·위로 기울인 각(라디안, X축). 입질 때 이만큼 더 들어 올린다. */
  rodLength: 1.7,
  rodTilt: 1.0,
  rodLift: 0.5,
  /** 찌 반지름과 물 위 높이(가운데), 잔물결 높이. 입질 때 이만큼 잠긴다. */
  bobberRadius: 0.055,
  bobberY: 0.02,
  bobberBob: 0.012,
  bobberDip: 0.07,
  /** 물뿌리개 주둥이 끝(소품 지역 좌표)과 물을 줄 때 기울이는 각(라디안, X축). */
  spoutTip: new THREE.Vector3(0, 0.026, 0.219),
  canTilt: 0.85,
  /** 책: 손 사이 가운데에서 위·앞으로 이만큼, 위 끝(+Z)을 들어 얼굴 쪽을 보게 하는 각(라디안). */
  bookLift: 0.03,
  bookForward: 0.04,
  bookTilt: -0.6
} as const;

/** 이미 있는 도형을 비색인으로 바꿔 꼭짓점 색 하나(또는 삼각형마다 고르는 색)를 칠한다. */
function paint(geometry: THREE.BufferGeometry, hex: number | ((centroidY: number) => number)): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  const pos = g.getAttribute("position");
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    const y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    c.set(typeof hex === "number" ? hex : hex(y));
    for (let k = 0; k < 3; k += 1) col.set([c.r, c.g, c.b], (i + k) * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** 펼친 책 반쪽(side −1 왼쪽, +1 오른쪽): 표지와 페이지 묶음. 바깥 끝이 조금 들려 얕은 V가 된다. */
function bookHalf(side: -1 | 1, cover: number): THREE.BufferGeometry[] {
  const lift = side * 0.2;
  const coverGeometry = new THREE.BoxGeometry(0.15, 0.012, 0.21).translate(side * 0.075, 0, 0).rotateZ(lift);
  const pageGeometry = new THREE.BoxGeometry(0.138, 0.016, 0.194).translate(side * 0.071, 0.014, 0).rotateZ(lift);
  return [paint(coverGeometry, cover), paint(pageGeometry, PAGE_CREAM)];
}

const triangleCount = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute("position").count) / 3;

export interface BuiltNpcProps {
  /** 소품 넷(책·낚시·물뿌리개·물줄기)을 담는 묶음. 이웃 묶음(npc.group)에 붙인다. */
  group: THREE.Group;
  /** 펼친 책(벤치 책 읽기). */
  book: THREE.Group;
  /** 낚시 묶음: 낚싯대(손 자리, X축으로 기울인다)·찌(바다 위)·낚싯줄(낚싯대 끝 → 찌). */
  fishing: THREE.Group;
  rod: THREE.Group;
  bobber: THREE.Mesh;
  line: THREE.Line;
  /** 물뿌리개(손 자리, X축으로 기울인다)와 물줄기(주둥이 끝 → 땅). */
  can: THREE.Group;
  stream: THREE.Line;
  /** 소품별 삼각형 수. */
  readonly triangles: { book: number; fishing: number; can: number };
  readonly meshes: readonly THREE.Mesh[];
  readonly material: THREE.MeshToonMaterial;
  dispose(): void;
}

/** 이웃의 활동 소품을 짓는다(처음에는 모두 숨김). 재질은 카툰 명암(kit.gradient)을 쓰고 kit.toonMaterials에 올려 명암 단계를 따른다. */
export function buildNpcProps(id: NeighborId, kit: { gradient: THREE.Texture; toonMaterials: THREE.MeshToonMaterial[] }): BuiltNpcProps {
  const material = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: kit.gradient });
  kit.toonMaterials.push(material);
  const meshes: THREE.Mesh[] = [];
  const mesh = (geometry: THREE.BufferGeometry, name: string) => {
    const m = new THREE.Mesh(geometry, material);
    m.name = name;
    // 소품은 누르기 판정에 쓰지 않는다(이웃 캡슐이 받는다)
    m.raycast = () => {};
    m.castShadow = false;
    meshes.push(m);
    return m;
  };

  // 책: 표지 색은 이웃 시그니처(우산 캐노피와 같은 색)
  const book = new THREE.Group();
  book.name = `book-${id}`;
  const cover = UMBRELLA_STYLES[id].canopy;
  const bookParts = [...bookHalf(-1, cover), ...bookHalf(1, cover)];
  bookParts.forEach((g, i) => book.add(mesh(g, `book-${i < 2 ? "left" : "right"}-${i % 2 === 0 ? "cover" : "pages"}`)));

  // 낚싯대: 손잡이(코르크) + 끝으로 가늘어지는 대(+Y로 선다)
  const fishing = new THREE.Group();
  fishing.name = `fishing-${id}`;
  const rod = new THREE.Group();
  rod.name = "fishing-rod";
  rod.add(
    mesh(paint(new THREE.CylinderGeometry(0.008, 0.016, PROP.rodLength, 5, 1, true).translate(0, PROP.rodLength / 2, 0), ROD_WOOD), "fishing-rod-pole"),
    mesh(paint(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 5, 1, true).translate(0, 0.02, 0), GRIP_CORK), "fishing-rod-grip")
  );
  const bobber = mesh(
    paint(new THREE.SphereGeometry(PROP.bobberRadius, 6, 4), (y) => (y > 0 ? BOBBER_RED : BOBBER_WHITE)),
    "fishing-bobber"
  );
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
  const lineMaterial = new THREE.LineBasicMaterial({ color: 0x3b3b3b });
  const line = new THREE.Line(lineGeometry, lineMaterial);
  line.name = "fishing-line";
  line.raycast = () => {};
  line.frustumCulled = false;
  fishing.add(rod, bobber, line);

  // 물뿌리개: 원점이 손잡이를 쥐는 곳, 몸통은 그 아래, 주둥이는 앞(+Z)으로
  const can = new THREE.Group();
  can.name = `watering-can-${id}`;
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.05, -0.08),
    new THREE.Vector3(0, 0.015, -0.03),
    new THREE.Vector3(0, 0.015, 0.03),
    new THREE.Vector3(0, -0.05, 0.06)
  ]);
  can.add(
    mesh(paint(new THREE.CylinderGeometry(0.1, 0.1, 0.15, 6).translate(0, -0.125, 0), CAN_BODY), "watering-can-body"),
    mesh(paint(new THREE.TubeGeometry(handleCurve, 3, 0.014, 3, false), CAN_DARK), "watering-can-handle"),
    mesh(
      paint(new THREE.CylinderGeometry(0.018, 0.012, 0.18, 4, 1, true).translate(0, 0.09, 0).rotateX(0.8).translate(0, -0.1, 0.09), CAN_DARK),
      "watering-can-spout"
    ),
    mesh(
      paint(new THREE.ConeGeometry(0.03, 0.04, 4, 1, true).rotateX(Math.PI).translate(0, 0.02, 0).rotateX(0.8).translate(PROP.spoutTip.x, PROP.spoutTip.y, PROP.spoutTip.z), CAN_ROSE),
      "watering-can-rose"
    )
  );
  const streamGeometry = new THREE.BufferGeometry();
  streamGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
  const streamMaterial = new THREE.LineBasicMaterial({ color: 0x9fd6f2, transparent: true, opacity: 0.85 });
  const stream = new THREE.Line(streamGeometry, streamMaterial);
  stream.name = "watering-stream";
  stream.raycast = () => {};
  stream.frustumCulled = false;

  for (const g of [book, fishing, can, stream]) g.visible = false;
  const group = new THREE.Group();
  group.name = `props-${id}`;
  group.add(book, fishing, can, stream);
  const count = (group: THREE.Object3D) => {
    let n = 0;
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) n += triangleCount(o.geometry);
    });
    return n;
  };
  const lineGeometries = [lineGeometry, streamGeometry];
  const lineMaterials = [lineMaterial, streamMaterial];
  return {
    group, book, fishing, rod, bobber, line, can, stream, meshes, material,
    triangles: { book: count(book), fishing: count(fishing), can: count(can) },
    dispose() {
      group.removeFromParent();
      for (const m of meshes) m.geometry.dispose();
      for (const g of lineGeometries) g.dispose();
      for (const m of lineMaterials) m.dispose();
      const at = kit.toonMaterials.indexOf(material);
      if (at >= 0) kit.toonMaterials.splice(at, 1);
      material.dispose();
    }
  };
}

/** 지금 보일 소품. 책은 앉은 뒤에(seated), 나머지는 그 활동 중일 때만 보인다. 대화·수다·인사로 바뀌면 바로 숨는다. */
export interface NpcPropsShow {
  book: boolean;
  fishing: boolean;
  can: boolean;
}

const tmp = new THREE.Vector3();
const tip = new THREE.Vector3();

/** 두 점을 잇는 선의 꼭짓점을 바꾼다. */
function setLine(line: THREE.Line, a: THREE.Vector3, b: THREE.Vector3): void {
  const attr = line.geometry.getAttribute("position") as THREE.BufferAttribute;
  attr.setXYZ(0, a.x, a.y, a.z);
  attr.setXYZ(1, b.x, b.y, b.z);
  attr.needsUpdate = true;
}

export interface NpcPropsPose {
  /** 오른손·왼손 자리(이웃 묶음 지역 좌표). 왼손이 없으면 오른손만 쓴다. */
  handR: THREE.Vector3;
  handL: THREE.Vector3 | null;
  /** 활동 시간(초): 찌 잔물결·물뿌리개 흔들림에 쓴다. */
  t: number;
  /** 이웃 발밑을 기준으로 한 바다 수면 높이. */
  seaLevel?: number;
  /** 낚시 입질(0~1). */
  bite: number;
  reduceMotion: boolean;
}

/** 소품을 보이거나 숨기고 손 자리로 옮긴다(자세를 얹은 뒤, 매 프레임). */
export function poseNpcProps(props: BuiltNpcProps, show: NpcPropsShow, p: NpcPropsPose): void {
  props.book.visible = show.book;
  props.fishing.visible = show.fishing;
  props.can.visible = show.can;
  props.stream.visible = show.can;
  if (show.book) {
    // 두 손 사이 가운데(왼손이 없으면 오른손 안쪽)에 들고, 위 끝을 들어 얼굴 쪽을 보게
    if (p.handL) tmp.copy(p.handR).add(p.handL).multiplyScalar(0.5);
    else tmp.copy(p.handR).add(tip.set(0.1, 0, 0));
    props.book.position.set(tmp.x, tmp.y + PROP.bookLift, tmp.z + PROP.bookForward);
    props.book.rotation.set(PROP.bookTilt, 0, 0);
  }
  if (show.fishing) {
    const rx = PROP.rodTilt - PROP.rodLift * p.bite;
    props.rod.position.copy(p.handR);
    props.rod.rotation.set(rx, 0, 0);
    // 낚싯대 끝: 손에서 (0, cos, sin) 방향으로 rodLength
    tip.set(p.handR.x, p.handR.y + Math.cos(rx) * PROP.rodLength, p.handR.z + Math.sin(rx) * PROP.rodLength);
    const bob = p.reduceMotion ? 0 : PROP.bobberBob * Math.sin(p.t * 2.2);
    const drift = p.reduceMotion ? 0 : 0.04 * Math.sin(p.t * 0.6);
    props.bobber.position.set(p.handR.x + drift, (p.seaLevel ?? 0) + PROP.bobberY + bob - PROP.bobberDip * p.bite, ACTIVITY.bobberDistance);
    tmp.copy(props.bobber.position).setY(props.bobber.position.y + PROP.bobberRadius);
    setLine(props.line, tip, tmp);
  }
  if (show.can) {
    const sway = p.reduceMotion ? 0 : 0.08 * Math.sin(p.t * 1.3);
    const rx = PROP.canTilt + sway;
    props.can.position.copy(p.handR);
    props.can.rotation.set(rx, 0, 0);
    // 주둥이 끝(X축 회전만)에서 땅으로 가는 물줄기
    const { y, z } = PROP.spoutTip;
    tip.set(p.handR.x + PROP.spoutTip.x, p.handR.y + y * Math.cos(rx) - z * Math.sin(rx), p.handR.z + y * Math.sin(rx) + z * Math.cos(rx));
    tmp.set(tip.x, 0.02, tip.z + 0.12);
    setLine(props.stream, tip, tmp);
  }
}
