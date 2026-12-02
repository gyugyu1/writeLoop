// 2026-12-01 캐릭터 외모(사용자 결정): 마을 광장 서쪽에 미용실·메이크업 숍을 세우고 문 앞 길 둘을 더했다.
// 두 건물은 마을 모델에 굽지 않고 앱이 따로 놓는다(배치 파일의 separate). 예전 마을 작업의 "그대로 둘 동작" 테스트는
// 이 두 건물의 땅·문 앞 길·장소만 비교에서 빼고 나머지는 그대로 본다. 노점 자리 규칙(127 명세 3)은 사용자가 없앴다.

// 기존 야외 자산 예산에서 별도 납품분만 공제한다. 같은 파일이 이후 더 커지면 초과분은 예산에 포함된다.
const RESIDENT_MODELS = [
  ["neighbors/oliver.glb", 2_056_216],
  ["neighbors/oliver-house-interior.glb", 2_345_400],
  ["neighbors/hazel.glb", 2_054_516],
  ["neighbors/hazel-house-interior.glb", 2_141_204]
] as const;

export function deliveredResidentBytes(assets: Map<string, number>): number {
  return RESIDENT_MODELS.reduce((total, [file, bytes]) =>
    total + Math.min(assets.get(`apps/mobile/assets/models/${file}`) ?? 0, bytes), 0);
}

export function isResidentCredit(line: string): boolean {
  return RESIDENT_MODELS.some(([file]) => line.startsWith("| `" + file + "` |"));
}

export const NEW_BUILDING_IDS = ["hairSalon", "makeupShop", "oliverHouse", "hazelHouse"] as const;
export const NEW_BUILDING_LABELS = ["미용실", "메이크업 숍", "올리버의 우체통 집", "헤이즐의 버섯 온실"] as const;
/** 새 건물 땅 [x0, z0, x1, z1](배치 파일과 같다). */
export const NEW_BUILDING_RECTS: readonly (readonly [number, number, number, number])[] = [
  [15, 22, 21, 28],
  [22, 25, 28, 31],
  [15, 6, 21, 12],
  [20, 36, 26, 42]
];
/** 새 문 앞 길 [x0, z0, x1, z1]. */
export const NEW_PATH_RECTS: readonly (readonly [number, number, number, number])[] = [
  [18, 28, 20, 32],
  [25, 31, 27, 32],
  [17, 12, 25, 14],
  [25, 12, 35, 13],
  [18, 34, 20, 44],
  [20, 42, 24, 44]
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

/** 배치 파일에서 새 건물·새 길을 뺀 사본(배치 파일 비교에 쓴다). */
export function withoutNewBuildings<T extends { buildings?: { id: string }[]; paths?: number[][] }>(layout: T): T {
  const copy = JSON.parse(JSON.stringify(layout)) as T;
  if (copy.buildings) copy.buildings = copy.buildings.filter((b) => !(NEW_BUILDING_IDS as readonly string[]).includes(b.id));
  if (copy.paths) copy.paths = copy.paths.filter((p) => !NEW_PATH_RECTS.some((r) => sameRect(p, r)));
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
