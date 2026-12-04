// 바깥 마을 나무 자리: 마을 안(배치 데이터 VILLAGE_TREES)과 섬 바깥 풀밭(village-island의 islandGroveTrees)의 그루마다 종류·크기·방향·밝기.
// 마을은 바다로 둘러싸인 섬이라 둘레 숲은 심지 않는다. 그루는 모두 LOD1 모델이다.
// 그리기(lobby3d-village)가 이 자리에 나무 모델을 찍고, 가을 낙엽(village-decor)은 A 그루 둘레에만 흩는다. 3D 그리기와 떨어져 있어 테스트에서 바로 부를 수 있다.
import { DEFAULT_VILLAGE_DATA, type VillageData, type VillageTreeSpecies } from "./village";

export type { VillageTreeSpecies };

/** 그루 크기에 곱하는 값(2026-11-18 사용자 결정: 새 모델이 커서 0.9배). */
const TREE_SIZE = 0.9;

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** 나무 한 그루를 찍을 자리. */
export interface VillageTreeSpot {
  species: VillageTreeSpecies;
  /** 모델 단계. 마을 안과 섬 바깥 풀밭 모두 LOD1이다(LOD2는 둘레 숲을 심던 때의 값이라 지금은 쓰지 않는다). */
  lod: 1 | 2;
  x: number;
  z: number;
  scale: number;
  turn: number;
  /** 잎에 곱하는 밝기(그루마다 조금씩 달라 숲이 한 색으로 보이지 않게). */
  shade: number;
}

/** 마을 나무 자리(배치 데이터, 자리마다 종류가 정해져 있다)와 섬 바깥 풀밭 나무(village.ts가 정한 grove). 마을 안 그루의 크기·방향·밝기는 섬 확장 전과 같다. */
function computeTreeSpots(data: VillageData): VillageTreeSpot[] {
  const rnd = seeded(11);
  const spots: VillageTreeSpot[] = [];
  data.layout.trees.forEach(([x, z], i) => {
    spots.push({ species: data.layout.treeKinds[i], lod: 1, x, z, scale: (1.7 + rnd() * 0.35) * TREE_SIZE, turn: rnd() * Math.PI * 2, shade: TREE_SHADE_MIN + rnd() * TREE_SHADE_SPAN });
  });
  const groveRnd = seeded(29);
  for (const t of data.grove) {
    spots.push({ species: t.species, lod: 1, x: t.x, z: t.z, scale: (1.65 + groveRnd() * 0.4) * TREE_SIZE, turn: groveRnd() * Math.PI * 2, shade: TREE_SHADE_MIN + groveRnd() * TREE_SHADE_SPAN });
  }
  return spots;
}

/** 그루마다 잎에 곱하는 밝기 범위(0.9~1.05). */
const TREE_SHADE_MIN = 0.9;
const TREE_SHADE_SPAN = 0.15;

const cache = new WeakMap<VillageData, readonly VillageTreeSpot[]>();

export function villageTreeSpots(data = DEFAULT_VILLAGE_DATA): readonly VillageTreeSpot[] {
  const cached = cache.get(data);
  if (cached) return cached;
  const spots = computeTreeSpots(data);
  cache.set(data, spots);
  return spots;
}
