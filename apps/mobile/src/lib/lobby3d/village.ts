import type { NeighborHouseArea } from "./neighbor-house";
import LAYOUT from "./village-layout.json";
import { LEGACY_ISLAND_SHAPE, ISLAND_SEA_OUTER, ISLAND_SEA_VIEW, insideIslandWalk, islandGroveTrees, islandShoreBox, islandWalkGrid, islandWalkSpanX, type IslandGroveTree, type IslandShape } from "./village-island";
import { islandTerrain, terrainBlocksTile, type IslandTerrain, type IslandTerrainSpec } from "./village-terrain";
import { bridgeWalkable } from "./village-bridge";
import type { PlacedOutdoorProp } from "./outdoor-prop-catalog";
import { placeVillageEnrichment, villageEnrichmentIndex, type VillageEnrichment, type VillagePropSpot } from "./village-enrichment";
import { foliageTravel, placeFoliage } from "./village-foliage";
import { inlandRockPlacements, rockFootprintHit, rockReach, type RockPlacement } from "./village-rocks";

// 바깥 마을의 데이터: 크기, 걸어갈 수 없는 칸, 장소(건물 문 앞), 라룹이가 나타나는 자리, 라룹이를 가리는 건물.
// 배치는 village-layout.json 하나에서 읽는다(마을 모델을 만드는 scripts/lobby3d/build-village.py도 같은 파일을 읽는다).
// 좌표는 방과 같은 칸 단위(x 왼쪽→오른쪽, z 뒤→앞, 앞이 카메라 쪽). 3D 그리기와 떨어져 있어 테스트에서 바로 부를 수 있다.
// 마을은 섬이다(village-island): 시드 마을은 배치 파일의 경계 원 안에 있고, 그 밖으로 풀밭·모래사장이 해안선까지 이어진다.
// 2026-12-06 동물의 숲식 시드 지형(village-terrain): 배치의 terrain(섬 윤곽·강·연못·다리·부두·바위)이 있으면 그 섬이다. 강·연못 물과 바위는 걷지 못하고, 다리·부두 위는 걷는다.
// 걸을 수 있는 바닥(size)은 해안선 안쪽을 덮어 음수 좌표에서 시작한다(originX·originZ). 시드 마을 생성기는 예전 경계(island: false)로 계산한다.
// 마을 가운데에는 늘 같은 자리의 중앙 광장(plaza: 돌 포장)과, 그 바로 북쪽(-z)에서 광장(+z)을 보는 마을 시청(townHall)이 있다.
// 시청은 시드와 관계없는 랜드마크라 배치 파일의 buildings(시드가 옮기는 7채)와 따로 두고, 마을 데이터(buildings·places)에서는 건물 하나로 함께 다룬다.

/** 시드가 자리를 정하는 건물 11채(브루노의 인테리어 공방 interiorShop, 2026-12-06). */
export type VillageLotId = "home" | "furnitureShop" | "clothingShop" | "hairSalon" | "makeupShop" | NeighborHouseArea | "interiorShop";

/** 마을 건물: 7채와 마을 시청. */
export type VillageBuildingId = VillageLotId | "townHall";

/** 이웃 집 앞 나무 표지판 장소(이웃 집 다섯 채마다 하나). */
export type NeighborSignId = `${NeighborHouseArea}Sign`;

/** 마을의 장소: 건물 문 앞(시청은 현관 계단 앞)과, 올리버 집 앞 우체통(오늘의 엽서), 시청 오른쪽 현관의 건의 게시판, 이웃 집 앞 표지판. */
export type VillagePlaceId = VillageBuildingId | "oliverMailbox" | "suggestionBoard" | NeighborSignId;

/** 올리버 집 우체통 자리: 올리버 집 문 가운데에서 오른쪽(+x)으로 이만큼(칸) 떨어진 집 앞. */
export const OLIVER_MAILBOX_OFFSET = 2;

/** 이웃 집 다섯 채(배치 차례). 집 앞에 표지판이 선다. */
export const NEIGHBOR_HOUSE_IDS: readonly NeighborHouseArea[] = ["oliverHouse", "hazelHouse", "miloHouse", "lunaHouse", "kyleHouse"];
/** 이웃 집 앞 표지판 장소(이웃 집 차례). */
export const NEIGHBOR_SIGN_IDS: readonly NeighborSignId[] = NEIGHBOR_HOUSE_IDS.map((h) => `${h}Sign` as NeighborSignId);

/** 건물 문이 아닌 장소(문 앞 맨땅·시드 마을 길 확인에서 뺀다): 올리버 우체통, 시청 건의 게시판, 이웃 집 앞 표지판. */
export const NON_DOOR_PLACE_IDS: readonly VillagePlaceId[] = ["oliverMailbox", "suggestionBoard", ...NEIGHBOR_SIGN_IDS];

/** 이웃 집 앞 표지판 장소인지. */
export function isNeighborSignId(id: unknown): id is NeighborSignId {
  return typeof id === "string" && (NEIGHBOR_SIGN_IDS as readonly string[]).includes(id);
}

/** 표지판이 선 이웃 집. */
export function neighborSignHouse(id: NeighborSignId): NeighborHouseArea {
  return id.slice(0, -"Sign".length) as NeighborHouseArea;
}

/**
 * 이웃 집 앞 표지판 자리(동물의 숲처럼 집 앞에 꽂힌 나무 표지판, 2026-12-06). 배치 파일·시드 마을 생성기의 데이터는 바꾸지 않고
 * 집의 땅(rect)과 문(door)에서 계산한다(올리버 우체통과 같은 방식). 앞면(z1)에서 forward만큼 앞, 문 가운데에서 가로 sides 차례로
 * (왼쪽 먼저: 올리버 집은 오른쪽에 우체통이 있다) 길·문 앞·우체통·나무·바위·가로등·벤치·다른 건물과 겹치지 않는 첫 자리에 선다.
 * 집 앞면을 따라 흙길이 지나가 앞자리가 모두 막히면 집 앞 모서리 바깥(옆, corner) 자리를 왼쪽·오른쪽 차례로, 그것도 막히면 길 건너 앞자리를 본다.
 * 플레이어는 표지판 앞 standOff칸에 서서 표지판을 본다. 표지판 기둥은 그 칸(1칸 격자)을 막는다(마을 충돌은 칸 단위다).
 */
export const NEIGHBOR_SIGN = {
  forward: 0.65,
  sides: [-1.85, 1.85, -2.45, 2.45, -1.6, 1.6] as const,
  /** 집 앞 모서리 바깥 자리: 땅 가로 끝에서 바깥으로 out, 앞면(z1)에서 안쪽(-z)으로 back. */
  corner: { out: 0.7, back: 0.5 },
  /** 앞면·양옆을 흙길(2칸 폭)이 감싸면 길 건너 앞자리(앞면에서 farForward 앞, 문 옆 farSides)에 선다. */
  farForward: 2.65,
  farSides: [-1.85, 1.85, -2.45, 2.45] as const,
  standOff: 0.85,
  /** 이름표(누르기 자리를 셈하는 점) 높이(칸). 표지판 꼭대기쯤. */
  labelY: 1.35,
  /** 길·문 앞 두 칸·다른 건물에서 띄울 거리(칸). */
  pathClear: 0.45,
  lotClear: 0.6,
  /** 나무 줄기·바위·가로등·우체통에서 띄울 거리(칸). */
  treeClear: 1.4,
  rockClear: 1.6,
  lanternClear: 1.0,
  mailboxClear: 1.2,
  /** 앞자리가 자기 집 땅 가로 끝에서 바깥으로 나가도 되는 거리(칸). 집 앞 모서리 안쪽에 둔다. */
  lotOverhang: 0.4
} as const;

export interface NeighborSignSpot {
  id: NeighborSignId;
  house: NeighborHouseArea;
  /** 표지판 기둥 자리(땅). 정면은 +z(카메라 쪽)를 본다. */
  x: number;
  z: number;
}

const PLAYER_BODY_RADIUS = 0.32;

/** 플레이어가 (x, z)에 설 수 있는지(막힌 칸 기준, 몸 둘레까지. 길 찾기의 isFree와 같은 네 점). */
function standable(blocked: (tile: string) => boolean, x: number, z: number): boolean {
  const at = (px: number, pz: number) => !blocked(key(Math.floor(px), Math.floor(pz)));
  return at(x - PLAYER_BODY_RADIUS, z) && at(x + PLAYER_BODY_RADIUS, z) && at(x, z - PLAYER_BODY_RADIUS) && at(x, z + 0.15);
}

/** 표지판 후보 자리가 마을 물건과 겹치지 않는지(배치 데이터만 본다). */
function signClear(layout: VillageLayout, house: LayoutBuilding, x: number, z: number): boolean {
  const s = NEIGHBOR_SIGN;
  for (const b of [...layout.buildings, layout.townHall]) {
    if (rectGap(b.rect, x, z) < (b.id === house.id ? 0.3 : s.lotClear)) return false;
    // 문 앞 두 칸(드나드는 자리)
    if (rectGap([b.door - 1, b.rect[3], b.door + 1, b.rect[3] + 2], x, z) < s.pathClear) return false;
  }
  if (insidePlaza(layout, x, z, s.lotClear)) return false;
  if (layout.paths.some((r) => rectGap(r, x, z) < s.pathClear)) return false;
  if (layout.trees.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < s.treeClear)) return false;
  if (layout.rocks.some(([rx, rz]) => Math.hypot(rx - x, rz - z) < s.rockClear)) return false;
  if (layout.lanterns.some(([lx, lz]) => Math.hypot(lx - x, lz - z) < s.lanternClear)) return false;
  if (layout.benches.some((b) => rectGap([b.x - BENCH_LENGTH / 2, b.z - BENCH_LENGTH / 2, b.x + BENCH_LENGTH / 2, b.z + BENCH_LENGTH / 2], x, z) < s.pathClear)) return false;
  if (Math.hypot(layout.fountain.x - x, layout.fountain.z - z) < layout.fountain.radius + s.lotClear) return false;
  const oliver = layout.buildings.find((b) => b.id === "oliverHouse");
  if (oliver && Math.hypot(oliver.door + OLIVER_MAILBOX_OFFSET - x, oliver.rect[3] - z) < s.mailboxClear) return false;
  return true;
}

/** 집 하나의 표지판 후보 자리(차례대로): 문 옆 앞자리들, 집 앞 모서리 바깥 왼쪽·오른쪽, 길 건너 앞자리들. */
export function neighborSignCandidates(house: Pick<LayoutBuilding, "rect" | "door">): FloorXZ[] {
  const s = NEIGHBOR_SIGN;
  const [x0, , x1, z1] = house.rect;
  const front = s.sides
    .map((dx) => ({ x: house.door + dx, z: z1 + s.forward }))
    .filter((p) => p.x >= x0 - s.lotOverhang && p.x <= x1 + s.lotOverhang);
  const far = s.farSides.map((dx) => ({ x: house.door + dx, z: z1 + s.farForward }));
  return [...front, { x: x0 - s.corner.out, z: z1 - s.corner.back }, { x: x1 + s.corner.out, z: z1 - s.corner.back }, ...far];
}

type FloorXZ = { x: number; z: number };

/**
 * 이웃 집 다섯 채의 표지판 자리. solid는 표지판을 넣기 전 마을의 막힌 칸이고, places는 그 마을 장소들(서는 자리를 막지 않는지 본다).
 * 겹치지 않는 후보가 하나도 없으면 첫 후보(문 옆 앞자리)에 세운다(늘 다섯 개라 장소 목록이 배치마다 같다).
 */
export function neighborSignSpots(layout: VillageLayout, solid: ReadonlySet<string>, places: readonly Pick<VillagePlace, "approach">[]): NeighborSignSpot[] {
  const taken = new Set<string>();
  const spots: NeighborSignSpot[] = [];
  for (const houseId of NEIGHBOR_HOUSE_IDS) {
    const house = layout.buildings.find((b) => b.id === houseId);
    if (!house) continue;
    const fits = ({ x, z }: FloorXZ) => {
      const tile = key(Math.floor(x), Math.floor(z));
      if (solid.has(tile) || taken.has(tile)) return false;
      if (!signClear(layout, house, x, z)) return false;
      // 표지판 앞 서는 자리에 설 수 있고, 표지판 칸이 다른 장소(문 앞·우체통·다른 표지판)의 서는 자리를 막지 않는다
      const blocked = (t: string) => t === tile || taken.has(t) || solid.has(t);
      if (!standable(blocked, x, z + NEIGHBOR_SIGN.standOff)) return false;
      return places.every((p) => p.approach.every((a) => standable(blocked, a.x, a.z))) &&
        spots.every((s) => standable(blocked, s.x, s.z + NEIGHBOR_SIGN.standOff));
    };
    const candidates = neighborSignCandidates(house);
    const at = candidates.find(fits) ?? candidates[0];
    taken.add(key(Math.floor(at.x), Math.floor(at.z)));
    spots.push({ id: `${houseId}Sign` as NeighborSignId, house: houseId as NeighborHouseArea, x: at.x, z: at.z });
  }
  return spots;
}

/**
 * 시청 모델(town-hall.glb, 원본 좌표 +Y 위·+Z 정면)의 잰 값(door-manifest.json): 바닥 둘레 가로 10.55, 정면 계단 끝 z 3.24,
 * 오른쪽 현관에 구워 넣은 목재 게시판 가운데 [3.79, 1.02, 2.19]. 앱은 벽 가로를 땅 가로에, 계단 끝을 땅 앞(z1)에 맞춰 놓는다(village-buildings).
 */
export const TOWN_HALL_MODEL_WIDTH = 10.55;
export const TOWN_HALL_MODEL_FRONT = 3.24;
export const SUGGESTION_BOARD_LOCAL: readonly [number, number, number] = [3.79, 1.02, 2.19];
/** 게시판 서는 자리: 시청 땅 앞(z1)에서 이만큼 앞(광장 쪽). 다른 건물 문 앞 자리(0.9)와 같다. */
const SUGGESTION_BOARD_STAND = 0.9;
/** 게시판 이름표(누르기 칸·말풍선 자리) 높이: 게시판 위에 떠 있는 표시 높이. */
export const SUGGESTION_BOARD_MARKER_Y = 2.35;

/** 시청 땅(rect)에 놓인 게시판 가운데의 세계 좌표(칸)와 시청 모델 배율. */
export function suggestionBoardSpot(hallRect: readonly [number, number, number, number]) {
  const [x0, , x1, z1] = hallRect;
  const k = (x1 - x0) / TOWN_HALL_MODEL_WIDTH;
  const [lx, ly, lz] = SUGGESTION_BOARD_LOCAL;
  return { x: (x0 + x1) / 2 + lx * k, y: ly * k, z: z1 - TOWN_HALL_MODEL_FRONT * k + lz * k, scale: k };
}

/** 마을 바닥은 수평이다. 흙길은 풀밭·계절 장식 위에 겹쳐 그린다. */
export const VILLAGE_GROUND_Y = -0.02;
export const VILLAGE_PATH_Y = 0.008;
/**
 * 마을 풀밭 판이 마을 칸(가로·깊이) 밖으로 더 뻗는 칸. 마을 카메라는 화면에 보이는 가장 먼 땅
 * (거의 평평한 둥근 지평선, 보는 점에서 65~120칸 앞)이 이 판 안에 있게 따라가므로 땅 끝이 보이지 않는다.
 */
export const VILLAGE_GROUND_MARGIN = 110;

export interface VillagePoint {
  x: number;
  z: number;
}

export interface VillageBuilding {
  baseY?: number;
  id: VillageBuildingId;
  label: string;
  /** 땅 [x0, z0, x1, z1] (x1·z1은 들지 않음). */
  rect: readonly [number, number, number, number];
  floors: number;
  /** 문 가운데 x. 문은 모두 앞(카메라 쪽, z1)을 본다. */
  doorX: number;
  /** 지붕 꼭대기까지의 높이(칸). 라룹이를 가리는지 볼 때 쓴다. */
  height: number;
}

/** Kenney 한 칸 = 3칸. 한 층 높이도 3칸이다. */
const STORY = 3;
/** 지붕 높이(칸). 박공 지붕 부품 높이(0.57~0.63)에 3을 곱한 값보다 조금 넉넉하다. */
const ROOF_HEIGHT = 2;

type Rect = readonly [number, number, number, number];
type Position = readonly [number, number];
export type VillageTreeSpecies = "A" | "Pine";
type LayoutBuilding = Omit<typeof LAYOUT.buildings[number], "rect" | "id"> & { id: VillageLotId; rect: Rect };
type LayoutTownHall = Omit<typeof LAYOUT.townHall, "rect" | "id"> & { id: "townHall"; rect: Rect };
export type VillageLayout = Omit<typeof LAYOUT, "buildings" | "townHall" | "plaza" | "trees" | "paths" | "treeKinds" | "lanterns" | "rocks" | "originX" | "originZ" | "terrain"> & {
  /** 동물의 숲식 시드 지형(섬 윤곽·강·연못·다리·부두·바위). 없으면 예전 둥근 섬(강 없음)이다. */
  terrain?: IslandTerrainSpec;
  /** 시드 마을 칸(예전 경계 격자)이 시작하는 칸. 시드 마을 칸은 originX~originX+width, originZ~originZ+depth다(없으면 0: 마을 1.5배 확장 전 배치). */
  originX?: number;
  originZ?: number;
  buildings: readonly LayoutBuilding[];
  townHall: LayoutTownHall;
  plaza: { rect: Rect; corner: number };
  trees: readonly Position[];
  treeKinds: readonly VillageTreeSpecies[];
  paths: readonly Rect[];
  lanterns: readonly Position[];
  rocks: readonly Position[];
};

export const DEFAULT_VILLAGE_LAYOUT = LAYOUT as unknown as VillageLayout;
const key = (c: number, r: number) => `${c},${r}`;

/** 원(가운데 cx·cz, 반지름 r)과 겹치는 칸들. */
function circleTiles(cx: number, cz: number, r: number): string[] {
  const out: string[] = [];
  for (let c = Math.floor(cx - r); c <= Math.floor(cx + r); c += 1) {
    for (let row = Math.floor(cz - r); row <= Math.floor(cz + r); row += 1) {
      // 칸 안에서 원 가운데에 가장 가까운 점이 원 안이면 겹친다
      const nx = Math.min(Math.max(cx, c), c + 1);
      const nz = Math.min(Math.max(cz, row), row + 1);
      if (Math.hypot(nx - cx, nz - cz) < r) out.push(key(c, row));
    }
  }
  return out;
}

/** 사각형(x0..x1, z0..z1, 끝 포함하지 않음)의 칸들. */
function rectTiles(x0: number, z0: number, x1: number, z1: number): string[] {
  const out: string[] = [];
  for (let c = Math.floor(x0); c < Math.ceil(x1); c += 1) for (let r = Math.floor(z0); r < Math.ceil(z1); r += 1) out.push(key(c, r));
  return out;
}

/** 물건 하나가 차지하는 칸(가운데 x·z, 가로·깊이 크기). */
function propTiles(x: number, z: number, w: number, d: number): string[] {
  return rectTiles(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
}

/** 벤치가 막는 넓이(칸): 길이(벤치가 길게 놓인 쪽)와 깊이. 마을 모델의 벤치(WriteLoop 벤치 원본 1.71 × 0.69를 1.3배)를 조금 넉넉히 덮는다. */
const BENCH_LENGTH = 2.3;
const BENCH_DEPTH = 0.9;

/**
 * 시드 마을 칸(예전 경계 격자): 배치 파일의 originX·originZ(없으면 0)에서 width × depth 칸. 시드 마을 생성기·꽃·풀 장식·땅 무늬 지도가 이 칸을 쓴다.
 * 마을 1.5배 확장(2026-12-05)으로 경계 원(반지름 45)이 음수 좌표까지 나가 시작 칸을 둔다(시청·광장 좌표는 그대로).
 */
export function villageSeedGrid(layout: Pick<VillageLayout, "originX" | "originZ" | "width" | "depth">) {
  return { originX: layout.originX ?? 0, originZ: layout.originZ ?? 0, width: layout.width, depth: layout.depth };
}

/** 칸 (c, r)이 예전 경계(시드 마을 칸 안에서 칸 가운데가 경계 원 밖)인지. 시드 마을 생성기와 꽃·풀 장식이 이 경계를 쓴다. */
export function isLegacyEdgeTile(layout: VillageLayout, c: number, r: number): boolean {
  const { x, z, radius } = layout.boundary;
  const { originX, originZ, width, depth } = villageSeedGrid(layout);
  return c >= originX && r >= originZ && c < originX + width && r < originZ + depth && Math.hypot(c + 0.5 - x, r + 0.5 - z) > radius;
}

/**
 * 섬 바깥 풀밭 나무를 심기 시작하는 반지름(칸). 시드 마을 경계(boundary.radius)보다 안쪽부터 심되 시드 마을과 겹치는 자리는 뺀다.
 * 마을 1.5배 확장(2026-12-05)으로 26에서 39로 넓혔다.
 */
export const GROVE_INNER_RADIUS = 58.5;
/** 바깥 풀밭 나무가 건물·광장에서, 길에서, 마을 안 나무에서 띄울 거리(칸). */
const GROVE_LOT_CLEAR = 2.2;
const GROVE_PATH_CLEAR = 1.9;
const GROVE_TREE_CLEAR = 3.4;
/** 바깥 풀밭 나무가 강·연못 물가에서 띄울 거리(칸). */
const GROVE_WATER_CLEAR = 2;

function rectGap([x0, z0, x1, z1]: Rect, x: number, z: number): number {
  return Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(z0 - z, z - z1, 0));
}

/** 바깥 풀밭 나무 자리 (x, z)가 시드 마을(건물·문 앞·길·광장·시청·마을 안 나무·바위)이나 지형(강·연못 물가, 다리·부두 둘레, 해안 바위)과 겹치는지. */
function groveBlocked(layout: VillageLayout, terrain: IslandTerrain | null, x: number, z: number): boolean {
  if (terrain) {
    if (terrain.waterDepth(x, z) > -GROVE_WATER_CLEAR || terrain.rockAt(x, z, GROVE_LOT_CLEAR)) return true;
    if (terrain.terraces?.reserved(x, z, GROVE_TREE_CLEAR)) return true;
    const near = (r: Rect) => rectGap(r, x, z) < GROVE_LOT_CLEAR + 1;
    if (terrain.spec.bridges.some((b) => near(b.rect)) || (terrain.spec.pier && near(terrain.spec.pier.rect))) return true;
  }
  for (const b of [...layout.buildings, layout.townHall]) {
    if (rectGap(b.rect, x, z) < GROVE_LOT_CLEAR) return true;
    // 문 앞 두 칸(드나드는 자리)
    if (rectGap([b.door - 1, b.rect[3], b.door + 1, b.rect[3] + 2], x, z) < GROVE_LOT_CLEAR) return true;
  }
  if (rectGap(layout.plaza.rect, x, z) < GROVE_LOT_CLEAR) return true;
  if (layout.paths.some((r) => rectGap(r, x, z) < GROVE_PATH_CLEAR)) return true;
  if (layout.trees.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < GROVE_TREE_CLEAR)) return true;
  return layout.rocks.some(([rx, rz]) => Math.hypot(rx - x, rz - z) < GROVE_LOT_CLEAR);
}

/**
 * 점 (x, z)이 중앙 광장 포장(배치 파일 plaza: 사각형 rect, 모서리 반지름 corner) 안인지. 발소리(돌 포장)와 광장 그리기가 같은 모양을 쓴다.
 * margin만큼 넓힌 광장으로 볼 수 있다(꽃·풀 장식이 광장 가장자리에서 띄울 때).
 */
export function insidePlaza(layout: Pick<VillageLayout, "plaza">, x: number, z: number, margin = 0): boolean {
  const [px0, pz0, px1, pz1] = layout.plaza.rect;
  const x0 = px0 - margin;
  const z0 = pz0 - margin;
  const x1 = px1 + margin;
  const z1 = pz1 + margin;
  if (x < x0 || x > x1 || z < z0 || z > z1) return false;
  const r = layout.plaza.corner + margin;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cz = Math.min(Math.max(z, z0 + r), z1 - r);
  return Math.hypot(x - cx, z - cz) <= r;
}

/** 섬 걷기 격자(부두가 바다로 나간 칸까지 덮는다). */
function walkGridOf(shape: IslandShape, terrain: IslandTerrain | null) {
  const grid = islandWalkGrid(shape);
  const pier = terrain?.spec.pier?.rect;
  if (!pier) return grid;
  const x0 = Math.min(grid.originX, Math.floor(pier[0]) - 1);
  const z0 = Math.min(grid.originZ, Math.floor(pier[1]) - 1);
  const x1 = Math.max(grid.originX + grid.width, Math.ceil(pier[2]) + 1);
  const z1 = Math.max(grid.originZ + grid.depth, Math.ceil(pier[3]) + 1);
  return { originX: x0, originZ: z0, width: x1 - x0, depth: z1 - z0 };
}

/** 지형 값이 같으면 같은 바다·물·바위 막힌 칸(섬 걷기 격자를 다 도는 계산이라 한 번만 한다). */
const terrainSolidCache = new WeakMap<object, Map<string, readonly string[]>>();
function islandSolidTiles(shape: IslandShape, terrain: IslandTerrain | null): readonly string[] {
  const owner: object = terrain?.spec ?? (shape.spec ?? LEGACY_SOLID_KEY);
  const centerKey = `${shape.x},${shape.z}`;
  let byCenter = terrainSolidCache.get(owner);
  const cached = byCenter?.get(centerKey);
  if (cached) return cached;
  const out: string[] = [];
  const grid = walkGridOf(shape, terrain);
  for (let c = grid.originX; c < grid.originX + grid.width; c += 1) {
    for (let r = grid.originZ; r < grid.originZ + grid.depth; r += 1) {
      if (terrain && (terrain.onPier(c + 0.5, r + 0.5) || terrain.bridgeAt(c + 0.5, r + 0.5))) continue;
      // 걸을 수 있는 끝(해안선 조금 안쪽) 밖의 칸(칸 가운데가 밖)은 바다라 걸을 수 없다
      if (!insideIslandWalk(c + 0.5, r + 0.5, shape) || (terrain && terrainBlocksTile(terrain, c, r))) out.push(key(c, r));
    }
  }
  if (!byCenter) terrainSolidCache.set(owner, (byCenter = new Map()));
  byCenter.set(centerKey, out);
  return out;
}
const LEGACY_SOLID_KEY = {};

function buildSolidTiles(layout: VillageLayout, island: boolean, grove: readonly IslandGroveTree[], shape: IslandShape, terrain: IslandTerrain | null): Set<string> {
  const solid = new Set<string>();
  const add = (tiles: readonly string[]) => tiles.forEach((t) => solid.add(t));
  if (island) {
    // 섬: 바다(걸을 수 있는 끝 밖)·강·연못 물·해안 바위 칸은 걸을 수 없다(다리·부두 판 위는 걷는다)
    add(islandSolidTiles(shape, terrain));
    for (const t of grove) add(propTiles(t.x, t.z, 0.8, 0.8));
  } else {
    // 예전 경계: 원 밖(칸 가운데가 원 밖인 칸)은 걸을 수 없다
    const seed = villageSeedGrid(layout);
    for (let c = seed.originX; c < seed.originX + seed.width; c += 1) {
      for (let r = seed.originZ; r < seed.originZ + seed.depth; r += 1) {
        if (isLegacyEdgeTile(layout, c, r)) add([key(c, r)]);
      }
    }
  }
  for (const b of layout.buildings) add(rectTiles(...b.rect));
  add(rectTiles(...layout.townHall.rect));
  add(circleTiles(layout.fountain.x, layout.fountain.z, layout.fountain.radius));
  for (const [x, z] of layout.lanterns) add(propTiles(x, z, 0.6, 0.6));
  // 벤치(WriteLoop 벤치 1.3배: 길이 약 2.3 × 깊이 약 0.9칸. rot 0이면 가로로 길고, ±90이면 세로로 길다)
  for (const b of layout.benches) add(Math.abs(b.rot) === 90 ? propTiles(b.x, b.z, BENCH_DEPTH, BENCH_LENGTH) : propTiles(b.x, b.z, BENCH_LENGTH, BENCH_DEPTH));
  for (const [x, z] of layout.trees) add(propTiles(x, z, 0.8, 0.8));
  for (const [x, z] of layout.rocks) add(propTiles(x, z, 1.8, 1.8));
  return solid;
}

export interface VillagePlace {
  id: VillagePlaceId;
  label: string;
  /** 바라볼 지점: 문 가운데. */
  faceTo: VillagePoint;
  /** 서는 자리: 문 바로 앞. */
  approach: VillagePoint[];
  /** 이름표 자리(문 위). */
  labelPoint: { x: number; y: number; z: number };
}

export interface VillageDataOptions {
  /** false면 예전 경계 원(숲 경계)으로 막힌 칸·바닥·끝 상자를 짓는다. 시드 마을 생성기가 결정론을 지키려고 쓴다. 기본은 섬. */
  island?: boolean;
  /** 내 집의 완공 단계(1~4, 인테리어 공방). 2~4면 증축한 집 모델의 문 자리로 집 문 앞 장소를 옮긴다. 기본 1. */
  homeLevel?: number;
  /** false면 바깥 풀밭 나무와 이웃 집 표지판을 두지 않는다(시드 마을 생성기가 길을 잇고 걸어갈 수 있는지 볼 때). 기본 true. */
  decorations?: boolean;
  /** false면 내륙 바위(연못 둘레·언덕 발치·언덕 위)를 두지 않는다(시드 마을 생성기가 결정론을 지키려고 쓴다). 기본 true(decorations일 때만). */
  inlandRocks?: boolean;
  /**
   * 플레이어가 놓은 야외 소품 층(앞으로 인벤토리 배치). 기본 배치(base)와 합쳐 그리기·걷기 막힘·발소리·밤 빛·이웃 좌석·슬롯에 똑같이 쓴다.
   * y를 비우면 땅 높이에 붙인다. 섬 지형이 있을 때만 놓인다. 기본은 빈 목록.
   */
  playerProps?: readonly PlacedOutdoorProp[];
}

/** 내륙 바위가 비우는 거리(칸): 장소 서는 자리·문, 다리·부두, 길. */
const INLAND_ROCK_PLACE_CLEAR = 3;
const INLAND_ROCK_BRIDGE_CLEAR = 3;
const INLAND_ROCK_PATH_CLEAR = 1.2;
/** 내륙 바위 발자국을 걷기 막힘 칸으로 넓히는 여유(칸): 칸 가운데가 발자국 + 이 값 안이면 막는다. */
const INLAND_ROCK_TILE_PAD = 0.2;

/** 바위가 막는 칸(칸 가운데가 발자국 안, 가운데 칸은 늘). */
function rockTiles(rock: RockPlacement): string[] {
  const out = new Set<string>([key(Math.floor(rock.x), Math.floor(rock.z))]);
  const reach = Math.ceil(rockReach(rock) + 1);
  for (let c = Math.floor(rock.x) - reach; c <= Math.floor(rock.x) + reach; c += 1) {
    for (let r = Math.floor(rock.z) - reach; r <= Math.floor(rock.z) + reach; r += 1) {
      if (rockFootprintHit(rock, c + 0.5, r + 0.5, INLAND_ROCK_TILE_PAD)) out.add(key(c, r));
    }
  }
  return [...out];
}

/**
 * 내륙 바위(마을 꾸밈, 섬 마을만): 막는 칸과 그 둘레 한 겹이 모두 비어 있고(걸을 수 있는 땅이 끊기지 않는다) 같은 높이(절벽·비탈에 걸치지 않는다)이며,
 * 길·장소·다리·부두에서 떨어진 자리만 쓴다. 고른 바위의 칸은 solid에 더한다.
 */
function placeInlandRocks(layout: VillageLayout, terrain: IslandTerrain, solid: Set<string>, places: readonly VillagePlace[], grid: { originX: number; originZ: number; width: number; depth: number }): RockPlacement[] {
  const spots = places.flatMap((p) => [p.faceTo, ...p.approach]);
  const nearRect = (r: readonly [number, number, number, number], x: number, z: number, gap: number) => rectGap(r, x, z) < gap;
  const free = (rock: RockPlacement) => {
    const reach = rockReach(rock);
    if (spots.some((p) => Math.hypot(p.x - rock.x, p.z - rock.z) < reach + INLAND_ROCK_PLACE_CLEAR)) return false;
    if (layout.paths.some((r) => nearRect(r, rock.x, rock.z, reach + INLAND_ROCK_PATH_CLEAR))) return false;
    if (terrain.spec.bridges.some((b) => nearRect(b.rect, rock.x, rock.z, reach + INLAND_ROCK_BRIDGE_CLEAR))) return false;
    if (terrain.spec.pier && nearRect(terrain.spec.pier.rect, rock.x, rock.z, reach + INLAND_ROCK_BRIDGE_CLEAR)) return false;
    if (terrain.rocks.some((o) => Math.hypot(o.x - rock.x, o.z - rock.z) < rockReach(o) + reach + 1)) return false;
    const tiles = new Set(rockTiles(rock));
    const ring = new Set<string>();
    for (const t of tiles) {
      const [c, r] = t.split(",").map(Number);
      for (let dc = -1; dc <= 1; dc += 1) for (let dr = -1; dr <= 1; dr += 1) ring.add(key(c + dc, r + dr));
    }
    for (const t of ring) {
      const [c, r] = t.split(",").map(Number);
      if (solid.has(t) || c < grid.originX || r < grid.originZ || c >= grid.originX + grid.width || r >= grid.originZ + grid.depth) return false;
      if (Math.abs(terrain.getTerrainHeight(c + 0.5, r + 0.5) - rock.y) > 1e-6) return false;
      if (terrain.terraces && !terrain.terraces.canTravel(c + 0.5, r + 0.5, rock.x, rock.z, 0)) return false;
    }
    return true;
  };
  const rocks = inlandRockPlacements(terrain, free);
  for (const rock of rocks) for (const t of rockTiles(rock)) solid.add(t);
  return rocks;
}

/**
 * 마을 모델에 구운 집(bld-home, Lv.1)의 땅 왼쪽 끝·뒤에서 그 집 외곽 가운데까지(칸). 증축한 집 모델(player-house-lv2~4.glb)은
 * 원점을 이 자리(구운 마을 좌표 35.501923, 9.894684 − 구울 때 땅 33, 7.8)에 놓는다(player-house-upgrades-3d notes.md).
 */
export const HOME_UPGRADE_ORIGIN = { x: 2.501923, z: 2.094684 } as const;
/** 증축한 집 모델의 문 가운데 x(모델 원점 기준, door-manifest.json doorCenterX). */
export const HOME_UPGRADE_DOOR_X: Readonly<Record<2 | 3 | 4, number>> = { 2: -0.86, 3: 0, 4: 0.1 };

/** 증축한 집 단계(2~4)인지. */
export function isUpgradedHomeLevel(level: number | undefined): level is 2 | 3 | 4 {
  return level === 2 || level === 3 || level === 4;
}

/** 그 단계 집의 문 가운데 x(땅에서). Lv.1은 배치의 문 자리 그대로다. */
export function homeDoorX(home: Pick<LayoutBuilding, "rect" | "door">, level: number | undefined): number {
  return isUpgradedHomeLevel(level) ? home.rect[0] + HOME_UPGRADE_ORIGIN.x + HOME_UPGRADE_DOOR_X[level] : home.door;
}

const flatGround = () => 0;
const previousShore = { ...LEGACY_ISLAND_SHAPE, ax: 64, az: 64, sand: 13 };

/** 플레이어 소품 층을 얹은 마을 데이터 → 그 아래 장면(플레이어 소품 없는 원본). 무거운 그리기(땅·나무·바위·기본 소품)는 장면을 기준으로 다시 짓지 않는다. */
const sceneOfDerived = new WeakMap<object, object>();
/** 장면마다 플레이어 소품 층을 얹을 때 쓰는 재료: 기본 배치 소품과 소품 밖 걷기 막힘(언덕·수풀). */
const sceneLayers = new WeakMap<object, { baseProps: readonly VillagePropSpot[]; checks: readonly TravelCheck[] }>();
type TravelCheck = (ax: number, az: number, bx: number, bz: number, radius: number) => boolean;
const allClear = (checks: readonly TravelCheck[]): TravelCheck | undefined =>
  checks.length > 1 ? (ax, az, bx, bz, radius) => checks.every((check) => check(ax, az, bx, bz, radius)) : checks[0];

export function buildVillageData(layout: VillageLayout, options: VillageDataOptions = {}) {
  const scene = buildVillageScene(layout, options);
  return options.playerProps?.length ? withVillagePlayerProps(scene, options.playerProps) : scene;
}

/** 플레이어 소품 층이 없는 원본 장면(같은 장면이면 같은 객체라 무거운 그리기 memo의 키로 쓴다). */
export function villageSceneOf(data: VillageData): VillageData {
  return (sceneOfDerived.get(data) as VillageData | undefined) ?? data;
}

/**
 * 장면(또는 이미 얹은 데이터)에 플레이어가 놓은 소품 층을 새로 얹는다: 기본 배치와 합친 색인(걷기 막힘·발소리·밤 빛·이웃 좌석·슬롯)과
 * 걷기 막힘(size.canTravel)만 바꾼 얕은 사본이다. 빈 목록이면 장면 그대로. 섬 지형이 없으면 놓지 않는다.
 */
export function withVillagePlayerProps(data: VillageData, playerProps: readonly PlacedOutdoorProp[]): VillageData {
  const scene = villageSceneOf(data);
  const layers = sceneLayers.get(scene);
  const terrain = scene.terrain;
  if (!playerProps.length || !layers || !terrain || !scene.island) return scene;
  const placed: VillagePropSpot[] = playerProps.map((p, i) => ({
    part: p.part, x: p.x, y: p.y ?? terrain.getTerrainHeight(p.x, p.z), z: p.z, rotationY: p.rotationY,
    group: p.group ?? `player:${p.id ?? i}`, source: p.source, ...(p.id ? { id: p.id } : {})
  }));
  const enrichment = villageEnrichmentIndex([...layers.baseProps, ...placed]);
  const derived: VillageData = { ...scene, enrichment, size: { ...scene.size, canTravel: allClear([...layers.checks, enrichment.canTravel]) } };
  sceneOfDerived.set(derived, scene);
  return derived;
}

function buildVillageScene(
  layout: VillageLayout,
  { island = true, homeLevel = 1, decorations = true, inlandRocks = true }: VillageDataOptions = {}
) {
  const terrain = island && layout.terrain ? islandTerrain(layout.terrain, layout.boundary) : null;
  const getTerrainHeight = terrain?.getTerrainHeight ?? flatGround;
  const buildings: readonly VillageBuilding[] = [...layout.buildings, layout.townHall].map((b) => {
    const doorX = b.id === "home" ? homeDoorX(b as LayoutBuilding, homeLevel) : b.door;
    return {
      id: b.id, label: b.label, rect: b.rect, floors: b.floors, doorX,
      baseY: terrain?.terraces?.lotHeight(b.rect, doorX) ?? 0,
      height: b.floors * STORY + ROOF_HEIGHT
    };
  });
  const places = Object.fromEntries(
    buildings.map((b) => {
      const front = b.rect[3];
      return [
        b.id,
        {
          id: b.id,
          label: b.label,
          faceTo: { x: b.doorX, z: front },
          approach: [{ x: b.doorX, z: front + 0.9 }],
          labelPoint: { x: b.doorX, y: (b.baseY ?? 0) + STORY * 0.92, z: front + 0.2 }
        }
      ];
    })
  ) as Record<VillageBuildingId, VillagePlace> & Partial<Record<"oliverMailbox" | "suggestionBoard" | NeighborSignId, VillagePlace>>;
  // 올리버 집 앞 우체통: 건물 문 앞 장소와 같은 모양(문 앞 0.9칸에 서서 집 쪽을 본다)이고 이름표는 우체통 높이에 둔다
  const oliver = buildings.find((b) => b.id === "oliverHouse");
  if (oliver) {
    const x = oliver.doorX + OLIVER_MAILBOX_OFFSET;
    const front = oliver.rect[3];
    places.oliverMailbox = {
      id: "oliverMailbox",
      label: "우체통",
      faceTo: { x, z: front },
      approach: [{ x, z: front + 0.9 }],
      labelPoint: { x, y: (oliver.baseY ?? 0) + STORY * 0.55, z: front + 0.2 }
    };
  }
  // 시청 오른쪽 현관의 건의 게시판: 게시판 정면 앞 광장(시청 땅 앞 0.9칸)에 서서 게시판을 본다. 이름표는 게시판 위에 떠 있는 표시 자리다
  const hall = buildings.find((b) => b.id === "townHall");
  if (hall) {
    const board = suggestionBoardSpot(hall.rect);
    places.suggestionBoard = {
      id: "suggestionBoard",
      label: "건의 게시판",
      faceTo: { x: board.x, z: board.z },
      approach: [{ x: board.x, z: hall.rect[3] + SUGGESTION_BOARD_STAND }],
      labelPoint: { x: board.x, y: (hall.baseY ?? 0) + SUGGESTION_BOARD_MARKER_Y * board.scale, z: board.z + 0.2 }
    };
  }
  const { x, z, radius } = layout.boundary;
  // 섬 모양(시드 지형이 있으면 둥근 사각형·반도·만·하구, 없으면 예전 둥근 섬)과 지형(강·연못·다리·부두·바위)
  const shape: IslandShape = { x, z, spec: island ? layout.terrain?.shape ?? (radius <= 45 ? previousShore : null) : null };
  // 섬 바깥 풀밭의 나무: 늘 같은 순서로 고르되, 시드 마을(건물·문 앞·길·광장·마을 안 나무)·물가·다리·부두·바위와 겹치는 자리는 건너뛴다
  const grove = island && decorations ? islandGroveTrees(shape, radius <= 45 ? 39 : GROVE_INNER_RADIUS, (gx, gz) => groveBlocked(layout, terrain, gx, gz)) : [];
  // 카메라 끝 상자: 섬이면 앞뒤는 해안선 상자 + 바다 몇 칸, 옆은 걸을 수 있는 가장 바깥 칸 + 1칸(ISLAND_SEA_VIEW). 예전 경계는 원을 감싸는 상자다.
  // 부두는 바다로 나가므로 부두 끝까지 덮는다
  const pier = terrain?.spec.pier?.rect;
  const shoreBox = island ? { ...islandShoreBox(shape), ...islandWalkSpanX(shape) } : { minX: x - radius, maxX: x + radius, minZ: z - radius, maxZ: z + radius };
  const shore = pier
    ? { minX: Math.min(shoreBox.minX, pier[0]), maxX: Math.max(shoreBox.maxX, pier[2]), minZ: Math.min(shoreBox.minZ, pier[1]), maxZ: Math.max(shoreBox.maxZ, pier[3]) }
    : shoreBox;
  const sea = island ? ISLAND_SEA_VIEW : { x: 0, z: 0 };
  const grid = island ? walkGridOf(shape, terrain) : villageSeedGrid(layout);
  const solidTiles = buildSolidTiles(layout, island, grove, shape, terrain);
  // 이웃 집 앞 표지판(섬 마을만): 시드 마을 생성기(island: false)는 표지판 없이 계산해 같은 시드면 예전과 같은 마을이다.
  // 표지판 앞에 서서 표지판을 보고, 기둥 칸은 막는다(문 앞·우체통 서는 자리는 막지 않는 자리를 고른다)
  const signs = island && decorations ? neighborSignSpots(layout, solidTiles, Object.values(places).filter((p): p is VillagePlace => Boolean(p))) : [];
  for (const sign of signs) {
    solidTiles.add(key(Math.floor(sign.x), Math.floor(sign.z)));
    places[sign.id] = {
      id: sign.id,
      label: "표지판",
      faceTo: { x: sign.x, z: sign.z },
      approach: [{ x: sign.x, z: sign.z + NEIGHBOR_SIGN.standOff }],
      labelPoint: { x: sign.x, y: getTerrainHeight(sign.x, sign.z) + NEIGHBOR_SIGN.labelY, z: sign.z }
    };
  }
  // 바위(키트 5종): 시드 지형 바위(걷기 막힘은 지형이 이미 넣었다)와 내륙 바위(연못 둘레·언덕 발치·언덕 위, 막힘 칸을 더한다)
  const inland = island && decorations && inlandRocks && terrain
    ? placeInlandRocks(layout, terrain, solidTiles, Object.values(places).filter((p): p is VillagePlace => Boolean(p)), grid)
    : [];
  const rocks: readonly RockPlacement[] = terrain ? [...terrain.rocks, ...inland] : [];
  const foliage = decorations && terrain ? placeFoliage(layout, terrain, rocks, Object.values(places), solidTiles) : [];
  const bushesClear = foliage.length ? foliageTravel(foliage) : undefined;
  const hillsClear = terrain?.terraces?.canTravel;
  // 야외 소품 기본 배치(base, 꾸밈을 켰을 때). 플레이어가 놓은 소품(player) 층은 withVillagePlayerProps가 얹는다
  const baseProps: VillagePropSpot[] = island && decorations && terrain
    ? placeVillageEnrichment({
      layout, terrain, buildings, places: Object.values(places).filter((p): p is VillagePlace => Boolean(p)),
      rocks, foliage, grove, solid: solidTiles, grid
    })
    : [];
  const enrichment = baseProps.length ? villageEnrichmentIndex(baseProps) : null;
  const otherChecks = [hillsClear, bushesClear].filter((f): f is NonNullable<typeof f> => Boolean(f));
  const travelChecks = enrichment ? [...otherChecks, enrichment.canTravel] : otherChecks;
  const scene = {
    layout, buildings, places, island, grove, getTerrainHeight,
    /** 섬 모양(해안선·풀밭 가장자리 계산에 넘긴다). 예전 경계 마을은 모양 값 없는 둥근 섬이다. */
    shape,
    /** 동물의 숲식 시드 지형(강·연못·다리·부두·바위). 배치에 지형이 없거나 예전 경계 마을이면 null. */
    terrain,
    /** 내 집의 완공 단계(1~4). 마을 그리기가 이 단계의 집 모델을 놓는다. */
    homeLevel: isUpgradedHomeLevel(homeLevel) ? homeLevel : 1,
    /** 마을 바위(키트 5종 자리): 시드 지형 바위 + 내륙 바위. 지형이 없으면 빈 목록. */
    rocks, foliage,
    /** 마을 야외 소품(기본 배치 base + 플레이어 소품 player, village-enrichment): 자리·걷기 막힘·발소리 바닥·밤 빛. 섬 지형이 없거나 놓인 소품이 없으면 null. */
    enrichment: enrichment as VillageEnrichment | null,
    /** 이웃 집 앞 표지판(섬 마을만. 예전 경계 마을은 빈 목록). */
    signs: signs as readonly NeighborSignSpot[],
    /** 걸을 수 있는 바닥(길 찾기 격자). 섬이면 음수 좌표에서 시작한다. */
    size: {
      ...grid, canTravel: allClear(travelChecks) as TravelCheck | undefined,
      // 다리 위(물 위)는 출렁다리 판자 폭 안만 걷는다(로프 z ±1.48을 뚫지 않게: 가운데 줄에서 1.35 - 몸 반지름)
      waterClear: terrain ? (x: number, z: number, radius: number) => {
        if (terrain.waterDepth(x, z) <= -radius) return true;
        const bridge = terrain.bridgeAt(x, z);
        return bridge ? bridgeWalkable(bridge, x, z, radius) : terrain.onPier(x, z);
      } : undefined
    },
    solidTiles: solidTiles as ReadonlySet<string>,
    plazaSpawn: { ...(terrain?.spec.terraces?.hillLots ? { x: layout.fountain.x, z: layout.plaza.rect[3] - 1.5 }
      : places.home.approach[0]), heading: 0 } as const,
    start: { ...places.home.approach[0], heading: 0 } as const,
    /** 마을 카메라가 지평선을 둘 수 있는 가장 뒤 땅(z). 섬이면 바다 판 뒤끝, 예전 마을이면 풀밭 판 뒤끝이다. */
    farGroundZ: island ? z - ISLAND_SEA_OUTER : -VILLAGE_GROUND_MARGIN,
    bounds: { minX: shore.minX - sea.x, maxX: shore.maxX + sea.x, minY: 0, maxY: 0, minZ: shore.minZ - sea.z, maxZ: shore.maxZ + sea.z }
  };
  sceneLayers.set(scene, { baseProps, checks: otherChecks });
  return scene;
}

export type VillageData = ReturnType<typeof buildVillageScene>;
export const DEFAULT_VILLAGE_DATA = buildVillageData(DEFAULT_VILLAGE_LAYOUT);
export const { getTerrainHeight } = DEFAULT_VILLAGE_DATA;
export const { size: VILLAGE, buildings: VILLAGE_BUILDINGS, places: VILLAGE_PLACES,
  solidTiles: VILLAGE_SOLID_TILES, start: VILLAGE_START } = DEFAULT_VILLAGE_DATA;
export const { boundary: VILLAGE_BOUNDARY, fountain: VILLAGE_FOUNTAIN, lanterns: VILLAGE_LANTERNS,
  paths: VILLAGE_PATH_RECTS, trees: VILLAGE_TREES, treeKinds: VILLAGE_TREE_KINDS } = DEFAULT_VILLAGE_LAYOUT;

/** 카메라를 내려다보는 기울기(도). 로비와 같다(engine의 ROOM.pitchDeg). */
const PITCH_DEG = 42;
/** 라룹이 몸 둘레(칸). 몸이 조금이라도 건물 뒤에 들어가면 가리는 것으로 본다. */
const CHARACTER_HALF_WIDTH = 0.45;

/**
 * 카메라와 라룹이 사이에 있어 라룹이를 가리는 건물들. 카메라는 옆으로 돌지 않고 앞(+z)에서 기울기만큼 내려다보므로,
 * 라룹이가 건물 앞면보다 뒤에 있고(가로로 건물 폭 안), 라룹이 발에서 카메라 쪽으로 올라가는 시선이 건물 뒷면에서
 * 건물 높이보다 낮으면(발부터 가려지기 시작하면) 가린다.
 */
export function occludingBuildings(point: VillagePoint, pitchDeg = PITCH_DEG, data = DEFAULT_VILLAGE_DATA, result: VillageBuildingId[] = []): VillageBuildingId[] {
  const tan = Math.tan((pitchDeg * Math.PI) / 180);
  result.length = 0;
  const footY = data.getTerrainHeight(point.x, point.z);
  for (const b of data.buildings) {
    const [x0, z0, x1, z1] = b.rect;
    if (point.x + CHARACTER_HALF_WIDTH < x0 || point.x - CHARACTER_HALF_WIDTH > x1) continue;
    if (point.z >= z1) continue;
    // 라룹이 발에서 카메라 쪽으로 가는 시선이 건물 뒷면(z0)에 닿는 높이가 건물 높이보다 낮으면 가린다.
    // 지붕 꼭대기는 건물 가운데쯤이지만 뒷면에 지붕 높이를 두고 넉넉하게 본다(조금 일찍 옅어지는 편이 가려진 채 있는 것보다 낫다)
    if (footY + Math.max(0, z0 - point.z) * tan < (b.baseY ?? 0) + b.height) result.push(b.id);
  }
  return result;
}
