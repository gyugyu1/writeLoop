import * as THREE from "three";
import { houseExteriorColor, type HouseExteriorSlot } from "@/lib/house-upgrade";
import type { HouseEquippedStyles } from "@/lib/types/house-upgrade";

// 마을의 내 집에 외관 리모델링(지붕·외벽·문 스타일, 인테리어 공방)을 칠한다.
// - 증축한 집(Lv.2~4, player-house-lv2~4.glb): 재질 슬롯 mat-house-roof·mat-house-wall·mat-house-door의 기본색을 스타일 색으로 바꾼다
//   (정점 명암은 그대로 곱해진다). Lv.4의 청록 탑 지붕(mat-house-turret-roof)·창틀·유리·초목 같은 다른 슬롯은 원래 색을 지킨다.
// - Lv.1 집(마을 모델에 구운 bld-home): 지붕·외벽·문이 그림 하나(warm cream and timber)를 함께 써서 재질을 나눌 수 없다.
//   그래서 셰이더에서 그림 색으로 부위를 가려 칠한다: 빨간 기와 → 지붕 색, 크림 회벽 → 외벽 색, 문짝(door-home-leaf)의 초록 판 → 문 색.
//   그림의 밝기 변화(기와 줄·판자 결)는 남기고, 나무 틀·창·손잡이 같은 다른 색은 그대로 둔다. 기본 스타일이면 칠하지 않는다(원래 그림 그대로).
// 스타일을 바꾸면 마을을 다시 짓지 않고 색 값만 바꾼다(applyHomeExterior).

export type HouseExteriorStyles = Pick<HouseEquippedStyles, HouseExteriorSlot>;

/** 증축한 집 모델의 외관 슬롯 재질 이름. */
const SLOT_OF_MATERIAL: Readonly<Record<string, HouseExteriorSlot>> = {
  "mat-house-roof": "roof",
  "mat-house-wall": "wall",
  "mat-house-door": "door"
};

/** 증축한 집 모델 재질 이름이면 그 외관 슬롯(지붕·외벽·문, 나머지 슬롯은 null). */
export function houseSlotOfMaterial(name: string): HouseExteriorSlot | null {
  return SLOT_OF_MATERIAL[name] ?? null;
}

/** 증축한 집 모델의 재질인지(재질 색을 지켜 그린다). */
export function isHouseModelMaterial(name: string): boolean {
  return /^mat-house-/.test(name);
}

interface RemapUniforms {
  houseRoofColor: { value: THREE.Color };
  houseWallColor: { value: THREE.Color };
  houseDoorColor: { value: THREE.Color };
  /** x 지붕, y 외벽, z 문을 칠하는지(1 칠함, 0 원래 그림). */
  houseRemapOn: { value: THREE.Vector3 };
}

/** 외관을 칠할 대상: 증축한 집의 슬롯 재질(기본색 기억)과 Lv.1 집 셰이더 유니폼. */
export interface HomeExteriorTargets {
  slots: { slot: HouseExteriorSlot; material: THREE.MeshLambertMaterial; base: THREE.Color }[];
  remaps: { uniforms: RemapUniforms; parts: readonly HouseExteriorSlot[] }[];
}

export function emptyHomeExteriorTargets(): HomeExteriorTargets {
  return { slots: [], remaps: [] };
}

/** 증축한 집의 슬롯 재질을 기억한다(지금 기본색을 함께). */
export function addHomeSlotMaterial(targets: HomeExteriorTargets, slot: HouseExteriorSlot, material: THREE.MeshLambertMaterial): void {
  targets.slots.push({ slot, material, base: material.color.clone() });
}

const REMAP_GLSL = /* glsl */ `
uniform vec3 houseRoofColor;
uniform vec3 houseWallColor;
uniform vec3 houseDoorColor;
uniform vec3 houseRemapOn;
// 그림 색(선형)으로 부위를 가려 스타일 색으로 바꾼다. 밝기 변화는 남긴다
vec3 houseRemap(vec3 c) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  if (houseRemapOn.x > 0.5 && c.r > 0.6 && c.g < 0.3 * c.r && c.b < 0.02) return houseRoofColor * clamp(c.r / 0.87, 0.55, 1.2);
  if (houseRemapOn.y > 0.5 && c.g > 0.45 && c.b > 0.33 && c.r - c.b < 0.4) return houseWallColor * clamp(l / 0.7, 0.6, 1.2);
  if (houseRemapOn.z > 0.5 && c.g > 1.3 * c.r && c.b < 0.05) return houseDoorColor * clamp(l / 0.22, 0.5, 1.3);
  return c;
}
`;

/**
 * Lv.1 집 재질에 그림 색 다시 칠하기를 켠다(parts: 몸체는 지붕·외벽, 문짝은 문). 건물 디더(enableOcclusionDither)보다 먼저 부른다
 * (디더가 이 셰이더 수정을 이어서 부른다). 처음에는 모두 꺼져 있어 원래 그림 그대로다.
 */
export function enableBakedHomeRemap(targets: HomeExteriorTargets, material: THREE.MeshLambertMaterial, parts: readonly HouseExteriorSlot[]): void {
  const uniforms: RemapUniforms = {
    houseRoofColor: { value: new THREE.Color() },
    houseWallColor: { value: new THREE.Color() },
    houseDoorColor: { value: new THREE.Color() },
    houseRemapOn: { value: new THREE.Vector3() }
  };
  const before = material.onBeforeCompile;
  const baseKey = material.customProgramCacheKey();
  material.onBeforeCompile = function houseRemapCompile(shader, renderer) {
    before.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${REMAP_GLSL}`)
      .replace("#include <map_fragment>", "#include <map_fragment>\n  diffuseColor.rgb = houseRemap(diffuseColor.rgb);");
  };
  material.customProgramCacheKey = () => `${baseKey}|house-remap`;
  material.needsUpdate = true;
  targets.remaps.push({ uniforms, parts });
}

/** 외관 스타일을 칠한다. 기본 스타일은 증축한 집이면 모델 기본색, Lv.1이면 원래 그림이다. */
export function applyHomeExterior(targets: HomeExteriorTargets, styles: HouseExteriorStyles): void {
  for (const { slot, material, base } of targets.slots) {
    const color = houseExteriorColor(styles[slot]);
    if (color === null) material.color.copy(base);
    else material.color.set(color);
  }
  for (const { uniforms, parts } of targets.remaps) {
    const on = (slot: HouseExteriorSlot) => (parts.includes(slot) ? houseExteriorColor(styles[slot]) : null);
    const roof = on("roof");
    const wall = on("wall");
    const door = on("door");
    if (roof !== null) uniforms.houseRoofColor.value.set(roof);
    if (wall !== null) uniforms.houseWallColor.value.set(wall);
    if (door !== null) uniforms.houseDoorColor.value.set(door);
    uniforms.houseRemapOn.value.set(roof === null ? 0 : 1, wall === null ? 0 : 1, door === null ? 0 : 1);
  }
}
