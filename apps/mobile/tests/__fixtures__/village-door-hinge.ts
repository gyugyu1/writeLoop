// 2026-12-04 문 힌지 분리 모델 반영(village-building-doors 납품, feat: 마을 건물 7채의 문을 경첩 노드로 분리).
// 마을 모델(lobby-village.glb)의 집·가구점·옷집에서 문짝을 떼어 경첩 노드 door-<건물> 아래 문짝 메시(door-<건물>-leaf)로 두고,
// 문틀 안쪽 어두운 면(재질 doorway-warm-interior, 색 그림 없이 정점색만)을 건물 메시에 더했다. 그래서 세 건물 묶음의 메시만 바뀌었다.
// 기준 커밋과 메시를 견주는 테스트(107 K4, 114 K4, 115 K3)는 기준 쪽 세 건물 묶음을 이 표의 새 값(문 힌지 분리 GLB 실측)으로 바꾸고,
// 나머지 묶음은 그대로 기준 커밋과 견준다. 점 자리·삼각형 수·sha256은 단언을 약화하지 않고 정확히 고정한다.

/** 문 힌지 분리 뒤 세 건물 묶음의 메시 설명(describeGroups 모양: "묶음 > 메시" → "삼각형/점 수/점 자리 sha256" 목록). */
export const DOOR_HINGE_GROUP_MESHES: Record<string, Record<string, string[]>> = {
  "bld-home": {
    "bld-home > bld-home-mesh": [
      "10241/5228/7ff749cf8fefc646d82acc72a709ec9b5c814f7c478c709883d89067819e6ab6",
      "34/44/a1854aab8777695f0b9afb914dfa26e9746696423a480a49bd6527f6fc31b28f"
    ],
    "bld-home > door-home-leaf": ["1040/520/0bc2a46e903cb152943a071b6bf929447c24bbf849dc73d46efbf35d2e40faf5"]
  },
  "bld-furnitureShop": {
    "bld-furnitureShop > bld-furnitureShop-mesh": [
      "30/60/d37dd58ef1c95c6eb64e7f5d4a82527847635fe152800d38987109c014f47040",
      "34/44/92cd8803fa752158e548d96179ce30985f80cb3c8de29950b66b9564cf519367",
      "9215/4477/8cefa3be0c2b3bea892cc4b74fe1879240a1480bb7acc2245fe273235ff0efc7"
    ],
    "bld-furnitureShop > door-furnitureShop-leaf": ["186/104/88aeb48ab2f1bf1b5e5826b57dfb7f4b99492f08be9499e632091af290d35bbb"]
  },
  "bld-clothingShop": {
    "bld-clothingShop > bld-clothingShop-mesh": [
      "14/28/5745d2025c69b57a55843ed7d8c2224a611072448126f2f9136161217700e06a",
      "34/44/21dbd4d888089d467a8a125386b7a29fe0089a1026f0f8a01db1ffc2daff0c20",
      "4562/2165/7a765be26e6aa6d4e76446aa66c6e29028f53a42cc1e7a9e023d42db0de0c900"
    ],
    "bld-clothingShop > door-clothingShop-leaf": [
      "116/79/1a82294e0fe69351db4f0b87196658477372dbca595e74d2d1d3e0aef261d8c3",
      "2/4/7779348e692a6907c31dfeb15914a8c533b623938d6f09101b341860de7752ee",
      "8/8/7b3a2b16d3ff5684225e1f51f73fe84185a76c39095de9bd50efe7711bbfec16"
    ]
  }
};

/** describeGroups 모양의 기준 쪽 값에서 세 건물 묶음(기준 쪽에 있는 것만)을 문 힌지 분리 뒤 값으로 바꾼다. */
export function doorHingeBase(meshes: Record<string, string[]>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const replaced = new Set<string>();
  for (const [key, descs] of Object.entries(meshes)) {
    const group = key.split(" > ")[0];
    const next = DOOR_HINGE_GROUP_MESHES[group];
    if (!next) {
      out[key] = descs;
      continue;
    }
    if (replaced.has(group)) continue;
    replaced.add(group);
    Object.assign(out, next);
  }
  return out;
}

/** 문 힌지 분리 뒤 라룹이 집(bld-home)의 삼각형·겹치지 않는 점 수(몸체 10241 + 문틀 안쪽 면 34 + 문짝 1040). */
export const DOOR_HINGE_HOME = { triangles: 11315, points: 5760 };
/** 문 힌지 분리 뒤 가구점·옷집의 유리 밖 삼각형 수와 색 그림 없는 재질(문틀 안쪽 면). 유리 삼각형 수는 그대로다(옷집은 문짝 유리 2개가 문짝으로 옮겨 갔다). */
export const DOOR_HINGE_FURNITURE_SHOP = { buildingTriangles: 9435, untextured: ["doorway-warm-interior"] };
export const DOOR_HINGE_CLOTHING_SHOP = { buildingTriangles: 4720, untextured: ["doorway-warm-interior", "doorway-warm-interior"] };
/** 문틀 안쪽 어두운 면의 재질 이름. 색 그림 없이 정점색만 쓴다. */
export const DOORWAY_INTERIOR_MATERIAL = /^doorway-/;
