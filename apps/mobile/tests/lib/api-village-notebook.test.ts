import { apiFetch } from "@/lib/api/http";
import { claimVillageStampReward, getVillageNotebook, openTodayVillagePostcard, readVillageNotebook } from "@/lib/api/village";
import { readLoopPoints } from "@/lib/loop-points";
import { stampCollectionRewardOf } from "@/lib/village-postcard";
import { notebook } from "../__fixtures__/village-notebook";

jest.mock("@/lib/api/http", () => ({
  apiFetch: jest.fn(),
  parseApiError: jest.fn(async () => new Error("조회 실패"))
}));

const json = (value: unknown, ok = true) => ({ ok, json: async () => value }) as Response;
const card = {
  postcardDate: "2026-12-04", senderId: "celine", messageEn: "Hello", messageKo: "안녕",
  suggestedExpression: { expression: "Hello there", meaningKo: "안녕", exampleEn: "Hello there!" }
};

beforeEach(() => jest.mocked(apiFetch).mockReset());

test("이웃 수첩을 GET으로 조회하고 이웃·우표·보관함을 읽는다(postcardLimit은 선택)", async () => {
  jest.mocked(apiFetch).mockResolvedValue(json(notebook()));
  const result = await getVillageNotebook();
  expect(apiFetch).toHaveBeenLastCalledWith("/api/village/notebook");
  expect(result.neighbors.map((neighbor) => neighbor.id)).toEqual(["oliver", "hazel", "arthur", "chloe", "leo", "celine"]);
  expect(result.neighbors[0].friendship).toEqual({ level: 2, titleKo: "단골 손님", points: 30, nextLevelPoints: 60 });
  expect(result.neighbors[1].friendship?.nextLevelPoints).toBeNull();
  expect(result.neighbors[2]).toMatchObject({ friendship: null, clearedMissionCount: 0, episodes: [] });
  expect(result.stamps.items[0]).toMatchObject({ senderId: "oliver", collected: true, openedCount: 3, firstOpenedDate: "2026-11-30" });
  expect(result.stamps.items[1].firstOpenedDate).toBeNull();
  expect(result.postcards[0]).toEqual(notebook().postcards[0]);
  await getVillageNotebook(30);
  expect(apiFetch).toHaveBeenLastCalledWith("/api/village/notebook?postcardLimit=30");
});

test("이웃의 성격 라벨·소개를 읽고, 없거나 빈 글인 옛 서버 응답은 null로 둔다", () => {
  const read = readVillageNotebook({
    neighbors: [
      { id: "oliver", nameKo: "올리버", personalityLabelKo: " 다정한 사색가 ", personalitySummaryKo: "하늘을 살피는 이웃" },
      { id: "hazel", nameKo: "헤이즐", personalityLabelKo: "  ", personalitySummaryKo: 3 },
      { id: "arthur", nameKo: "아서" }
    ],
    stamps: { items: [] }
  });
  expect(read?.neighbors[0]).toMatchObject({ personalityLabelKo: "다정한 사색가", personalitySummaryKo: "하늘을 살피는 이웃" });
  expect(read?.neighbors[1]).toMatchObject({ personalityLabelKo: null, personalitySummaryKo: null });
  expect(read?.neighbors[2]).toMatchObject({ personalityLabelKo: null, personalitySummaryKo: null });
});

test("에피소드의 장면 기록(entries)을 읽고, 깨진 칸은 버리며, 옛 응답(entries 없음)은 필드를 두지 않는다", () => {
  const read = readVillageNotebook({
    neighbors: [{
      id: "oliver", nameKo: "올리버",
      episodes: [
        {
          key: "a", titleKo: "사라진 편지", clearedDays: 2,
          entries: [
            { date: "2026-12-03", sceneTitleKo: "안개 속 봉투", note: "An envelope.", extra: 1 },
            { date: "2026-12-04", sceneTitleKo: "발자국" },
            { sceneTitleKo: "날짜 없음", note: "x" },
            "broken"
          ]
        },
        { key: "b", titleKo: "구름 배달길", clearedDays: 3, completed: true, entries: "nope" },
        { key: "c", titleKo: "옛 응답", clearedDays: 1 }
      ]
    }],
    stamps: { items: [] },
    postcards: []
  });
  const [withEntries, malformed, legacy] = read?.neighbors[0].episodes ?? [];
  expect(withEntries.entries).toEqual([
    { date: "2026-12-03", sceneTitleKo: "안개 속 봉투", note: "An envelope." },
    { date: "2026-12-04", sceneTitleKo: "발자국", note: "" }
  ]);
  expect(malformed).not.toHaveProperty("entries");
  expect(legacy).toEqual({ key: "c", titleKo: "옛 응답", clearedDays: 1, completed: false });
});

test("수첩 응답의 모르는 필드는 무시하고 빠진 숫자·글은 안전한 값으로 채운다", () => {
  const read = readVillageNotebook({
    neighbors: [{ id: "oliver", nameKo: "올리버", extra: 1 }],
    stamps: { items: [{ senderId: "oliver", nameKo: "올리버", collected: true }] },
    postcards: [{ ...card, extra: true }, { broken: true }]
  });
  expect(read?.neighbors[0]).toMatchObject({ roleKo: "", introKo: "", openedPostcardCount: 0, friendship: null, episodes: [] });
  expect(read?.stamps).toMatchObject({ collectedCount: 1, totalCount: 1, completed: false, rewardClaimed: false, rewardPoints: 50 });
  expect(read?.postcards).toEqual([card]);
});

test("모양이 다른 수첩 응답과 HTTP 오류는 던진다", async () => {
  expect(readVillageNotebook({ neighbors: [] })).toBeNull();
  expect(readVillageNotebook(null)).toBeNull();
  jest.mocked(apiFetch).mockResolvedValueOnce(json({ neighbors: [] }));
  await expect(getVillageNotebook()).rejects.toThrow("이웃 수첩을 읽을 수 없어요.");
  jest.mocked(apiFetch).mockResolvedValueOnce(json({}, false));
  await expect(getVillageNotebook()).rejects.toThrow("조회 실패");
});

test("우표 보상 수령은 POST이고 reward를 읽는다. 이미 받았으면 null이다", async () => {
  const reward = { activity: "villageStampCollection", earned: 50, balance: 250, dailyLimitReached: false };
  jest.mocked(apiFetch).mockResolvedValueOnce(json({ reward }));
  await expect(claimVillageStampReward()).resolves.toEqual(reward);
  expect(apiFetch).toHaveBeenCalledWith("/api/village/stamps/claim", { method: "POST" });
  jest.mocked(apiFetch).mockResolvedValueOnce(json({ reward: null }));
  await expect(claimVillageStampReward()).resolves.toBeNull();
  jest.mocked(apiFetch).mockResolvedValueOnce(json({}, false));
  await expect(claimVillageStampReward()).rejects.toThrow("조회 실패");
});

test("엽서 개봉 응답의 stampCollectionReward를 읽고, 옛 응답(필드 없음)은 null로 읽는다", async () => {
  const stamp = { activity: "villageStampCollection", earned: 50, balance: 160, dailyLimitReached: false };
  const first = { activity: "villagePostcard", earned: 5, balance: 160, dailyLimitReached: false };
  jest.mocked(apiFetch).mockResolvedValueOnce(json({ postcard: card, loopReward: first, stampCollectionReward: stamp }));
  const both = await openTodayVillagePostcard();
  expect(both.loopReward).toEqual(first);
  expect(both.stampCollectionReward).toEqual(stamp);
  jest.mocked(apiFetch).mockResolvedValueOnce(json({ postcard: card, loopReward: first }));
  expect((await openTodayVillagePostcard()).stampCollectionReward).toBeNull();
});

test("우표 완성 보상은 villageStampCollection이고 적립이 있을 때만 값이 있다", () => {
  const reward = { activity: "villageStampCollection" as const, earned: 50, balance: 160, dailyLimitReached: false };
  expect(readLoopPoints(reward)).toEqual(reward);
  expect(stampCollectionRewardOf(reward)).toEqual({ earned: 50, balance: 160 });
  expect(stampCollectionRewardOf({ ...reward, earned: 0 })).toBeNull();
  expect(stampCollectionRewardOf({ ...reward, activity: "villagePostcard" })).toBeNull();
  expect(stampCollectionRewardOf(null)).toBeNull();
});

test("우표 완성 단계(milestones)는 있으면 count 차례로 읽고 모양이 다른 단계는 버리며, 옛 서버 응답(필드 없음)에는 두지 않는다", () => {
  const items = [{ senderId: "milo", nameKo: "마일로", collected: true }];
  const read = readVillageNotebook({
    neighbors: [],
    stamps: {
      items, collectedCount: 7, totalCount: 9, completed: true, rewardPoints: 80, rewardClaimed: false,
      milestones: [
        { count: 9, rewardPoints: 80, reached: false, claimed: false },
        { count: 6, rewardPoints: 50, reached: true, claimed: true },
        { count: "x", rewardPoints: 10 }, null
      ]
    }
  });
  expect(read?.stamps.milestones).toEqual([
    { count: 6, rewardPoints: 50, reached: true, claimed: true },
    { count: 9, rewardPoints: 80, reached: false, claimed: false }
  ]);
  const legacy = readVillageNotebook({ neighbors: [], stamps: { items } });
  expect(legacy?.stamps).not.toHaveProperty("milestones");
  expect(legacy?.stamps).toMatchObject({ totalCount: 1, rewardPoints: 50, completed: false });
});

describe("이웃 수첩의 받은 애장품", () => {
  const keepsake = {
    key: "oliver-cloud-compass", nameKo: "올리버의 구름 나침반", nameEn: "Oliver's Cloud Compass",
    descriptionKo: "길을 잃지 않게 해 줘요.", receivedDate: "2026-12-06", futureFurnitureItemId: "cloudCompass"
  };

  test("keepsake를 안전하게 읽는다: 있으면 그대로, 없거나 깨졌으면 null이다", () => {
    const read = readVillageNotebook({
      stamps: { items: [] },
      neighbors: [
        { id: "oliver", nameKo: "올리버", keepsake },
        { id: "hazel", nameKo: "헤이즐", keepsake: null },
        { id: "milo", nameKo: "마일로" },
        { id: "luna", nameKo: "루나", keepsake: { key: "x" } },
        { id: "kyle", nameKo: "카일", keepsake: "가짜" },
        { id: "arthur", nameKo: "아서", keepsake: { key: "k", nameKo: "이름만 있음" } }
      ]
    });
    const [oliver, hazel, milo, luna, kyle, arthur] = read?.neighbors ?? [];
    expect(oliver.keepsake).toEqual(keepsake);
    expect(hazel.keepsake).toBeNull();
    expect(milo.keepsake).toBeNull();
    expect(luna.keepsake).toBeNull();
    expect(kyle.keepsake).toBeNull();
    expect(arthur.keepsake).toEqual({ key: "k", nameKo: "이름만 있음", nameEn: "", descriptionKo: "", receivedDate: "", futureFurnitureItemId: null });
  });
});

test("이웃 수첩의 relationshipTone은 reserved·distant만 읽고, 없거나 모르는 값이면 키를 두지 않는다", () => {
  const read = readVillageNotebook({
    neighbors: [
      { id: "oliver", nameKo: "올리버", relationshipTone: "reserved" },
      { id: "arthur", nameKo: "아서", relationshipTone: "distant" },
      { id: "hazel", nameKo: "헤이즐", relationshipTone: "icy" },
      { id: "leo", nameKo: "레오" }
    ],
    stamps: { items: [] }
  });
  const tones = Object.fromEntries((read?.neighbors ?? []).map((neighbor) => [neighbor.id, neighbor.relationshipTone]));
  expect(tones).toEqual({ oliver: "reserved", arthur: "distant", hazel: undefined, leo: undefined });
  expect(read?.neighbors.every((neighbor) => neighbor.id === "oliver" || neighbor.id === "arthur" ? "relationshipTone" in neighbor : !("relationshipTone" in neighbor))).toBe(true);
});
