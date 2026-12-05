/** @jest-environment node */
// 마을 섬 확장(모래사장·바다)이 시드 마을 결정론을 바꾸지 않는지 본다.
// 기대 해시는 섬 확장 전(feat/3d-game e9edf5d7) 생성기 출력에서 잰 값이다: 같은 시드·버전이면 건물·문·길·나무가 한 자리도 달라지지 않아야 한다.
// 2026-12-05부터 새 이웃집 셋은 V1 마을 뒤에 덧붙이므로, V1 일곱 채 마을(generateVillageLayoutV1)이 예전 출력과 같은지 본다.
import { createHash } from "node:crypto";
import { DEFAULT_VILLAGE_LAYOUT } from "@/lib/lobby3d/village";
import { generateVillageLayoutV1 } from "@/lib/lobby3d/village-generator";

const SEEDS = [...Array.from({ length: 64 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0), 1, 7, 123, 0xffffffff];

test("섬 확장 전과 같은 시드는 같은 건물·문·길·나무를 만든다", () => {
  const all = SEEDS.map((seed) => {
    // 예전 생성기는 V1을 만들지 못하면 기본 배치(그때 일곱 채)를 돌려줬다. 그런 시드는 이 목록에 없다
    const layout = generateVillageLayoutV1(seed) ?? DEFAULT_VILLAGE_LAYOUT;
    expect(layout).not.toBe(DEFAULT_VILLAGE_LAYOUT);
    return [layout.buildings.map((b) => [b.id, b.rect, b.door]), layout.paths, layout.trees];
  });
  expect(createHash("sha256").update(JSON.stringify(all)).digest("hex")).toMatchInlineSnapshot(`"26b4bd8bc69f20451b083b0f776a23c5cdb1f79d1c28303bf583495454187c2a"`);
});
