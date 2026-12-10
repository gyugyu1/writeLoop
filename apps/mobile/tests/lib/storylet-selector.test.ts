import { hashSeed } from "@/lib/lobby3d/village-roaming-schedule";
import { select, type Candidate, type StoryletFacts } from "@/lib/storylet-selector";

const fallback = { id: "neutral", payload: "neutral" };
const candidate = (id: string, when?: Candidate<string>["when"]) => ({ id, payload: id, when });
const a = candidate("a"), b = candidate("b");

test.each([
  ["v", 1, "a", "b", 291955177, 241622320, "b"],
  ["v", 3, "sun", "moon", 2059644902, 3415363273, "sun"],
  ["마을", 7, "🌙", "달", 4137430395, 3388579792, "달"],
  ["v", 1, "hxdr5m", "1bbat3g", 607646310, 607646310, "1bbat3g"]
] as const)("교차 언어 벡터 %s|%i|{%s,%s}", (seed, eventNo, x, y, hx, hy, expected) => {
  expect([x, y].map(id => hashSeed(`${seed}|${eventNo}|${id}`))).toEqual([hx, hy]);
  for (const ids of [[x, y], [y, x]]) {
    expect(select({}, ids.map(id => candidate(id)), fallback, new Map(), seed, eventNo)).toEqual({
      id: expected, payload: expected, specificity: 0, usedFallback: false
    });
  }
});

test("빈 풀, 미확인 조건, 모두 쿨다운이면 즉시 중립 폴백이며 이력을 소비하지 않는다", () => {
  const history = new Map([["a", 2], ["b", 3], ["neutral", 1]]);
  for (const pool of [[], [candidate("x", { weather: ["clear"] }), candidate("y", { excludedFlags: ["away"] })],
    [{ ...a, cooldownEvents: 2 }, b]]) {
    expect(select({ weather: null }, pool, fallback, history, "v", 4)).toEqual({ ...fallback, specificity: 0, usedFallback: true });
  }
  expect([...history]).toEqual([["a", 2], ["b", 3], ["neutral", 1]]);
});

test("목록은 OR, 필드는 AND, 우정 양끝과 중복 목록·범위는 필드당 한 점", () => {
  const when = { timeSlots: ["day", "night"], phases: ["day"], weather: ["clear"], locations: ["village"],
    zones: ["park"], placeTags: ["tree", "bench"], activities: ["sit"], moods: [-1, 0], tones: ["reserved"],
    minFriendship: 2, maxFriendship: 5, requiredFlags: ["met", "met", "open"], excludedFlags: ["away", "busy"] };
  const facts = { timeSlot: "day", phase: "day", weather: "clear", location: "village", zone: "park",
    placeTags: ["bench", "fountain"], activity: "sit", mood: 0, tone: "reserved", friendship: 2,
    flags: { met: true, open: true, away: false, busy: false } };
  const pick = (f: StoryletFacts) => select(f, [a, candidate("specific", when)], fallback, new Map(), "v", 3);
  expect(pick(facts).specificity).toBe(12);
  expect(pick({ ...facts, friendship: 5 }).id).toBe("specific");
  for (const friendship of [1, 6, null, undefined]) expect(pick({ ...facts, friendship }).id).toBe("a");
  for (const key of Object.keys(facts)) expect(pick({ ...facts, [key]: undefined }).id).toBe("a");
  for (const [key, value] of Object.entries(facts.flags)) {
    for (const invalid of [undefined, null, !value]) expect(pick({ ...facts, flags: { ...facts.flags, [key]: invalid } }).id).toBe("a");
  }
});

test("구체성 다음 미사용, 그 다음 실제 표시가 오래된 후보를 고른다", () => {
  const seen = new Map([["a", 1], ["b", 4]]);
  const pick = (pool: Candidate<string>[]) => select({}, pool, fallback, seen, "v", 10).id;
  expect(pick([a, b, candidate("c")])).toBe("c");
  expect(pick([b, a])).toBe("a");
  expect(select({ friendship: 2 }, [candidate("b", { minFriendship: 2 }), a], fallback, seen, "v", 10).id).toBe("b");
});
