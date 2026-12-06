/** @jest-environment node */
// 시드 마을 결정론: 같은 시드·버전이면 건물·문·길·나무가 한 자리도 달라지지 않아야 한다.
// 기대 해시는 섬 확장 전(feat/3d-game e9edf5d7) 생성기 출력에서 쟀고, 2026-12-05 마을 시청·중앙 광장 개편(사용자 승인 재배치) 생성기 출력으로 다시 쟀다.
// 같은 날 마을 1.5배 확장(사용자 요청: 열 채를 한 번에 고르게 놓는다)으로 생성기가 바뀌어 열 채 전체 마을의 해시를 다시 쟀다.
// 2026-12-06 인테리어 공방(11번째 건물)으로 고리를 열한 구역으로 나눠 열한 채 전체 마을의 해시를 다시 쟀다.
import { createHash } from "node:crypto";
import { DEFAULT_VILLAGE_LAYOUT } from "@/lib/lobby3d/village";
import { generateVillageLayout } from "@/lib/lobby3d/village-generator";

const SEEDS = [...Array.from({ length: 64 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0), 1, 7, 123, 0xffffffff];

test("같은 시드는 인테리어 공방 추가 기준의 같은 열한 채·문·길·나무를 만든다", () => {
  const all = SEEDS.map((seed) => {
    const layout = generateVillageLayout(seed, 1);
    expect(layout).not.toBe(DEFAULT_VILLAGE_LAYOUT);
    expect(layout.buildings).toHaveLength(11);
    return [layout.buildings.map((b) => [b.id, b.rect, b.door]), layout.paths, layout.trees, layout.treeKinds];
  });
  expect(createHash("sha256").update(JSON.stringify(all)).digest("hex")).toMatchInlineSnapshot(`"a9a73e7bd7748edcf77d97de95c0524c5a42166f537e4fc7db5e7222e2d1d185"`);
  // 두 번 만들어도 같다
  expect(generateVillageLayout(SEEDS[3], 1)).toEqual(generateVillageLayout(SEEDS[3], 1));
});
