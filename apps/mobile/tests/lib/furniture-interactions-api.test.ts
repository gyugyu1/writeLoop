// 오늘의 가구 버프 API: 경로·본문, 응답 읽기(모양이 틀리면 던진다), 서버 오류 코드 보존.
import { ApiError } from "@/lib/api";
import { getFurnitureBuffsToday, interactWithFurniture, readFurnitureBuffsToday, readFurnitureInteractionResult } from "@/lib/api/furniture-interactions";
import { apiFetch } from "@/lib/api/http";

jest.mock("@/lib/api/http", () => ({
  apiFetch: jest.fn(),
  parseApiError: jest.fn(async (response: { status: number; body?: { code?: string; message?: string } }, fallback: string) =>
    Object.assign(new Error(response.body?.message ?? fallback), { status: response.status, code: response.body?.code }))
}));

const none = (category: string, buffLabel: string, targetActivityLabel: string) => ({
  category, status: "NONE", furnitureType: null, furnitureItemId: null, bonusAmount: 0, buffLabel, targetActivityLabel, activatedAt: null, consumedAt: null
});
const bed = { category: "BED", status: "ACTIVE", furnitureType: "walnutBed", furnitureItemId: "walnutBed-1", bonusAmount: 20, buffLabel: "꿀잠 버프", targetActivityLabel: "질문 답변", activatedAt: "2026-12-06T03:00:00Z", consumedAt: null };
const todayBuffs = [bed, none("DESK", "집중 버프", "일기 첫 피드백"), none("LIGHT", "아늑한 불빛 버프", "지금 영어로"), none("PLANT", "싱그러운 돌봄 버프", "NPC 활동")];
const ok = (value: unknown, status = 200) => ({ ok: true, status, json: async () => value }) as Response;
const fail = (status: number, body: { code?: string; message?: string }) => ({ ok: false, status, body, json: async () => body }) as unknown as Response;

beforeEach(() => jest.mocked(apiFetch).mockReset());

test("오늘 상태는 GET으로 읽고 BED·DESK·LIGHT·PLANT 네 항목을 돌려준다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(ok({ buffDate: "2026-12-06", todayBuffs }));
  const today = await getFurnitureBuffsToday();
  expect(apiFetch).toHaveBeenCalledWith("/api/room/furniture-interactions/today");
  expect(today.buffDate).toBe("2026-12-06");
  expect(today.todayBuffs.map((buff) => buff.category)).toEqual(["BED", "DESK", "LIGHT", "PLANT"]);
  expect(today.todayBuffs[0]).toMatchObject({ status: "ACTIVE", furnitureType: "walnutBed", bonusAmount: 20, buffLabel: "꿀잠 버프" });
  expect(today.todayBuffs[1]).toMatchObject({ status: "NONE", furnitureType: null, furnitureItemId: null, bonusAmount: 0, activatedAt: null });
});

test("순서가 뒤섞여 와도 네 카테고리 순서로 읽고, 모르는 카테고리는 건너뛴다", () => {
  const read = readFurnitureBuffsToday({ buffDate: "2026-12-06", todayBuffs: [todayBuffs[3], { ...todayBuffs[1], category: "WALL" }, todayBuffs[0], todayBuffs[2]] });
  expect(read?.todayBuffs.map((buff) => buff.category)).toEqual(["BED", "LIGHT", "PLANT"]);
});

test("상태·보너스·날짜가 맞지 않으면 읽지 않는다", () => {
  expect(readFurnitureBuffsToday({ buffDate: "2026-12-06", todayBuffs: [] })).toBeNull();
  expect(readFurnitureBuffsToday({ todayBuffs })).toBeNull();
  expect(readFurnitureBuffsToday({ buffDate: "2026-12-06", todayBuffs: [{ ...bed, status: "BROKEN" }] })).toBeNull();
  expect(readFurnitureBuffsToday({ buffDate: "2026-12-06", todayBuffs: [{ ...bed, bonusAmount: -1 }] })).toBeNull();
  expect(readFurnitureBuffsToday("nope")).toBeNull();
});

test("오늘 상태 응답이 비정상이면 던진다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(ok({ buffDate: "2026-12-06" }));
  await expect(getFurnitureBuffsToday()).rejects.toThrow("읽을 수 없어요");
  jest.mocked(apiFetch).mockResolvedValueOnce(fail(401, { code: "LOGIN_REQUIRED" }));
  await expect(getFurnitureBuffsToday()).rejects.toMatchObject({ status: 401, code: "LOGIN_REQUIRED" });
});

test("상호작용은 itemId·furnitureType만 POST로 보내고 결과·오늘 상태를 읽는다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(ok({ outcome: "UPGRADED", previousBonusAmount: 15, buff: bed, buffDate: "2026-12-06", todayBuffs }));
  const result = await interactWithFurniture({ itemId: "walnutBed-1", furnitureType: "walnutBed" });
  expect(apiFetch).toHaveBeenCalledWith("/api/room/furniture-interactions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ itemId: "walnutBed-1", furnitureType: "walnutBed" })
  });
  expect(result).toMatchObject({ outcome: "UPGRADED", previousBonusAmount: 15, buffDate: "2026-12-06" });
  expect(result.buff.bonusAmount).toBe(20);
  expect(result.todayBuffs).toHaveLength(4);
});

test("UPGRADED가 아니면 previousBonusAmount는 없다", () => {
  const read = readFurnitureInteractionResult({ outcome: "ACTIVATED", buff: bed, buffDate: "2026-12-06", todayBuffs });
  expect(read).not.toBeNull();
  expect(read && "previousBonusAmount" in read).toBe(false);
});

test("모르는 outcome이나 buff가 없는 응답은 읽지 않는다", () => {
  expect(readFurnitureInteractionResult({ outcome: "SOMETHING", buff: bed, buffDate: "2026-12-06", todayBuffs })).toBeNull();
  expect(readFurnitureInteractionResult({ outcome: "ACTIVATED", buffDate: "2026-12-06", todayBuffs })).toBeNull();
});

test("서버 오류 코드(보관함·방에 없음·미보유)를 ApiError 코드로 그대로 던진다", async () => {
  for (const code of ["FURNITURE_IN_STORAGE", "FURNITURE_NOT_IN_ROOM", "FURNITURE_NOT_OWNED"]) {
    jest.mocked(apiFetch).mockResolvedValueOnce(fail(409, { code, message: "안내" }));
    const error: ApiError = await interactWithFurniture({ itemId: "bed-1", furnitureType: "bed" }).then(() => null as never, (cause) => cause);
    expect(error).toMatchObject({ status: 409, code });
  }
});

test("결과 응답이 비정상이면 던진다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(ok({ outcome: "ACTIVATED" }));
  await expect(interactWithFurniture({ itemId: "bed-1", furnitureType: "bed" })).rejects.toThrow("읽을 수 없어요");
});
