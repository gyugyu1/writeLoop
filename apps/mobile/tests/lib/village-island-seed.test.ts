/** @jest-environment node */
// 마을 섬 확장(모래사장·바다)이 시드 마을 결정론을 바꾸지 않는지 본다.
// 기대 해시는 섬 확장 전(feat/3d-game e9edf5d7) 생성기 출력에서 잰 값이다: 같은 시드·버전이면 건물·문·길·나무가 한 자리도 달라지지 않아야 한다.
import { createHash } from "node:crypto";
import { generateVillageLayout } from "@/lib/lobby3d/village-generator";

const SEEDS = [...Array.from({ length: 64 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0), 1, 7, 123, 0xffffffff];

test("섬 확장 전과 같은 시드는 같은 건물·문·길·나무를 만든다", () => {
  const all = SEEDS.map((seed) => {
    const layout = generateVillageLayout(seed, 1);
    return [layout.buildings.map((b) => [b.id, b.rect, b.door]), layout.paths, layout.trees];
  });
  expect(createHash("sha256").update(JSON.stringify(all)).digest("hex")).toMatchInlineSnapshot(`"26b4bd8bc69f20451b083b0f776a23c5cdb1f79d1c28303bf583495454187c2a"`);
});
