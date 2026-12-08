import { apiFetch } from "@/lib/api/http";
import { getTodayLaroopDialogue } from "@/lib/api/village";
import { readDialoguePack } from "@/lib/laroop-dialogue";
import { PetDialogue, PetReactions, scoutKey, type PetContext } from "@/lib/lobby3d/pet-dialogue";

jest.mock("@/lib/api/http", () => ({ ...jest.requireActual("@/lib/api/http"), apiFetch: jest.fn() }));

const date = "2026-12-05";
const row = { id: "daily-1", role: "scanner", category: "neighbor", triggerKey: "near_hazel", messageKo: "온실에 왔네.",
  expression: "Green thumb", meaningKo: "원예 솜씨", exampleEn: "She has a green thumb.", priority: 10, version: 1 };
const c: PetContext = { today: date, area: "village", status: null, postcard: "opened", furniture: 7,
  data: { pack: null, recordsDate: date, missions: {} }, balance: 100, hour: 13, weather: null };

test("POST의 확장 필드를 무시하고 역할·카테고리·트리거가 서로 맞는 줄만 받는다", async () => {
  const payload = { date, future: true, dailyPack: [null, { ...row, category: "future" }, { ...row, role: "slang" },
    { ...row, triggerKey: "near_new" }, { ...row, expression: {} }, { ...row, extra: true }], commonPool: {} };
  jest.mocked(apiFetch).mockResolvedValue({ ok: true, json: async () => payload } as Response);
  await expect(getTodayLaroopDialogue()).resolves.toEqual({ date, dailyPack: [row], commonPool: [] });
  expect(apiFetch).toHaveBeenCalledWith("/api/village/laroop/dialogue/today", { method: "POST" });
  expect(readDialoguePack(null)).toBeNull();
});

test("대상 이웃의 타깃 표현과 쓰기 버튼을 유지하며 오늘 개인화 다음 공통 변형을 차례대로 스캔한다", () => {
  const data = { recordsDate: date, pack: readDialoguePack({ date, dailyPack: [row],
    commonPool: ["첫째", "둘째"].map(messageKo => ({ ...row, messageKo })) }),
    missions: { hazel: { missionDate: date, status: "ACTIVE" as const, targetExpressions: ["potting soil"] } } };
  const dialogue = new PetDialogue();
  for (const msg of ["온실에 왔네.", "첫째", "둘째", "온실에 왔네."]) {
    const said = dialogue.scan({ ...c, data }, "hazel");
    expect(said.line).toBe(msg + "\nGreen thumb\n쉿, 오늘은 “potting soil” 써 봐.");
    expect(said.button?.kind).toBe("question");
  }
  expect(dialogue.scan({ ...c, data }, "chloe").line).not.toContain("potting soil");
  const tomorrow = dialogue.scan({ ...c, data, today: "2026-12-06" }, "hazel");
  expect(tomorrow.line).not.toContain(row.messageKo);
  expect(tomorrow.line).not.toContain("potting soil");
});

test("확인한 엽서·미션·잔액 순으로 스카우트하며 같은 상태로 재진입해도 반복하지 않는다", () => {
  const d = new PetDialogue();
  expect(d.scout({ ...c, postcard: null })).toBeNull();
  expect(d.scout({ ...c, postcard: "unopened" })?.button?.kind).toBe("postcard");
  expect(d.scout({ ...c, area: "room" })).toBeNull();
  expect(d.scout({ ...c, postcard: "unopened" })).toBeNull();
  expect(d.scout(c)?.key).toBe("mission_oliver");
  expect(scoutKey({ ...c, data: undefined })).toBeNull();
  const done = { missionDate: date, status: "CLEARED" as const };
  const data = { pack: null, recordsDate: date, missions: { oliver: done } };
  expect(d.scout({ ...c, data })?.key).toBe("mission_hazel");
  // 주민 다섯(2026-12-05 마일로·루나·카일 추가)이 차례로 안내되고, 모두 끝나야 잔액 안내로 넘어간다
  const two = { ...data, missions: { oliver: done, hazel: done } };
  expect(d.scout({ ...c, data: two })?.key).toBe("mission_milo");
  expect(d.scout({ ...c, data: { ...data, missions: { ...two.missions, milo: done } } })?.key).toBe("mission_luna");
  expect(d.scout({ ...c, data: { ...data, missions: { ...two.missions, milo: done, luna: done } } })?.key).toBe("mission_kyle");
  const both = { ...data, missions: { oliver: done, hazel: done, milo: done, luna: done, kyle: done } };
  expect(scoutKey({ ...c, data: both, balance: null })).toBeNull();
  expect(d.scout({ ...c, data: both })?.key).toBe("loops_plentiful");
});

test("마을에서만 가끔 저장 표현을 귀띔하고 같은 산책에서는 반복하지 않는다", () => {
  const random = jest.spyOn(Math, "random").mockReturnValue(0.1);
  try {
    const dialogue = new PetDialogue();
    const data = { pack: null, recordsDate: null, missions: {}, unusedExpression: () => "keep in touch" };
    const context = { ...c, data };
    expect(dialogue.scout({ ...context, area: "room" })).toBeNull();
    expect(dialogue.scout(context)?.line).toContain("keep in touch");
    expect(dialogue.scout(context)).toBeNull();
    random.mockReturnValue(0.9);
    expect(new PetDialogue().scout(context)).toBeNull();
    expect(new PetDialogue().scout({ ...context, data: undefined })).toBeNull();
  } finally { random.mockRestore(); }
});

function simulate(area: PetContext["area"], end: number, opts: {
  hour?: number; weather?: PetContext["weather"]; quietUntil?: number; blocked?: boolean; circle?: boolean
} = {}) {
  const reactions = new PetReactions();
  const hits: [number, string][] = [];
  for (let at = 0; at <= end; at += 500) {
    const angle = at / 1000;
    const key = reactions.sample({ ...c, area, hour: opts.hour ?? 12, weather: opts.weather ?? null },
      { x: opts.circle ? Math.sin(angle) : 0, z: opts.circle ? Math.cos(angle) : 0, at, blockedAt: opts.blocked ? at : -Infinity },
      Boolean(opts.circle || opts.blocked), at >= (opts.quietUntil ?? 0));
    if (key) hits.push([at, key]);
  }
  return hits;
}
test("제자리 12초·상점 20초를 기다리고, NPC가 말하는 동안 양보한다", () => {
  expect(simulate("room", 21_000)).toEqual([[12_000, "idle_still"]]);
  expect(simulate("shop", 21_000)).toEqual([[20_000, "shop_linger"]]);
  expect(simulate("shop", 31_000, { quietUntil: 30_000 })).toEqual([[30_000, "shop_linger"]]);
});

test("야외 비·눈, 심야 경계, 원형 궤적과 충돌에서 드문 리액션이 나오며 두 리액션 사이는 50초 이상이다", () => {
  const random = jest.spyOn(Math, "random").mockReturnValue(0);
  try {
    expect(simulate("room", 8000, { hour: 23 })[0]?.[1]).toBe("late_night");
    expect(simulate("room", 8000, { hour: 4 })[0]?.[1]).toBe("late_night");
    expect(simulate("room", 8000, { hour: 5 })).toEqual([]);
    for (const weather of ["rain", "snow"] as const) {
      const hits = simulate("village", 80_000, { weather });
      expect(hits[0][1]).toBe(weather);
      expect(hits[1][0] - hits[0][0]).toBeGreaterThanOrEqual(45_000);
    }
    expect(simulate("room", 10_000, { circle: true })[0]?.[1]).toBe("walking_circles");
    expect(simulate("room", 10_000, { blocked: true })[0]?.[1]).toBe("wall_blocked");
  } finally {
    random.mockRestore();
  }
});
