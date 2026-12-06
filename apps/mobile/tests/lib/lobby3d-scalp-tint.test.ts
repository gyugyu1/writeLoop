/**
 * @jest-environment node
 */
// 모자 아래 뒤통수 칠하기(scalp-tint): 실제 모델(player-human.glb의 head_skin, 모자용 헤어 14종, 서버 모자 9종 7모양)의 쉬는 자세 좌표로
// 뒤통수·옆머리 틈이 남지 않고(모자용 헤어 띠 윗선과 모자 아래 끝 사이 피부가 모두 머리색), 이마·얼굴·귀는 칠하지 않는지 본다.
// 셰이더 글(GLSL ES)이 계산 모듈과 같은 식·수치인지, 재질 하나만 바뀌는지, 켜고 끄기·머리색 유니폼도 본다.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import {
  SCALP_FRAGMENT_GLSL,
  SCALP_FRAGMENT_HEAD_GLSL,
  SCALP_TINT,
  SCALP_VERTEX_GLSL,
  SCALP_VERTEX_HEAD_GLSL,
  createScalpTint,
  installScalpTint,
  scalpTintMask,
  scalpTintShade
} from "@/lib/lobby3d/scalp-tint";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

const MOBILE = join(__dirname, "..", "..");
const PLAYER = join(MOBILE, "assets", "models", "player-human.glb");
const HAIR_DIR = join(MOBILE, "assets", "models", "appearance", "hair");
const SERVER_FILES = join(MOBILE, "..", "backend", "src", "main", "resources", "catalog", "files");
/** 서버 모자 9종. 야구모자 셋(주황·파랑·초록)은 같은 모양이라 7모양이다. */
const HATS = [
  "wear-hat.glb",
  "wear-hat-blue.glb",
  "wear-hat-green.glb",
  "wear-hat-breakwater-bucket.glb",
  "wear-hat-bramble-beret.glb",
  "wear-hat-field-cap.glb",
  "wear-hat-peddler-straw.glb",
  "wear-hat-newsboy-walnut.glb",
  "wear-hat-pawprint-cap.glb"
];

// ---------- glTF 읽기(쉬는 자세 모델 좌표) ----------

type Gltf = {
  scene?: number;
  scenes: { nodes: number[] }[];
  nodes: { name?: string; mesh?: number; skin?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  meshes: { primitives: { attributes: Record<string, number>; indices?: number }[] }[];
  skins?: { joints: number[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean }[];
  bufferViews: { byteOffset?: number; byteStride?: number }[];
};
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

interface Surface {
  /** 꼭짓점 자리(모델 좌표, x y z 순). */
  positions: number[];
  /** 꼭짓점마다 귀 뼈(ear_l·ear_r) 무게. */
  ear: number[];
  triangles: [number, number, number][];
}

function readGlb(file: string, only?: string): Surface {
  const buffer = readFileSync(file);
  const jsonLength = buffer.readUInt32LE(12);
  const gltf = JSON.parse(buffer.toString("utf8", 20, 20 + jsonLength)) as Gltf;
  const bin = buffer.subarray(20 + jsonLength + 8);
  const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const read = (index: number): number[][] => {
    const accessor = gltf.accessors[index];
    const bufferView = gltf.bufferViews[accessor.bufferView];
    const width = WIDTH[accessor.type];
    const size = BYTES[accessor.componentType];
    const stride = bufferView.byteStride ?? width * size;
    const start = (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const rows: number[][] = [];
    for (let i = 0; i < accessor.count; i += 1) {
      const row: number[] = [];
      for (let c = 0; c < width; c += 1) {
        const at = start + i * stride + c * size;
        let v =
          accessor.componentType === 5126
            ? view.getFloat32(at, true)
            : accessor.componentType === 5125
              ? view.getUint32(at, true)
              : accessor.componentType === 5123
                ? view.getUint16(at, true)
                : view.getUint8(at);
        if (accessor.normalized) v /= accessor.componentType === 5123 ? 65535 : 255;
        row.push(v);
      }
      rows.push(row);
    }
    return rows;
  };
  const world: THREE.Matrix4[] = [];
  const walk = (index: number, parent: THREE.Matrix4) => {
    const node = gltf.nodes[index];
    const local = new THREE.Matrix4();
    if (node.matrix) local.fromArray(node.matrix);
    else
      local.compose(
        new THREE.Vector3(...((node.translation ?? [0, 0, 0]) as [number, number, number])),
        new THREE.Quaternion(...((node.rotation ?? [0, 0, 0, 1]) as [number, number, number, number])),
        new THREE.Vector3(...((node.scale ?? [1, 1, 1]) as [number, number, number]))
      );
    world[index] = parent.clone().multiply(local);
    for (const child of node.children ?? []) walk(child, world[index]);
  };
  for (const root of gltf.scenes[gltf.scene ?? 0].nodes) walk(root, new THREE.Matrix4());
  const surface: Surface = { positions: [], ear: [], triangles: [] };
  gltf.nodes.forEach((node, index) => {
    if (node.mesh === undefined || (only && node.name !== only)) return;
    // 뼈대로 휘는 메시는 꼭짓점이 이미 모델 좌표(쉬는 자세)이고, 뼈에 붙이는 모자는 노드 자리를 곱한다(lobby3d-wearables와 같다)
    const matrix = node.skin === undefined ? world[index] : new THREE.Matrix4();
    const joints = node.skin === undefined ? [] : gltf.skins![node.skin].joints.map((j) => gltf.nodes[j].name ?? "");
    for (const primitive of gltf.meshes[node.mesh].primitives) {
      const base = surface.positions.length / 3;
      const positions = read(primitive.attributes.POSITION);
      const point = new THREE.Vector3();
      for (const [x, y, z] of positions) {
        point.set(x, y, z).applyMatrix4(matrix);
        surface.positions.push(point.x, point.y, point.z);
      }
      const jointRows = primitive.attributes.JOINTS_0 === undefined ? null : read(primitive.attributes.JOINTS_0);
      const weightRows = primitive.attributes.WEIGHTS_0 === undefined ? null : read(primitive.attributes.WEIGHTS_0);
      positions.forEach((_, i) => {
        let ear = 0;
        if (jointRows && weightRows) {
          for (let k = 0; k < 4; k += 1) if (/^ear_[lr]$/.test(joints[jointRows[i][k]] ?? "")) ear += weightRows[i][k];
        }
        surface.ear.push(ear);
      });
      const indices = primitive.indices === undefined ? positions.map((_, i) => [i]) : read(primitive.indices);
      for (let t = 0; t + 2 < indices.length; t += 3) surface.triangles.push([base + indices[t][0], base + indices[t + 1][0], base + indices[t + 2][0]]);
    }
  });
  return surface;
}

interface Sample {
  x: number;
  y: number;
  z: number;
  ear: number;
  /** 앞(+Z)에서 잰 방위(도, 0~180). */
  az: number;
}

/** 삼각형마다 무게 중심 좌표 격자(steps 등분)로 점을 고른다. 조각 셰이더가 보간하는 자리와 같다(귀 무게도 보간한다). */
function samples(surface: Surface, steps = 4): Sample[] {
  const out: Sample[] = [];
  const p = surface.positions;
  for (const [a, b, c] of surface.triangles) {
    for (let i = 0; i <= steps; i += 1) {
      for (let j = 0; j <= steps - i; j += 1) {
        const u = i / steps;
        const v = j / steps;
        const w = 1 - u - v;
        const x = p[a * 3] * u + p[b * 3] * v + p[c * 3] * w;
        const y = p[a * 3 + 1] * u + p[b * 3 + 1] * v + p[c * 3 + 1] * w;
        const z = p[a * 3 + 2] * u + p[b * 3 + 2] * v + p[c * 3 + 2] * w;
        const ear = surface.ear[a] * u + surface.ear[b] * v + surface.ear[c] * w;
        out.push({ x, y, z, ear, az: Math.min(179.999, (Math.abs(Math.atan2(x, z - SCALP_TINT.centerZ)) * 180) / Math.PI) });
      }
    }
  }
  return out;
}

/** 방위 칸(도). 70도부터 180도까지(관자놀이 뒤·옆머리·뒤통수). 왼쪽·오른쪽을 따로 본다. */
const BIN = 5;
const binOf = (s: { x: number; az: number }) => `${s.x < 0 ? "R" : "L"}${Math.floor(s.az / BIN) * BIN}`;
const SIDE_DEG = 70;

const head = samples(readGlb(PLAYER, "head_skin"));
const headVertices = (() => {
  const surface = readGlb(PLAYER, "head_skin");
  return surface.ear.map((ear, i) => ({ x: surface.positions[i * 3], y: surface.positions[i * 3 + 1], z: surface.positions[i * 3 + 2], ear }));
})();
const hairFiles = readdirSync(HAIR_DIR).filter((f) => f.endsWith("-under-hat.glb")).sort();
const hairs = new Map(hairFiles.map((f) => [f, samples(readGlb(join(HAIR_DIR, f)))]));
const hats = new Map(HATS.map((f) => [f, samples(readGlb(join(SERVER_FILES, f)), 2)]));

describe("실제 모델 좌표", () => {
  it("모자용 헤어 14종·모자 9종(7모양)을 모두 읽고, 모자용 헤어 띠 윗선은 Y 0.819 근처다", () => {
    expect(hairFiles).toHaveLength(14);
    expect(hats.size).toBe(9);
    for (const [file, points] of hairs) {
      const top = Math.max(...points.map((p) => p.y));
      expect({ file, top: Number(top.toFixed(3)) }).toEqual({ file, top: expect.any(Number) });
      expect(top).toBeGreaterThan(0.815);
      expect(top).toBeLessThan(0.835);
    }
    // 귀(귀 뼈에 묶인 꼭짓점)는 칠하기 시작선보다 아래에 있다
    const earTop = Math.max(...headVertices.filter((v) => v.ear > 0.01).map((v) => v.y));
    expect(earTop).toBeGreaterThan(0.79);
    expect(earTop).toBeLessThan(SCALP_TINT.lineStart);
  });

  it("고치기 전: 어느 모자용 헤어·모자든 뒤통수에는 띠 윗선과 모자 아래 끝 사이 피부가 드러난다(틈이 있었다)", () => {
    for (const [hatFile, hat] of hats) {
      const gapBins = new Set<string>();
      for (const [, hair] of hairs) {
        const hairTop = bandTopOf(hair);
        const hatBottom = bottomAbove(hat, hairTop);
        for (const s of head) {
          if (s.az < 150) continue;
          const bin = binOf(s);
          if (s.y > (hairTop.get(bin) ?? 9) && s.y < (hatBottom.get(bin) ?? -9)) gapBins.add(bin);
        }
      }
      expect({ hatFile, gap: gapBins.size > 0 }).toEqual({ hatFile, gap: true });
    }
  });
});

/** 방위 칸마다 표면의 가장 높은 Y. */
function topOf(points: Sample[]): Map<string, number> {
  const top = new Map<string, number>();
  for (const p of points) top.set(binOf(p), Math.max(top.get(binOf(p)) ?? -9, p.y));
  return top;
}
/** 방위 칸마다 모자 선까지 올라오는 띠(윗선 0.80 위)의 윗선. 귀 둘레처럼 띠가 끊기고 늘어뜨린 머리만 있는 칸은 없다. */
function bandTopOf(points: Sample[]): Map<string, number> {
  const top = topOf(points);
  for (const [bin, y] of top) if (y < 0.8) top.delete(bin);
  return top;
}
/** 방위 칸마다 띠 윗선(floor)보다 위에 있는 모자 표면의 가장 낮은 Y(모자 아래 끝. 턱끈처럼 그 아래로 내려온 것은 뺀다). */
function bottomAbove(points: Sample[], floor: Map<string, number>): Map<string, number> {
  const bottom = new Map<string, number>();
  for (const p of points) {
    const bin = binOf(p);
    if (p.y <= (floor.get(bin) ?? SCALP_TINT.lineFull)) continue;
    bottom.set(bin, Math.min(bottom.get(bin) ?? 9, p.y));
  }
  return bottom;
}

describe("뒤통수·옆머리 틈 0", () => {
  it("다 칠한 선은 띠 윗선(0.819) 바로 아래(약 0.80)이고, 시작선은 귀 윗끝 위다", () => {
    expect(SCALP_TINT.lineFull).toBeLessThanOrEqual(0.806);
    expect(SCALP_TINT.lineStart).toBeGreaterThan(Math.max(...headVertices.filter((v) => v.ear > 0.01).map((v) => v.y)));
  });

  it("모자용 헤어 14종: 옆·뒤(70도 바깥) 띠가 있는 방위 칸은 띠 윗선이 다 칠한 선보다 위이고, 띠가 끊긴 칸은 귀 둘레(60~120도)뿐이다", () => {
    const earAz = headVertices.filter((v) => v.ear > 0.01).map((v) => (Math.abs(Math.atan2(v.x, v.z - SCALP_TINT.centerZ)) * 180) / Math.PI);
    expect(Math.min(...earAz)).toBeGreaterThan(85);
    expect(Math.max(...earAz)).toBeLessThan(115);
    for (const [file, hair] of hairs) {
      const top = bandTopOf(hair);
      for (let deg = SIDE_DEG; deg < 180; deg += BIN) {
        for (const side of ["L", "R"]) {
          const bin = `${side}${deg}`;
          const bandTop = top.get(bin);
          const earZone = deg >= 60 && deg < 120;
          // 귀 둘레는 띠가 끊기거나 늘어뜨린 머리(쌍갈래 묶음 등)만 있어도 된다: 거기서는 다 칠한 선부터 머리색이다(아래 테스트)
          if (earZone && (bandTop === undefined || bandTop < SCALP_TINT.lineFull)) continue;
          expect({ file, bin, aboveFull: (bandTop ?? -9) >= SCALP_TINT.lineFull }).toEqual({ file, bin, aboveFull: true });
        }
      }
    }
  });

  it("모자 9종 x 모자용 헤어 14종: 옆·뒤에서 띠 윗선과 모자 아래 끝 사이에 드러난 head_skin은 모두 머리색(칠할 몫 1)이다", () => {
    let checked = 0;
    for (const [hatFile, hat] of hats) {
      for (const [hairFile, hair] of hairs) {
        const hairTop = bandTopOf(hair);
        const hatBottom = bottomAbove(hat, hairTop);
        for (const s of head) {
          if (s.az < SIDE_DEG) continue;
          const bin = binOf(s);
          const from = Math.max(hairTop.get(bin) ?? SCALP_TINT.lineFull, SCALP_TINT.lineFull);
          const to = hatBottom.get(bin) ?? 1.1;
          if (s.y < from || s.y > to) continue;
          checked += 1;
          const mask = scalpTintMask(s.x, s.y, s.z, s.ear);
          if (mask !== 1) throw new Error(`${hatFile} + ${hairFile}: (${s.x.toFixed(3)}, ${s.y.toFixed(3)}, ${s.z.toFixed(3)}) 칠할 몫 ${mask}`);
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("옆·뒤의 다 칠한 선 위로는 정수리까지 빈틈없이 머리색이다(모자 안쪽이 들여다보여도 피부가 없다)", () => {
    const above = head.filter((s) => s.az >= SIDE_DEG && s.y >= SCALP_TINT.lineFull);
    expect(above.length).toBeGreaterThan(500);
    for (const s of above) expect(scalpTintMask(s.x, s.y, s.z, s.ear)).toBe(1);
    // 정수리(모든 모자 속)는 앞쪽까지 머리색이다
    for (const s of head.filter((p) => p.y >= SCALP_TINT.crownFull)) expect(scalpTintMask(s.x, s.y, s.z, s.ear)).toBe(1);
  });
});

describe("이마·얼굴·귀 침범 0", () => {
  it("칠하기 시작선(0.797) 아래 head_skin(얼굴·볼·턱·귀·목)은 하나도 칠하지 않는다", () => {
    const below = head.filter((s) => s.y < SCALP_TINT.lineStart);
    expect(below.length).toBeGreaterThan(10000);
    for (const s of below) expect(scalpTintMask(s.x, s.y, s.z, s.ear)).toBe(0);
  });

  it("귀(귀 뼈 무게가 있는 꼭짓점과 귀 삼각형)는 높이와 귀 무게 어느 쪽으로도 칠하지 않는다", () => {
    const ears = headVertices.filter((v) => v.ear > 0.01);
    expect(ears.length).toBeGreaterThan(500);
    for (const v of ears) {
      expect(scalpTintMask(v.x, v.y, v.z, v.ear)).toBe(0);
      expect(scalpTintMask(v.x, v.y, v.z, 0)).toBe(0);
      // 높이를 가려도(귀가 시작선 위에 있다고 쳐도) 귀 무게만으로 빠진다
      if (v.ear >= SCALP_TINT.earFull) expect(scalpTintMask(v.x, 0.95, v.z, v.ear)).toBe(0);
    }
    for (const s of head.filter((p) => p.ear >= SCALP_TINT.earStart)) expect(scalpTintMask(s.x, s.y, s.z, s.ear)).toBe(0);
  });

  it("모자 9종마다 앞(50도 안쪽) 이마는 모자 아래 끝까지 피부색 그대로다(밀짚모자·뉴스보이캡·베레모 포함)", () => {
    for (const [hatFile, hat] of hats) {
      // 앞쪽 모자 아래 끝(턱끈 등 띠 윗선 아래로 내려온 것은 뺀다): 그보다 위는 모자 속이다
      const lowest = Math.min(...hat.filter((p) => p.az <= 50 && p.y > 0.82).map((p) => p.y));
      expect({ hatFile, belowCrown: lowest + 0.02 < SCALP_TINT.crownStart }).toEqual({ hatFile, belowCrown: true });
      // 드러난 이마와 모자 아래 끝에서 2cm 안쪽까지
      const forehead = head.filter((s) => s.az <= 50 && s.y < lowest + 0.02);
      expect(forehead.length).toBeGreaterThan(100);
      for (const s of forehead) {
        const mask = scalpTintMask(s.x, s.y, s.z, s.ear);
        if (mask !== 0) throw new Error(`${hatFile}: 이마 (${s.x.toFixed(3)}, ${s.y.toFixed(3)}, ${s.z.toFixed(3)}) 칠할 몫 ${mask}`);
      }
    }
  });

  it("관자놀이(50~70도)는 앞으로 갈수록 머리색이 옅어진다(갈라진 경계 없이 잇는다)", () => {
    const at = (deg: number) => {
      const r = 0.2;
      const a = (deg * Math.PI) / 180;
      return scalpTintMask(Math.sin(a) * r, 0.85, SCALP_TINT.centerZ + Math.cos(a) * r);
    };
    expect(at(50)).toBeCloseTo(0, 2);
    expect(at(70)).toBeCloseTo(1, 2);
    let last = -1;
    for (let deg = 45; deg <= 75; deg += 1) {
      expect(at(deg)).toBeGreaterThanOrEqual(last);
      last = at(deg);
    }
  });
});

describe("색과 명암", () => {
  it("칠한 자리는 모자용 헤어 띠의 평균 명암을 곱하고, 모자 그늘 쪽으로 조금 어두워진다", () => {
    expect(scalpTintShade(0.8)).toBeCloseTo(SCALP_TINT.shade, 5);
    expect(scalpTintShade(SCALP_TINT.brimStart)).toBeCloseTo(SCALP_TINT.shade, 5);
    expect(scalpTintShade(0.95)).toBeCloseTo(SCALP_TINT.shade * (1 - SCALP_TINT.brimShadow), 5);
    expect(scalpTintShade(0.85)).toBeLessThan(scalpTintShade(0.83));
  });
});

// ---------- 셰이더 ----------

const renderer = {} as THREE.WebGLRenderer;
function compile(material: THREE.Material) {
  const lib = THREE.ShaderLib.toon;
  const shader = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, renderer);
  return shader;
}
/** #include를 three 셰이더 조각으로 펼친다. */
function resolve(src: string): string {
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
  return src.replace(/^[ \t]*#include +<([\w\d.]+)>/gm, (_, name: string) => resolve(chunks[name]));
}

describe("셰이더(GLSL ES, three 0.187)", () => {
  const glsl = [SCALP_VERTEX_HEAD_GLSL, SCALP_VERTEX_GLSL, SCALP_FRAGMENT_HEAD_GLSL, SCALP_FRAGMENT_GLSL];

  it("더하는 글은 ASCII만 쓰고, 괄호가 맞으며, 치환되지 않은 값·정수 리터럴이 없다", () => {
    for (const src of glsl) {
      expect(src).toMatch(/^[\x09\x0a\x0d\x20-\x7e]*$/);
      expect(src).not.toMatch(/undefined|NaN|Infinity|\$\{/);
      expect(src.split("{").length).toBe(src.split("}").length);
      expect(src.split("(").length).toBe(src.split(")").length);
      const code = src.replace(/\/\/.*$/gm, "").replace(/^#.*$/gm, "");
      expect(code.match(/(?<![\w.])\d+(?![\w.])/g)).toBeNull();
    }
    // 정점·조각의 varying이 같다
    const varyings = (src: string) => [...src.matchAll(/^varying\s+\w+\s+(\w+)\s*;/gm)].map((m) => m[1]).sort();
    expect(varyings(SCALP_VERTEX_HEAD_GLSL)).toEqual(["vScalpEar", "vScalpPosition"]);
    expect(varyings(SCALP_FRAGMENT_HEAD_GLSL)).toEqual(varyings(SCALP_VERTEX_HEAD_GLSL));
  });

  it("셰이더 수치는 계산 모듈(SCALP_TINT)과 같다", () => {
    const f = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`);
    const S = SCALP_TINT;
    expect(SCALP_FRAGMENT_HEAD_GLSL).toContain(`vec2 d = vec2( p.x, p.z - ${f(S.centerZ)} );`);
    expect(SCALP_FRAGMENT_HEAD_GLSL).toContain(`smoothstep( ${f(S.sideCos)}, ${f(S.frontCos)}, front )`);
    expect(SCALP_FRAGMENT_HEAD_GLSL).toContain(`smoothstep( ${f(S.crownStart)}, ${f(S.crownFull)}, p.y )`);
    expect(SCALP_FRAGMENT_HEAD_GLSL).toContain(`smoothstep( ${f(S.lineStart)}, ${f(S.lineFull)}, p.y )`);
    expect(SCALP_FRAGMENT_HEAD_GLSL).toContain(`smoothstep( ${f(S.earStart)}, ${f(S.earFull)}, ear )`);
    expect(SCALP_FRAGMENT_HEAD_GLSL).toContain(`${f(S.shade)} * ( 1.0 - ${f(S.brimShadow)} * smoothstep( ${f(S.brimStart)}, ${f(S.brimFull)}, y ) )`);
    // 50도·70도의 cos
    expect(S.frontCos).toBeCloseTo(Math.cos((50 * Math.PI) / 180), 3);
    expect(S.sideCos).toBeCloseTo(Math.cos((70 * Math.PI) / 180), 3);
  });

  it("head_skin Toon 재질만 바꾼다: 기존 onBeforeCompile을 먼저 부르고, 캐시 키에 원래 키를 남기며, 유니폼은 같은 객체다", () => {
    const material = new THREE.MeshToonMaterial();
    const body = new THREE.MeshToonMaterial();
    const calls: string[] = [];
    material.onBeforeCompile = () => {
      calls.push("before");
    };
    material.customProgramCacheKey = () => "base-key";
    const scalp = createScalpTint();
    installScalpTint(material, scalp, [3, 4]);
    expect(material.customProgramCacheKey()).toBe("base-key|writeloop-scalp-tint-v1");
    expect(body.customProgramCacheKey()).not.toContain("scalp");
    const shader = compile(material);
    expect(calls).toEqual(["before"]);
    expect(shader.uniforms.scalpTint).toBe(scalp.uniforms.scalpTint);
    expect(shader.uniforms.scalpHairColor).toBe(scalp.uniforms.scalpHairColor);
    expect(shader.uniforms.scalpEarBones.value.toArray()).toEqual([3, 4]);
    // 다른 재질(몸·코)의 셰이더는 그대로다
    const plain = compile(body);
    expect(plain.vertexShader).toBe(THREE.ShaderLib.toon.vertexShader);
    expect(plain.fragmentShader).toBe(THREE.ShaderLib.toon.fragmentShader);
    // 펼친 셰이더에서 휘기 전 자리를 넘긴 뒤에 뼈대로 휘고, 텍스처·정점 색을 정한 뒤 조명 전에 색을 바꾼다
    const vertex = resolve(shader.vertexShader);
    const fragment = resolve(shader.fragmentShader);
    expect(vertex.indexOf("vScalpPosition = position;")).toBeGreaterThan(vertex.indexOf("vec3 transformed = vec3( position );"));
    expect(vertex.indexOf("vScalpPosition = position;")).toBeLessThan(vertex.indexOf("transformed = ( bindMatrixInverse * skinned ).xyz;"));
    expect(vertex).toContain("#ifdef USE_SKINNING");
    const tint = fragment.indexOf("diffuseColor.rgb = mix( diffuseColor.rgb, scalpHairColor");
    expect(tint).toBeGreaterThan(fragment.indexOf("vec4 diffuseColor = vec4( diffuse, opacity );"));
    expect(tint).toBeGreaterThan(fragment.indexOf("diffuseColor *= sampledDiffuseColor;"));
    expect(tint).toBeLessThan(fragment.indexOf("RE_Direct( directLight"));
    // 판정 함수는 쓰기 전에 정의된다
    expect(fragment.indexOf("float scalpTintMask(")).toBeLessThan(fragment.indexOf("scalpTintMask( vScalpPosition"));
    // 꺼져 있으면(scalpTint 0) 색을 건드리지 않는다
    expect(SCALP_FRAGMENT_GLSL).toMatch(/if \( scalpTint > 0\.0 \) \{/);
    material.dispose();
    body.dispose();
  });

  it("귀 뼈가 없으면 어느 뼈 번호와도 맞지 않는 값으로 둔다", () => {
    const scalp = createScalpTint();
    installScalpTint(new THREE.MeshToonMaterial(), scalp, [-1, -1]);
    expect(scalp.uniforms.scalpEarBones.value.toArray()).toEqual([-10, -10]);
  });
});

describe("켜고 끄기·머리색", () => {
  it("모자용 헤어가 붙어 있는 동안만 켜지고, 끄는 함수는 두 번 불러도 한 번만 끈다", () => {
    const scalp = createScalpTint();
    expect(scalp.uniforms.scalpTint.value).toBe(0);
    const a = scalp.show();
    const b = scalp.show();
    expect(scalp.uniforms.scalpTint.value).toBe(1);
    a();
    a();
    expect(scalp.uniforms.scalpTint.value).toBe(1);
    b();
    expect(scalp.uniforms.scalpTint.value).toBe(0);
  });

  it("머리색은 sRGB 글을 선형으로 바꿔 넣어 헤어 재질 색과 같다", () => {
    const scalp = createScalpTint();
    scalp.setHairColor("#9B5235");
    expect(scalp.uniforms.scalpHairColor.value.equals(new THREE.Color("#9B5235"))).toBe(true);
  });
});
