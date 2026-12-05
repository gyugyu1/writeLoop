import { stampDateLabel, VILLAGE_STAMP_ART, villageStampArt } from "@/components/village-notebook/village-stamp-art";

const IDS = ["oliver", "hazel", "arthur", "chloe", "leo", "celine", "milo", "luna", "kyle"];

test("9명 모두 우표 이미지·NO.01~NO.09 번호·시그니처 컬러를 갖고, 번호와 컬러는 서로 다르다", () => {
  expect(Object.keys(VILLAGE_STAMP_ART)).toEqual(IDS);
  IDS.forEach((id, index) => {
    const art = villageStampArt(id);
    expect(art?.number).toBe(`NO.0${index + 1}`);
    expect(art?.image).toBeTruthy();
    expect(art?.color).toMatch(/^#[0-9A-F]{6}$/i);
  });
  expect(new Set(IDS.map((id) => VILLAGE_STAMP_ART[id].number)).size).toBe(9);
  expect(new Set(IDS.map((id) => VILLAGE_STAMP_ART[id].color)).size).toBe(9);
});

test("새 이웃 셋(2026-12-05)의 우표는 번호 NO.07~NO.09와 대화창 이름표와 같은 시그니처 컬러다", () => {
  expect(["milo", "luna", "kyle"].map((id) => [VILLAGE_STAMP_ART[id].number, VILLAGE_STAMP_ART[id].color])).toEqual([
    ["NO.07", "#A84324"], ["NO.08", "#3B4C8A"], ["NO.09", "#1F6B5C"]
  ]);
});

test("모르는 이웃은 아트가 없다", () => {
  expect(villageStampArt("stranger")).toBeUndefined();
});

test("우표 날짜는 YYYY.MM.DD 한 줄이고 모양이 다르면 그대로 둔다", () => {
  expect(stampDateLabel("2026-12-04")).toBe("2026.12.04");
  expect(stampDateLabel("2026-01-09")).toBe("2026.01.09");
  expect(stampDateLabel("어제")).toBe("어제");
});
