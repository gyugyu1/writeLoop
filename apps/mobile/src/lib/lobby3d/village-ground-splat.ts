// 마을 풀밭 바탕에 섞을 맨땅·이끼 자리 지도. 셰이더가 이 지도(R = 맨땅 몫, G = 이끼 몫)와 잡음 그림으로 무늬 다섯(짧은 풀·무성한 풀·클로버·이끼·맨땅)을 섞는다.
// 3D 그리기와 떨어져 있어 테스트에서 바로 부를 수 있다. 좌표는 마을 칸 단위(x 왼쪽→오른쪽, z 뒤→앞). 늘 같은 결과다.
// - 맨땅: 둥근 길 경계 둘레(밖으로 약 1.2칸)와 건물 문 앞(약 2.4칸 안)에 바래며 섞인다(많이 다니는 곳). 경계가 딱 끊기지 않게 1칸에 0.5보다 빨리 바뀌지 않는다.
// - 이끼: 마을 나무(섬 바깥 풀밭 나무 포함) 둘레에 바래며 섞인다. 섬이 아닌 예전 경계(island: false)면 경계 원(숲 가장자리) 둘레에도 섞인다.
import { DEFAULT_VILLAGE_DATA, type VillageData } from "./village";
import { villageWork } from "./village-work";
import { villagePathIndex } from "./village-decor";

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

/** 풀밭 판이 덮는 땅(lobby3d-village의 섬 땅: 해안선 너머까지)보다 조금 넓게. 그 밖(지도 가장자리 너머)은 가장자리 픽셀(맨땅·이끼 없음)을 늘여 쓴다. */
const MARGIN = 28;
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

function* build(village: VillageData): Generator<void, VillageGroundPlaceMap> {
  const x0 = -MARGIN;
  const z0 = -MARGIN;
  // 배치 파일 칸(70×60) 둘레로 MARGIN칸: 섬 땅 원판(경계 원 가운데에서 해안선 가장 먼 곳 약 49칸)과 걷기 격자를 모두 덮는다
  const x1 = village.layout.width + MARGIN;
  const z1 = village.layout.depth + MARGIN;
  const width = (x1 - x0) * PIXELS_PER_CELL;
  const height = (z1 - z0) * PIXELS_PER_CELL;
  const data = new Uint8Array(width * height * 4);
  const paths = villagePathIndex(village);
  // 이끼를 두를 나무 자리(x, z 차례). 픽셀마다 모든 그루를 보므로 숫자 배열로 둔다
  const trees = Float64Array.from([...village.layout.trees.flatMap(([x, z]) => [x, z]), ...village.grove.flatMap((t) => [t.x, t.z])]);
  // 건물 문 앞만 맨땅이 된다(올리버 집 앞 우체통 장소는 땅 무늬를 바꾸지 않는다)
  const doors = Object.values(village.places).filter((p) => p.id !== "oliverMailbox").map((p) => p.faceTo);
  for (let j = 0; j < height; j += 1) {
    if (j > 0 && j % 2 === 0) yield;
    const z = z0 + (j + 0.5) / PIXELS_PER_CELL;
    for (let i = 0; i < width; i += 1) {
      const x = x0 + (i + 0.5) / PIXELS_PER_CELL;
      // 맨땅: 길 경계까지의 부호 있는 거리(길 안은 음수)로 정한다. 경계에서 BARE_AT_PATH_EDGE, 밖으로 멀어질수록 바래고 안으로는 1까지 는다. 문 앞 둘레도 더한다
      const inPath = paths.inside(x, z);
      const edgeDist = paths.distance(x, z);
      const signed = inPath ? -edgeDist : edgeDist;
      let bare = Number.isFinite(signed) ? clamp01(BARE_AT_PATH_EDGE - signed * BARE_SLOPE) : inPath ? 1 : 0;
      for (const d of doors) bare = Math.max(bare, clamp01((BARE_DOOR_RADIUS - Math.hypot(x - d.x, z - d.z)) * BARE_SLOPE));
      // 이끼: 마을 나무 둘레와 마을 경계 원(숲 가장자리) 둘레
      let moss = 0;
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
