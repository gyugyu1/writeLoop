// 앱이 따로 놓는 상점 두 곳과 이웃집 다섯 채(2026-12-05 마일로·루나·카일 추가)의 부지·연결로와 그 자리를 비운 나무.
// 별도 납품 모델에는 2026-12-06 인테리어 공방 실내와 점원 브루노도 든다(공방 외관·증축한 집은 따로 놓는 건물 폴더라 이미 크기 증가에서 빠진다).

// 기존 야외 자산 예산에서 별도 납품분만 공제한다. 같은 파일이 이후 더 커지면 초과분은 예산에 포함된다.
// 2026-12-11: 이웃·상점 NPC 8종(neighbors/*.glb)을 감정 표정 모프 v2 납품 크기(npc-emotions-v2)에 맞춰 갱신.
const RESIDENT_MODELS = [
  ["neighbors/oliver.glb", 763_112],
  ["neighbors/oliver-house-interior.glb", 2_345_400],
  ["neighbors/hazel.glb", 734_468],
  ["neighbors/hazel-house-interior.glb", 2_141_204],
  ["neighbors/hair-salon-interior.glb", 2_053_864],
  ["neighbors/leo.glb", 725_388],
  ["neighbors/makeup-shop-interior.glb", 2_177_232],
  ["neighbors/celine.glb", 675_148],
  ["neighbors/milo.glb", 701_168],
  ["neighbors/milo-house-interior.glb", 326_104],
  ["neighbors/luna.glb", 686_504],
  ["neighbors/luna-house-interior.glb", 323_832],
  ["neighbors/kyle.glb", 722_224],
  ["neighbors/kyle-house-interior.glb", 285_580],
  ["neighbors/bruno.glb", 662_052],
  ["neighbors/interior-shop-interior.glb", 863_192]
] as const;

export function deliveredResidentBytes(assets: Map<string, number>): number {
  return RESIDENT_MODELS.reduce((total, [file, bytes]) =>
    total + Math.min(assets.get(`apps/mobile/assets/models/${file}`) ?? 0, bytes), 0);
}

export function isResidentCredit(line: string): boolean {
  return RESIDENT_MODELS.some(([file]) => line.startsWith("| `" + file + "` |"));
}

export const NEW_BUILDING_IDS = ["hairSalon", "makeupShop", "oliverHouse", "hazelHouse", "miloHouse", "lunaHouse", "kyleHouse"] as const;
export const NEW_BUILDING_LABELS = ["미용실", "메이크업 숍", "올리버의 우체통 집", "헤이즐의 버섯 온실", "마일로의 빵 오두막", "루나의 초승달 오두막", "카일의 숲길 통나무집"] as const;
/** 새 건물 땅 [x0, z0, x1, z1](배치 파일과 같다). */
export const NEW_BUILDING_RECTS: readonly (readonly [number, number, number, number])[] = [
  [42, 35, 48, 41],
  [29, 43, 35, 49],
  [15, 5, 21, 11],
  [15, 39, 21, 45],
  [18, 25, 24, 31],
  [33, 34, 39, 40],
  [24, 4, 30, 10]
];
/** 새 문 앞 길 [x0, z0, x1, z1]. */
export const NEW_PATH_RECTS: readonly (readonly [number, number, number, number])[] = [
  [17, 11, 33, 13],
  [32, 12, 35, 14],
  [40, 28, 42, 43],
  [42, 41, 47, 43],
  [25, 34, 27, 51],
  [27, 49, 34, 51],
  [16, 45, 25, 47],
  [20, 31, 22, 32],
  [26, 10, 28, 11],
  [35, 40, 40, 42]
];

/** 칸("열,행" 또는 [열, 행])이 새 건물 땅 안인가(막힌 칸 비교에서 뺀다). 땅 칸은 x0 ≤ 열 < x1, z0 ≤ 행 < z1. */
export function inNewBuilding(tile: string | readonly [number, number]): boolean {
  const [c, r] = typeof tile === "string" ? tile.split(",").map(Number) : tile;
  return NEW_BUILDING_RECTS.some(([x0, z0, x1, z1]) => c >= Math.floor(x0) && c < Math.ceil(x1) && r >= Math.floor(z0) && r < Math.ceil(z1));
}

/** 칸이 새 문 앞 길 안인가(길 칸 비교에서 뺀다). */
export function inNewPath(tile: string | readonly [number, number]): boolean {
  const [c, r] = typeof tile === "string" ? tile.split(",").map(Number) : tile;
  return NEW_PATH_RECTS.some(([x0, z0, x1, z1]) => c >= x0 && c < x1 && r >= z0 && r < z1);
}

const sameRect = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** 이전 배치와 비교할 때 새 건물과 연결로를 빼고, 이식한 나무(상점·이웃집 때 셋, 새 이웃집 셋 때 일곱)를 당시 좌표로 환산한다. */
export function withoutNewBuildings<T extends { buildings?: { id: string }[]; paths?: number[][]; trees?: number[][] }>(layout: T): T {
  const copy = JSON.parse(JSON.stringify(layout)) as T;
  if (copy.buildings) copy.buildings = copy.buildings.filter((b) => !(NEW_BUILDING_IDS as readonly string[]).includes(b.id));
  if (copy.paths) copy.paths = copy.paths.filter((p) => !NEW_PATH_RECTS.some((r) => sameRect(p, r)));
  const previousTreePositions = new Map<string, number[]>([
    ["49,27.9", [48.2, 35.6]],
    ["30.8,40.7", [31, 43]],
    ["16.8,22.2", [16.1, 42]],
    // 새 이웃집 셋(2026-12-05): 카일 통나무집 자리의 둘, 마일로 빵 오두막 옆 하나, 루나 초승달 오두막 자리·앞의 넷
    ["22.3,3.9", [22.9, 5.2]],
    ["28.7,2.3", [28.7, 5.2]],
    ["23.6,23.3", [23.6, 23.6]],
    ["31.3,37.3", [33.4, 37.8]],
    ["37.2,32.3", [37.2, 37.2]],
    ["36.7,47.6", [35.4, 41]],
    ["38.7,44.6", [38.4, 44.6]]
  ]);
  if (copy.trees) copy.trees = copy.trees.map((tree) => previousTreePositions.get(tree.join(",")) ?? tree);
  const withComment = copy as unknown as { _comment?: unknown };
  if (typeof withComment._comment === "string") {
    withComment._comment = withComment._comment.replace(
      " 건물의 separate가 true면 마을 모델에 굽지 않고 앱이 따로 놓는 모델이다(components/lobby3d/village-buildings.ts, 미용실·메이크업 숍).",
      ""
    );
  }
  return copy;
}

/** build-village.py에서 따로 놓는 건물을 굽지 않게 더한 세 줄(머리말 한 줄, if와 continue)을 뺀 글(스크립트 비교에 쓴다). */
export function withoutSeparateScriptLines(text: string): string {
  return text
    .replace(/^#[^\n]*'separate'가 true인 건물[^\n]*\r?\n/m, "")
    .replace(/^ {4}if b\.get\("separate"\):\r?\n {8}continue\r?\n/m, "");
}
