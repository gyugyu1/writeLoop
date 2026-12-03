import { VILLAGE_MARK_IDS, markInfo } from "@/lib/lobby3d/engine";
import { generateVillageLayout } from "@/lib/lobby3d/village-generator";
import { DEFAULT_VILLAGE_DATA, OLIVER_MAILBOX_OFFSET, VILLAGE_PLACES, buildVillageData } from "@/lib/lobby3d/village";

const tileOf = (point: { x: number; z: number }) => `${Math.floor(point.x)},${Math.floor(point.z)}`;

test("올리버 집 앞 우체통 장소가 있고 집 문에서 오른쪽으로 떨어진 문 앞이다", () => {
  const mailbox = VILLAGE_PLACES.oliverMailbox!;
  const door = VILLAGE_PLACES.oliverHouse;
  expect(mailbox.label).toBe("우체통");
  expect(mailbox.approach[0].x - door.approach[0].x).toBeCloseTo(OLIVER_MAILBOX_OFFSET);
  expect(mailbox.approach[0].z).toBeCloseTo(door.approach[0].z);
  expect(VILLAGE_MARK_IDS).toContain("oliverMailbox");
});

test("우체통 말풍선은 '엽서 열기' 버튼이 있고 서는 자리는 걸을 수 있다", () => {
  const info = markInfo("oliverMailbox");
  expect(info.buttonLabel).toBe("엽서 열기");
  expect(info.prompt).toContain("엽서");
  expect(DEFAULT_VILLAGE_DATA.solidTiles.has(tileOf(info.approach[0]))).toBe(false);
});

test("마을 배치가 사람마다 달라도(생성 배치) 우체통은 올리버 집을 따라가고 서는 자리는 막히지 않는다", () => {
  for (const seed of [1, 7, 12345, 4294967295]) {
    const data = buildVillageData(generateVillageLayout(seed, 1));
    const mailbox = data.places.oliverMailbox;
    expect(mailbox).toBeDefined();
    expect(data.places.oliverHouse.approach[0].x + OLIVER_MAILBOX_OFFSET).toBeCloseTo(mailbox!.approach[0].x);
    expect(data.solidTiles.has(tileOf(mailbox!.approach[0]))).toBe(false);
  }
});
