import * as fs from "fs";
import * as path from "path";
import * as THREE from "three";
import { TERRAIN_KIT_PARTS, type TerrainKitPart } from "@/components/lobby3d/village-terraces-mesh";

// 지형 키트 GLB(assets/models/terrain)를 테스트에서 GLTFLoader 없이 푼다(이 키트가 쓰는 것만: 메시 하나, 프리미티브마다 재질 하나,
// POSITION·NORMAL·TEXCOORD_0·COLOR_0(float32 또는 정규화 uint16), uint16 인덱스). GLTFLoader처럼 프리미티브마다 메시 하나, 재질 이름은 glTF 재질 이름이다.

const KIT_DIR = path.resolve(__dirname, "../../assets/models/terrain");

const FILES: Record<TerrainKitPart, string> = {
  "cliff-straight": "cliff-straight.glb",
  "cliff-corner-outer": "cliff-corner-outer.glb",
  "cliff-corner-inner": "cliff-corner-inner.glb",
  "cliff-plateau-fill": "cliff-plateau-fill.glb",
  "cliff-waterfall": "cliff-waterfall.glb",
  "waterfall-pool-connector": "waterfall-pool-connector.glb",
  "incline-timber": "incline-timber.glb",
  "incline-stone": "incline-stone.glb",
  "water-channel": "water-channel.glb",
  "spring-head": "spring-head.glb"
};

interface Accessor {
  bufferView: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: "SCALAR" | "VEC2" | "VEC3" | "VEC4";
  normalized?: boolean;
}

const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as const;

export function terrainKitFile(part: TerrainKitPart): string {
  return path.join(KIT_DIR, FILES[part]);
}

export function parseTerrainKitGlb(file: string): THREE.Group {
  const buf = fs.readFileSync(file);
  const jsonLength = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLength).toString("utf8"));
  const binStart = 20 + jsonLength + 8;
  const bin = buf.subarray(binStart);
  const read = (index: number) => {
    const a: Accessor = json.accessors[index];
    const view = json.bufferViews[a.bufferView];
    const offset = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const n = a.count * SIZE[a.type];
    const bytes = bin.buffer.slice(bin.byteOffset + offset, bin.byteOffset + offset + n * (a.componentType === 5126 ? 4 : 2));
    if (a.componentType === 5126) return { array: new Float32Array(bytes), size: SIZE[a.type], normalized: false };
    if (a.componentType === 5123) {
      // 정규화 uint16(꼭짓점 색)은 0~1 실수로 풀어 둔다(테스트의 three와 jest 영역의 형식 배열이 달라 three가 정규화를 풀지 못한다)
      const raw = new Uint16Array(bytes);
      if (!a.normalized) return { array: raw, size: SIZE[a.type], normalized: false };
      return { array: Float32Array.from(raw, (v) => v / 65535), size: SIZE[a.type], normalized: false };
    }
    throw new Error(`unsupported componentType ${a.componentType}`);
  };
  const group = new THREE.Group();
  group.name = json.nodes[0].name;
  for (const prim of json.meshes[0].primitives) {
    const g = new THREE.BufferGeometry();
    const names: Record<string, string> = { POSITION: "position", NORMAL: "normal", TEXCOORD_0: "uv", COLOR_0: "color" };
    for (const [key, name] of Object.entries(names)) {
      if (prim.attributes[key] === undefined) continue;
      const { array, size, normalized } = read(prim.attributes[key]);
      g.setAttribute(name, new THREE.BufferAttribute(array, size, normalized));
    }
    const index = read(prim.indices);
    g.setIndex(new THREE.BufferAttribute(index.array, 1));
    const material = new THREE.MeshStandardMaterial();
    material.name = json.materials[prim.material].name;
    const mesh = new THREE.Mesh(g, material);
    mesh.name = material.name;
    group.add(mesh);
  }
  return group;
}

/** 키트 10조각(TERRAIN_KIT_PARTS 차례)을 GLTF 모양({ scene })으로. */
export function loadTerrainKitGltfs(): { scene: THREE.Group }[] {
  return TERRAIN_KIT_PARTS.map((part) => ({ scene: parseTerrainKitGlb(terrainKitFile(part)) }));
}
