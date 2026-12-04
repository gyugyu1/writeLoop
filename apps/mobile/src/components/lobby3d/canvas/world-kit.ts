import * as THREE from "three";
import { gradientTexture } from "./textures";
import type { ToonSettings } from "./types";

export const LINE = 0x3d1b0f;

interface OutlinePart {
  mesh: THREE.Mesh;
  size: THREE.Vector3;
  thickness: number;
}

export class WorldKit {
  materials = new Map<number, THREE.MeshLambertMaterial>();
  toonMaterials: THREE.MeshToonMaterial[] = [];
  outlines: OutlinePart[] = [];
  outlineMaterial = new THREE.MeshBasicMaterial({ color: LINE, side: THREE.BackSide });
  gradient = gradientTexture(3);
  /** 마지막으로 적용한 카툰 설정. 나중에 더한 부품(꾸미기 중 붙인 가구)의 테두리도 같은 두께로 맞춘다. */
  toon: ToonSettings | null = null;

  /** 방과 가구는 부드러운 명암을 쓴다. 카툰 명암(toonMaterials)은 라룹이만 쓴다. */
  soft(color: number): THREE.MeshLambertMaterial {
    let material = this.materials.get(color);
    if (!material) {
      material = new THREE.MeshLambertMaterial({ color });
      this.materials.set(color, material);
    }
    return material;
  }

  part(geometry: THREE.BufferGeometry, color: number, outline = 0.03, parent?: THREE.Object3D): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, this.soft(color));
    if (outline > 0) {
      geometry.computeBoundingBox();
      const size = new THREE.Vector3();
      geometry.boundingBox!.getSize(size);
      const shell = new THREE.Mesh(geometry, this.outlineMaterial);
      shell.raycast = () => {};
      mesh.add(shell);
      const part = { mesh: shell, size, thickness: outline };
      this.outlines.push(part);
      if (this.toon) this.scaleOutline(part, this.toon);
    }
    parent?.add(mesh);
    return mesh;
  }

  applyToon(toon: ToonSettings) {
    this.toon = toon;
    this.gradient.dispose();
    this.gradient = gradientTexture(toon.steps);
    this.toonMaterials.forEach((m) => {
      m.gradientMap = this.gradient;
      m.needsUpdate = true;
    });
    this.outlines.forEach((part) => this.scaleOutline(part, toon));
  }

  private scaleOutline({ mesh, size, thickness }: OutlinePart, toon: ToonSettings) {
    const t = thickness * toon.outline;
    mesh.scale.set(1 + (2 * t) / Math.max(size.x, 0.01), 1 + (2 * t) / Math.max(size.y, 0.01), 1 + (2 * t) / Math.max(size.z, 0.01));
  }
}
