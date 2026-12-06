// 테스트 도우미(2026-12-05 마을 시청·중앙 광장 개편): 개편 전 마을 배치와 그 배치로 지은 마을 데이터.
// 이 파일은 테스트가 아니다(testMatch는 *.test.ts만 돈다).
// 개편으로 기본 배치(village-layout.json)의 건물·길·나무·분수·가로등·벤치·경계 반지름이 모두 바뀌었다(사용자 승인).
// 그 전의 작업(098~127 등)을 지키는 명세 테스트는 개편 전 배치를 테스트 데이터로 써서, 막힌 칸·장소·그리기 규칙을 예전과 같은 값으로 계속 본다.
// 마을 모델(lobby-village.glb)도 이 배치로 구웠다(앱은 components/lobby3d/village-baked.ts의 값으로 새 자리로 옮긴다).
// 새 배치·시청·광장은 tests/lib/village-generator.test.ts·village-town-hall-plaza.test.ts가 본다.
// 개편 전 배치에는 시청·광장이 없어, 지금 코드가 요구하는 두 값은 마을 칸에서 멀리 떨어진 빈 자리로 채우고 지은 데이터에서 다시 뺀다.
import PRE_JSON from "./village-layout-pre-town-hall.json";
import { buildVillageData, occludingBuildings, type VillageData, type VillageDataOptions, type VillageLayout } from "@/lib/lobby3d/village";

/** 개편 전 기본 배치 파일 내용(feat/3d-game 219e3bbb의 village-layout.json: 이웃집 다섯 채를 포함한 열 채). */
export const PRE_TOWN_HALL_JSON = PRE_JSON;

const FAR = [-500, -500, -499, -499] as const;
const FAR_TILE = "-500,-500";

/** 개편 전 배치를 지금 배치 모양으로(시청·광장은 마을 밖 먼 빈 자리). */
export const PRE_TOWN_HALL_LAYOUT: VillageLayout = {
  ...(PRE_JSON as unknown as VillageLayout),
  plaza: { rect: FAR, corner: 0 },
  townHall: { id: "townHall", label: "", rect: FAR, floors: 1, model: "", door: -499.5, separate: true }
};

/**
 * 개편 전 배치로 지은 마을 데이터(시청 건물·장소(현관 건의 게시판 포함)·막힌 칸은 뺀다). 2026-12-06 이웃 집 앞 표지판(장소·기둥 칸)도
 * 개편 뒤에 더해진 것이라 뺀다(표지판 자리는 village-signposts 테스트가 본다).
 */
export function preTownHallData(options?: VillageDataOptions): VillageData {
  const data = buildVillageData(PRE_TOWN_HALL_LAYOUT, options);
  const solidTiles = new Set(data.solidTiles);
  solidTiles.delete(FAR_TILE);
  for (const sign of data.signs) solidTiles.delete(`${Math.floor(sign.x)},${Math.floor(sign.z)}`);
  const places = { ...data.places } as Partial<VillageData["places"]>;
  delete places.townHall;
  delete places.suggestionBoard;
  for (const sign of data.signs) delete places[sign.id];
  return { ...data, buildings: data.buildings.filter((b) => b.id !== "townHall"), places: places as VillageData["places"], solidTiles, signs: [] };
}

export const PRE_TOWN_HALL_DATA = preTownHallData();
export const PRE_LEGACY_DATA = preTownHallData({ island: false });
export const {
  size: PRE_VILLAGE,
  buildings: PRE_VILLAGE_BUILDINGS,
  places: PRE_VILLAGE_PLACES,
  solidTiles: PRE_VILLAGE_SOLID_TILES,
  start: PRE_VILLAGE_START
} = PRE_TOWN_HALL_DATA;
export const { trees: PRE_VILLAGE_TREES, lanterns: PRE_VILLAGE_LANTERNS, fountain: PRE_VILLAGE_FOUNTAIN, paths: PRE_VILLAGE_PATH_RECTS } = PRE_TOWN_HALL_LAYOUT;

/** 개편 전 배치 데이터로 본 occludingBuildings(기본 데이터만 개편 전 것으로 바꾼다). */
export function preOccludingBuildings(...args: Parameters<typeof occludingBuildings>): ReturnType<typeof occludingBuildings> {
  const [point, pitchDeg, data = PRE_TOWN_HALL_DATA, result] = args;
  return occludingBuildings(point, pitchDeg, data, result);
}
export const PRE_VILLAGE_BOUNDARY = PRE_TOWN_HALL_LAYOUT.boundary;
