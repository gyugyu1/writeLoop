import * as THREE from "three";

/** 뼈대로 휘는 상자 메시. 모든 꼭짓점이 bone 번호 뼈를 따른다. morphs가 있으면 그 이름의 모프를 둔다. */
export function skinnedBox(name: string, material: THREE.Material, boneNumber: number, morphs: string[] = []): THREE.SkinnedMesh {
  const geometry = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  const count = geometry.attributes.position.count;
  const skinIndex = new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4);
  const skinWeight = new THREE.Float32BufferAttribute(new Float32Array(count * 4), 4);
  for (let i = 0; i < count; i += 1) {
    skinIndex.setX(i, boneNumber);
    skinWeight.setX(i, 1);
  }
  geometry.setAttribute("skinIndex", skinIndex);
  geometry.setAttribute("skinWeight", skinWeight);
  if (morphs.length) {
    geometry.morphAttributes.position = morphs.map((morph) => {
      const attribute = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
      attribute.name = morph;
      return attribute;
    });
    geometry.morphTargetsRelative = true;
  }
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = name;
  return mesh;
}

export function bonesOf(list: [string, string | null][]) {
  const byName = new Map<string, THREE.Bone>();
  for (const [name, parent] of list) {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.y = parent ? 0.25 : 0;
    if (parent) byName.get(parent)!.add(bone);
    byName.set(name, bone);
  }
  return { byName, bones: list.map(([name]) => byName.get(name)!) };
}

/** 부품 모델: 뼈 순서가 플레이어와 다르다(head가 0번). 메시 이름은 칸 이름이고 중립 회색 정점 색을 갖는다. */
export function fakePart(slot: string, morphs: string[] = []) {
  const { byName, bones } = bonesOf([
    ["root", null],
    ["hips", "root"],
    ["spine", "hips"],
    ["head", "spine"]
  ]);
  const ordered = [bones[3], bones[2], bones[1], bones[0]];
  const scene = new THREE.Group();
  scene.add(byName.get("root")!);
  scene.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(ordered);
  for (const name of slot === "eyes" ? ["eyes", "brows"] : [slot]) {
    const material = new THREE.MeshStandardMaterial();
    material.name = { hair: "hair_tint", brows: "brow_tint", nose: "nose_skin_tint" }[name] ?? name;
    const mesh = skinnedBox(name, material, 0, name === "brows" ? ["extra", "brow_raise"] : morphs);
    const count = mesh.geometry.attributes.position.count;
    mesh.geometry.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(0.8), 3));
    scene.add(mesh);
    mesh.bind(skeleton);
  }
  return { scene, scenes: [scene], animations: [], cameras: [], asset: {}, parser: {}, userData: {} };
}

export const DEFAULT_PART_FILES = [
  "assets/models/appearance/hair/buzz-cut.glb",
  "assets/models/appearance/eyes/button.glb",
  "assets/models/appearance/nose/triangle.glb"
];

export function defaultPartModels() {
  return new Map([
    [DEFAULT_PART_FILES[0], fakePart("hair")],
    [DEFAULT_PART_FILES[1], fakePart("eyes", ["blink"])],
    [DEFAULT_PART_FILES[2], fakePart("nose")],
    ["assets/models/appearance/hair/buzz-cut-under-hat.glb", fakePart("hair")]
  ]);
}
