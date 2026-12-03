/** @jest-environment node */
import { villageWork } from "@/lib/lobby3d/village-work";
import { buildVillageData } from "@/lib/lobby3d/village";
import { generateVillageLayout } from "@/lib/lobby3d/village-generator";
import { villageGroundMapWork, villageGroundPlaceMap } from "@/lib/lobby3d/village-ground-splat";
import { villageDecorSpots, villageDecorWork, villageScatterWork, villageSeasonScatter } from "@/lib/lobby3d/village-decor";

test("시드 전환 중 겹친 프리워밍과 조기 진입은 각 배치·계절의 작업만 완료한다", () => {
  const a = buildVillageData(generateVillageLayout(1, 1));
  const b = buildVillageData(generateVillageLayout(2, 1));
  const map = villageGroundMapWork(a);
  const decor = villageDecorWork(a);
  const scatter = villageScatterWork("spring", a);
  for (const chunk of [map, decor, scatter]) expect(chunk.step().done).toBe(false);
  expect(villageGroundMapWork(b)).not.toBe(map);
  expect(villageDecorWork(b)).not.toBe(decor);
  expect(villageScatterWork("spring", b)).not.toBe(scatter);
  expect(villageScatterWork("summer", a)).not.toBe(scatter);
  const other = villageGroundPlaceMap(b);
  expect(map.step().done).toBe(false);
  const ground = villageGroundPlaceMap(a);
  expect(ground.data).not.toEqual(other.data);
  expect(map.step().done).toBe(true);
  expect(map.finish().data).toEqual(ground.data);
  expect(decor.finish()).toEqual(villageDecorSpots(a));
  expect(scatter.finish()).toEqual(villageSeasonScatter("spring", a));
});

test("유휴 계산 중 예외가 나면 진입 경로가 작업을 재시도하고 완성된 결과만 재사용한다", () => {
  let starts = 0;
  const job = villageWork(function* () {
    starts++;
    yield;
    if (starts === 1) throw new Error("중단");
    return 7;
  });
  job.step();
  expect(() => job.step()).toThrow("중단");
  expect(job.finish()).toBe(7);
  expect(job.finish()).toBe(7);
  expect(starts).toBe(2);
});
