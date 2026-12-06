// 마을 풀밭 바탕에 섞을 맨땅·이끼 자리 지도. 셰이더가 이 지도(R = 맨땅 몫, G = 이끼 몫)와 잡음 그림으로 무늬 다섯(짧은 풀·무성한 풀·클로버·이끼·맨땅)을 섞는다.
// 3D 그리기와 떨어져 있어 테스트에서 바로 부를 수 있다. 좌표는 마을 칸 단위(x 왼쪽→오른쪽, z 뒤→앞). 늘 같은 결과다.
// - 맨땅: 둥근 길 경계 둘레(밖으로 약 1.2칸)와 건물 문 앞(약 2.4칸 안)에 바래며 섞인다(많이 다니는 곳). 경계가 딱 끊기지 않게 1칸에 0.5보다 빨리 바뀌지 않는다.
// - 이끼: 마을 나무(섬 바깥 풀밭 나무 포함) 둘레에 바래며 섞인다. 섬이 아닌 예전 경계(island: false)면 경계 원(숲 가장자리) 둘레에도 섞인다.
import { DEFAULT_VILLAGE_DATA, NON_DOOR_PLACE_IDS, villageSeedGrid, type VillageData } from "./village";
import { villageWork } from "./village-work";
import { villagePathIndex } from "./village-decor";
import { grassEdgeRadiusAt, islandGrassDistance } from "./village-island";

export interface VillageGroundPlaceMap {
  /** 지도가 덮는 땅(마을 칸 좌표). 풀밭 판 전체(마을 밖 둘레 포함)를 덮는다. */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** 픽셀 수. */
  width: number;
  height: number;
  /** RGBA 8비트(R = 맨땅 몫, G = 이끼 몫, B = 0, A = 255). 픽셀 (i, j)는 (j × width + i) × 4. */
  data: Uint8Array;
}

/**
 * 지도가 덮는 땅: 섬이면 걷기 격자(해안선 가장 먼 곳까지 덮는 섬 땅 원판을 감싼다) 둘레로 ISLAND_MARGIN칸, 예전 경계면 시드 마을 칸 둘레로 MARGIN칸.
 * 그 밖(지도 가장자리 너머)은 가장자리 픽셀(맨땅·이끼 없음)을 늘여 쓴다.
 */
const MARGIN = 28;
const ISLAND_MARGIN = 2;
/** 한 칸에 픽셀 몇 개. */
const PIXELS_PER_CELL = 2;
/** 맨땅 몫: 길 경계에서의 몫과 1칸에 줄어드는 양(길 안쪽으로는 늘어 1까지), 문 앞 둘레 반지름(칸)과 1칸에 줄어드는 양. */
const BARE_AT_PATH_EDGE = 0.6;
const BARE_SLOPE = 0.5;
const BARE_DOOR_RADIUS = 2.4;
/** 이끼: 나무 가운데에서 바래는 거리, 경계 원(숲 가장자리)에서 바래는 거리(칸). */
const MOSS_TREE_RADIUS = 2.2;
const MOSS_TREE_FADE = 2;
const MOSS_EDGE_RADIUS = 3;
const MOSS_EDGE_FADE = 2;
/** 강·연못 둑: 물가에서 맨땅(젖은 흙)이 바래는 폭과 그 밖 이끼 띠 폭(칸). */
const BANK_BARE = 1.6;
const BANK_MOSS = 1.5;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

const cache = new WeakMap<VillageData, ReturnType<typeof villageWork<VillageGroundPlaceMap>>>();

export function villageGroundMapWork(data: VillageData) {
  let work = cache.get(data);
  if (!work) {
    work = villageWork(() => build(data));
    cache.set(data, work);
  }
  return work;
}

/** 외부에서 고칠 수 있는 픽셀 배열은 복사해서 준다. */
export function villageGroundPlaceMap(data = DEFAULT_VILLAGE_DATA): VillageGroundPlaceMap {
  const map = villageGroundMapWork(data).finish();
  return { ...map, data: new Uint8Array(map.data) };
}

/** 시드 섬 풀밭 판(풀밭 가장자리 + 2.2칸)을 덮는 정수 칸 상자(각도마다 풀밭 가장자리를 재서 감싼다). */
function grassGrid(village: VillageData) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < 1440; i += 1) {
    const a = (i / 1440) * Math.PI * 2;
    const r = grassEdgeRadiusAt(a, village.shape) + 3;
    const x = village.shape.x + Math.cos(a) * r;
    const z = village.shape.z + Math.sin(a) * r;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  const originX = Math.floor(minX);
  const originZ = Math.floor(minZ);
  return { originX, originZ, width: Math.ceil(maxX) - originX, depth: Math.ceil(maxZ) - originZ };
}

function* build(village: VillageData): Generator<void, VillageGroundPlaceMap> {
  // 섬: 걷기 격자(섬 땅 원판, 경계 원 가운데에서 해안선 가장 먼 곳 약 66칸까지) 둘레로 조금 더. 마을 1.5배 확장 뒤에도 넓이만큼만 픽셀을 쓴다
  // 시드 섬(둥근 사각형·반도·부두)은 풀밭 판이 덮는 곳(풀밭 가장자리 + 조금)만 덮는다(부두·모래사장 위는 풀밭 판이 없다)
  const grid = village.island ? (village.terrain ? grassGrid(village) : village.size) : villageSeedGrid(village.layout);
  const margin = village.island ? ISLAND_MARGIN : MARGIN;
  const x0 = grid.originX - margin;
  const z0 = grid.originZ - margin;
  const x1 = grid.originX + grid.width + margin;
  const z1 = grid.originZ + grid.depth + margin;
  const width = (x1 - x0) * PIXELS_PER_CELL;
  const height = (z1 - z0) * PIXELS_PER_CELL;
  const data = new Uint8Array(width * height * 4);
  const paths = villagePathIndex(village);
  // 이끼를 두를 나무 자리(x, z 차례)를 칸 묶음(칸마다 MOSS_TREE_RADIUS 안에 닿을 수 있는 그루)에 넣어 둔다.
  // 픽셀마다 모든 그루를 보면 마을 1.5배 확장(나무 약 100그루)에서 느려, 그 픽셀 칸의 묶음만 본다(가장 짙은 이끼를 고르므로 결과는 같다)
  const treeList = [...village.layout.trees.map(([x, z]) => [x, z] as const), ...village.grove.map((t) => [t.x, t.z] as const)];
  const cols = x1 - x0;
  const treeCells: number[][] = Array.from({ length: cols * (z1 - z0) }, () => []);
  for (const [tx, tz] of treeList) {
    for (let c = Math.max(x0, Math.floor(tx - MOSS_TREE_RADIUS)); c <= Math.min(x1 - 1, Math.floor(tx + MOSS_TREE_RADIUS)); c += 1) {
      for (let r = Math.max(z0, Math.floor(tz - MOSS_TREE_RADIUS)); r <= Math.min(z1 - 1, Math.floor(tz + MOSS_TREE_RADIUS)); r += 1) treeCells[(r - z0) * cols + (c - x0)].push(tx, tz);
    }
  }
  // 건물 문 앞만 맨땅이 된다(올리버 집 앞 우체통·시청 건의 게시판·이웃 집 앞 표지판 장소는 땅 무늬를 바꾸지 않는다)
  const terrain = village.terrain;
  // 시드 섬: 풀밭 판이 덮는 칸(풀밭 가장자리에서 바깥으로 3칸 안)만 칠한다
  const grassTiles = terrain ? new Uint8Array(cols * (z1 - z0)) : null;
  if (grassTiles) {
    for (let r = z0; r < z1; r += 1) {
      for (let c = x0; c < x1; c += 1) if (islandGrassDistance(c + 0.5, r + 0.5, village.shape) > -3.5) grassTiles[(r - z0) * cols + (c - x0)] = 1;
    }
  }
  // 물가 둑을 칠할 칸: 칸 가운데가 물가에서 둑 폭 + 1칸 안인 칸만 픽셀마다 물 깊이를 잰다
  const bankTiles = new Uint8Array(cols * (z1 - z0));
  if (terrain) {
    for (let r = z0; r < z1; r += 1) {
      for (let c = x0; c < x1; c += 1) {
        const k = (r - z0) * cols + (c - x0);
        // 둑은 풀밭 위만 칠한다(하구의 모래사장 쪽은 모래 판이 덮는다)
        if (grassTiles?.[k] && islandGrassDistance(c + 0.5, r + 0.5, village.shape) > 0.5 && terrain.waterDepth(c + 0.5, r + 0.5) > -BANK_BARE - BANK_MOSS - 1) bankTiles[k] = 1;
      }
    }
  }
  const doors = Object.values(village.places).filter((p) => !NON_DOOR_PLACE_IDS.includes(p.id)).map((p) => p.faceTo);
  for (let j = 0; j < height; j += 1) {
    if (j > 0 && j % 2 === 0) yield;
    const z = z0 + (j + 0.5) / PIXELS_PER_CELL;
    for (let i = 0; i < width; i += 1) {
      const x = x0 + (i + 0.5) / PIXELS_PER_CELL;
      // 시드 섬: 풀밭 판 밖(모래사장·바다) 칸은 칠하지 않는다(맨땅·이끼 없음)
      if (grassTiles && !grassTiles[(Math.floor(z) - z0) * cols + (Math.floor(x) - x0)]) {
        data[(j * width + i) * 4 + 3] = 255;
        continue;
      }
      // 맨땅: 길 경계까지의 부호 있는 거리(길 안은 음수)로 정한다. 경계에서 BARE_AT_PATH_EDGE, 밖으로 멀어질수록 바래고 안으로는 1까지 는다. 문 앞 둘레도 더한다
      const inPath = paths.inside(x, z);
      const edgeDist = paths.distance(x, z);
      const signed = inPath ? -edgeDist : edgeDist;
      let bare = Number.isFinite(signed) ? clamp01(BARE_AT_PATH_EDGE - signed * BARE_SLOPE) : inPath ? 1 : 0;
      for (const d of doors) bare = Math.max(bare, clamp01((BARE_DOOR_RADIUS - Math.hypot(x - d.x, z - d.z)) * BARE_SLOPE));
      // 이끼: 마을 나무 둘레와 마을 경계 원(숲 가장자리) 둘레
      let moss = 0;
      const trees = treeCells[(Math.floor(z) - z0) * cols + (Math.floor(x) - x0)];
      for (let t = 0; t < trees.length; t += 2) {
        const tx = trees[t];
        const tz = trees[t + 1];
        if (Math.abs(tx - x) > MOSS_TREE_RADIUS || Math.abs(tz - z) > MOSS_TREE_RADIUS) continue;
        moss = Math.max(moss, clamp01((MOSS_TREE_RADIUS - Math.hypot(x - tx, z - tz)) / MOSS_TREE_FADE));
      }
      // 섬에는 숲 가장자리가 없다(경계 원 둘레 이끼 띠가 풀밭 가운데 고리로 보이지 않게)
      if (!village.island) {
        const edge = Math.abs(village.layout.boundary.radius - Math.hypot(x - village.layout.boundary.x, z - village.layout.boundary.z));
        moss = Math.max(moss, clamp01((MOSS_EDGE_RADIUS - edge) / MOSS_EDGE_FADE));
      }
      // 강·연못 둑: 물가 1.6칸 안은 젖은 흙(맨땅), 그 밖 1.5칸은 이끼 낀 풀(시드 지형만)
      if (terrain && bankTiles[(Math.floor(z) - z0) * cols + (Math.floor(x) - x0)]) {
        const wet = terrain.waterDepth(x, z);
        if (wet > -BANK_BARE - BANK_MOSS) {
          bare = Math.max(bare, clamp01((wet + BANK_BARE) / BANK_BARE) * 0.85);
          moss = Math.max(moss, clamp01((wet + BANK_BARE + BANK_MOSS) / BANK_MOSS) * 0.7);
        }
      }
      // 두 몫의 합이 1을 넘지 않게 이끼를 줄인다(맨땅이 먼저)
      moss = Math.min(moss, 1 - bare);
      const k = (j * width + i) * 4;
      data[k] = Math.round(bare * 255);
      data[k + 1] = Math.round(moss * 255);
      data[k + 2] = 0;
      data[k + 3] = 255;
    }
  }
  return { x0, z0, x1, z1, width, height, data };
}
