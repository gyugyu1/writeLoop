import * as THREE from "three";

type Part = { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>; matrix: THREE.Matrix4 };

// 기본 가구의 불투명 Lambert 재질은 그림 없이 재질색 × 정점색(AO)을 쓴다.
// 같은 식의 결과를 정점색에 구워, 색이나 UV 유무가 달라도 한 번에 그린다.
function bakeParts(parts: Part[]): THREE.BufferGeometry {
  const vertices = parts.reduce((n, { mesh }) => n + mesh.geometry.attributes.position.count, 0);
  const positions = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
  const normals = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
  const colors = new THREE.BufferAttribute(new Float32Array(vertices * 4), 4);
  const indices: number[] = [];
  const vector = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  let offset = 0;
  for (const { mesh, matrix } of parts) {
    const { position, normal, color } = mesh.geometry.attributes;
    const tint = mesh.material.color;
    normalMatrix.getNormalMatrix(matrix);
    for (let i = 0; i < position.count; i++) {
      vector.fromBufferAttribute(position, i).applyMatrix4(matrix);
      positions.setXYZ(offset + i, vector.x, vector.y, vector.z);
      vector.fromBufferAttribute(normal, i).applyNormalMatrix(normalMatrix);
      normals.setXYZ(offset + i, vector.x, vector.y, vector.z);
      colors.setXYZW(
        offset + i,
        tint.r * (color?.getX(i) ?? 1),
        tint.g * (color?.getY(i) ?? 1),
        tint.b * (color?.getZ(i) ?? 1),
        color?.itemSize === 4 ? color.getW(i) : 1
      );
    }
    const index = mesh.geometry.index;
    const count = index?.count ?? position.count;
    for (let i = 0; i < count; i++) indices.push(offset + (index ? index.getX(i) : i));
    offset += position.count;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", positions);
  geometry.setAttribute("normal", normals);
  geometry.setAttribute("color", colors);
  geometry.setIndex(indices);
  return geometry;
}

/** 번들 가구 복제본 하나의 좌표계 안에서만 합친다. 편집·창밖 카메라·의자가 쓰는 뿌리는 그대로 둔다. */
export function mergeFurnitureParts(piece: THREE.Object3D, material: THREE.MeshLambertMaterial): THREE.BufferGeometry[] {
  piece.updateWorldMatrix(true, true);
  const inverse = piece.matrixWorld.clone().invert();
  const batches = new Map<string, Part[]>();
  piece.traverseVisible((mesh) => {
    if (!(mesh instanceof THREE.Mesh) || mesh === piece || mesh.children.length ||
        !(mesh.material instanceof THREE.MeshLambertMaterial) || mesh.material.transparent ||
        !mesh.geometry.attributes.normal || mesh.morphTargetInfluences || mesh instanceof THREE.SkinnedMesh) return;
    const matrix = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
    if (matrix.determinant() <= 0) return;
    const key = [mesh.castShadow, mesh.receiveShadow, mesh.renderOrder, mesh.layers.mask, mesh.frustumCulled].join("/");
    const batch = batches.get(key) ?? [];
    batch.push({ mesh, matrix });
    batches.set(key, batch);
  });
  const geometries: THREE.BufferGeometry[] = [];
  for (const parts of batches.values()) {
    if (parts.length < 2) continue;
    const geometry = bakeParts(parts);
    const merged = new THREE.Mesh(geometry, material);
    const first = parts[0].mesh;
    merged.castShadow = first.castShadow;
    merged.receiveShadow = first.receiveShadow;
    merged.renderOrder = first.renderOrder;
    merged.layers.mask = first.layers.mask;
    merged.frustumCulled = first.frustumCulled;
    for (const { mesh } of parts) mesh.removeFromParent();
    piece.add(merged);
    geometries.push(geometry);
  }
  return geometries;
}
