/** @jest-environment node */
// 시드 마을 결정론: 같은 시드·버전이면 건물·문·길·나무가 한 자리도 달라지지 않아야 한다.
// 기대 해시는 섬 확장 전(feat/3d-game e9edf5d7) 생성기 출력에서 쟀고, 2026-12-05 마을 시청·중앙 광장 개편(사용자 승인 재배치) 생성기 출력으로 다시 쟀다.
// 2026-12-05부터 새 이웃집 셋은 V1 마을 뒤에 덧붙이므로, V1 일곱 채 마을(generateVillageLayoutV1)의 해시와 열 채 전체 마을의 해시를 따로 본다.
import { createHash } from "node:crypto";
import { DEFAULT_VILLAGE_LAYOUT } from "@/lib/lobby3d/village";
import { generateVillageLayout, generateVillageLayoutV1 } from "@/lib/lobby3d/village-generator";

const SEEDS = [...Array.from({ length: 64 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0), 1, 7, 123, 0xffffffff];

test("같은 시드는 시청·광장 개편 기준의 같은 건물·문·길·나무를 만든다", () => {
  const all = SEEDS.map((seed) => {
    // 예전 생성기는 V1을 만들지 못하면 기본 배치(그때 일곱 채)를 돌려줬다. 그런 시드는 이 목록에 없다
    const layout = generateVillageLayoutV1(seed) ?? DEFAULT_VILLAGE_LAYOUT;
    expect(layout).not.toBe(DEFAULT_VILLAGE_LAYOUT);
    return [layout.buildings.map((b) => [b.id, b.rect, b.door]), layout.paths, layout.trees];
  });
  expect(createHash("sha256").update(JSON.stringify(all)).digest("hex")).toMatchInlineSnapshot(`"a154acf799f9c35087fb38cc181ecd089f2d3a4c224be9ee430e811044af186c"`);
});

test("같은 시드는 열 채(V1 일곱 채 + 이웃집 셋) 전체 마을도 늘 같다", () => {
  const all = SEEDS.map((seed) => {
    const layout = generateVillageLayout(seed, 1);
    expect(layout).not.toBe(DEFAULT_VILLAGE_LAYOUT);
    expect(layout.buildings).toHaveLength(10);
    return [layout.buildings.map((b) => [b.id, b.rect, b.door]), layout.paths, layout.trees, layout.treeKinds];
  });
  expect(createHash("sha256").update(JSON.stringify(all)).digest("hex")).toMatchInlineSnapshot(`"563ec41a77987c5f24d8cf5af2f802ead47744c9b17b5c856cac859272df9b9a"`);
});
