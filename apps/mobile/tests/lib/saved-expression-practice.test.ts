import { apiFetch } from "@/lib/api/http";
import { currentHomeReadOwner, onHomeBalance, readForHome, setHomeReadUser } from "@/lib/api/home-read-cache";
import { deleteSavedExpression, getSavedExpressions, saveExpression, submitFeedback } from "@/lib/api/practice";
import { requestDiaryFeedback } from "@/lib/api/diary";
import { createNowInEnglishEntry } from "@/lib/api/now";
import { cachedExpressions, rememberPractice } from "@/lib/saved-expression-cache";
import { petSuggestion, practiceSuggestions, readSavedExpressionPractice } from "@/lib/saved-expression-practice";

jest.mock("@/lib/api/http", () => ({ apiFetch: jest.fn() }));
const fetchMock = jest.mocked(apiFetch);
const response = (value: unknown) => ({ ok: true, json: async () => value } as Response);
const first = { id: 1, expression: "keep in touch", sourceType: "NPC_MISSION" as const,
  saveCount: 1, createdAt: "", lastSavedAt: "" };
const practice = { expressions: [{ id: 1, expression: first.expression }],
  reward: { activity: "savedExpressionPractice" as const, earned: 5, balance: 215, dailyLimitReached: false } };

beforeEach(() => { fetchMock.mockReset(); setHomeReadUser(7); });
afterEach(() => setHomeReadUser(null));

test("목록·저장 응답에서 옛 서버와 잘못된 선택 필드를 같은 기본값으로 읽는다", async () => {
  fetchMock.mockResolvedValueOnce(response([first]))
    .mockResolvedValueOnce(response({ ...first, practiceCount: -1, lastPracticedAt: "invalid",
      lastPracticedSourceType: "FUTURE", lastPracticedSnippet: {} }));
  const [old] = await getSavedExpressions();
  expect(old).toEqual({ ...first, practiceCount: 0, lastPracticedAt: null, lastPracticedSourceType: null, lastPracticedSnippet: null });
  await expect(saveExpression(first)).resolves.toEqual(old);
  expect(cachedExpressions(currentHomeReadOwner())).toEqual([old]);
  fetchMock.mockResolvedValueOnce(response(null));
  await deleteSavedExpression(first.id);
  expect(cachedExpressions(currentHomeReadOwner())).toEqual([]);
});

test("미사용을 먼저, 사용한 표현은 가장 오래된 시각부터 두 개 고른다", () => {
  const recent = { ...first, id: 2, practiceCount: 1, lastPracticedAt: "2026-12-08T00:00:00Z" };
  const older = { ...recent, id: 3, lastPracticedAt: "2026-12-01T00:00:00Z" };
  expect(practiceSuggestions([recent, older, first])).toEqual([first, older]);
  expect(practiceSuggestions([recent, older])).toEqual([older, recent]);
});

test("잘못된 매칭은 버리고 유효한 표현은 답례 필드와 독립적으로 보존한다", () => {
  expect(readSavedExpressionPractice({ expressions: [null, { id: 0, expression: "bad" }] })).toBeUndefined();
  for (const reward of [null, { ...practice.reward, balance: NaN }, { ...practice.reward, activity: "unknown" }]) {
    expect(readSavedExpressionPractice({ expressions: [null, ...practice.expressions], reward })).toEqual({ expressions: practice.expressions });
  }
});

test("세 제출 API가 모두 매칭을 전달하고 홈 조회와 구독자에게 최종 잔액을 반영한다", async () => {
  const balance = jest.fn();
  const stop = onHomeBalance(balance);
  try {
    fetchMock.mockResolvedValueOnce(response([first]));
    await getSavedExpressions();
    fetchMock.mockResolvedValue(response({ savedExpressionPractice: practice, createdAt: "2026-12-08T00:00:00Z",
      dateKey: "2026-12-08", id: "now-1", text: "We keep in touch." }));
    const question = await submitFeedback({ promptId: "1", answer: "We keep in touch.", guestId: "test" });
    const diary = await requestDiaryFeedback("1", { bodyText: "We keep in touch.", attemptType: "INITIAL" });
    const now = await createNowInEnglishEntry({ id: "now-1", text: "We keep in touch." });
    for (const result of [question, diary, now]) expect(result?.savedExpressionPractice).toEqual(practice);
    expect(balance).toHaveBeenCalledTimes(3);
    expect(balance).toHaveBeenLastCalledWith(7, 215);
    const load = jest.fn();
    await expect(readForHome("loopPoints", load)).resolves.toEqual({ balance: 215 });
    expect(load).not.toHaveBeenCalled();
    expect(cachedExpressions(currentHomeReadOwner())[0].practiceCount).toBe(3);
  } finally { stop(); }
});

test("계정 전환 뒤 도착한 이전 계정 답례와 표현을 무시한다", async () => {
  const owner = currentHomeReadOwner();
  fetchMock.mockResolvedValueOnce(response([first]));
  await getSavedExpressions();
  setHomeReadUser(null);
  setHomeReadUser(8);
  const balance = jest.fn();
  const stop = onHomeBalance(balance);
  try {
    rememberPractice(owner, practice, "DIARY");
    expect(cachedExpressions(owner)).toEqual([]);
    expect(cachedExpressions(currentHomeReadOwner())).toEqual([]);
    expect(balance).not.toHaveBeenCalled();
  } finally { stop(); }
});

test("서울 자정부터 당일 서버 순위와 라룹이 후보를 쓰고, 매칭된 행만 즉시 숨긴다", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-09T15:00:00Z") });
  try {
    const plan = { planDate: "2026-12-10", nextReviewAt: "2026-12-10T11:00:00Z", practiceRank: null, petCandidate: false };
    fetchMock.mockResolvedValueOnce(response([
      { ...first, id: 3, review: plan },
      { ...first, id: 2, review: { ...plan, practiceRank: 2 } },
      { ...first, practiceCount: 5, review: { ...plan, practiceRank: 1, petCandidate: true } }
    ]));
    const rows = await getSavedExpressions();
    const owner = currentHomeReadOwner();
    expect(rows.map(item => item.id)).toEqual([3, 2, 1]);
    expect(practiceSuggestions(rows).map(item => item.id)).toEqual([1, 2]);
    expect(petSuggestion(rows)?.id).toBe(1);
    rememberPractice(owner, practice, "QUESTION");
    expect(cachedExpressions(owner)[2].review).toEqual(plan);
    expect(practiceSuggestions(cachedExpressions(owner)).map(item => item.id)).toEqual([2]);
    expect(petSuggestion(cachedExpressions(owner))).toBeUndefined();
    const unranked = rows.slice(0, 1);
    expect(practiceSuggestions(unranked)).toEqual([]);
    expect(petSuggestion(unranked)).toBeUndefined();
    jest.setSystemTime(new Date("2026-12-10T15:00:00Z"));
    expect(practiceSuggestions(rows).map(item => item.id)).toEqual([3, 2]);
    expect(petSuggestion(rows)?.id).toBe(3);
  } finally { jest.useRealTimers(); }
});

test.each([undefined, "broken", { planDate: "2026/12/10" }, { planDate: "2026-02-31" }, { planDate: "2026-12-10", practiceRank: 3 },
  { planDate: "2026-12-10", petCandidate: "true" }, { planDate: "2026-12-10", nextReviewAt: "1" }, { planDate: "2026-12-10", nextReviewAt: "invalid" }])(
  "누락되거나 잘못된 계획은 기존 추천을 쓴다 (%j)", async review => {
    fetchMock.mockResolvedValueOnce(response([{ ...first, review }]));
    const rows = await getSavedExpressions();
    expect(practiceSuggestions(rows, "2026-12-10")).toEqual(rows);
    expect(petSuggestion(rows, "2026-12-10")).toBe(rows[0]);
  });

test("재저장 단일 응답이 당일 목록에서 받은 슬롯을 지우지 않는다", async () => {
  const planDate = "2026-12-10";
  const nextReviewAt = "2026-12-15T00:00:00Z";
  fetchMock.mockResolvedValueOnce(response([{ ...first, review: { planDate, practiceRank: 2, petCandidate: true } }]))
    .mockResolvedValueOnce(response({ ...first, review: { planDate: null, nextReviewAt } }));
  await getSavedExpressions();
  expect((await saveExpression(first)).review?.planDate).toBeNull();
  expect(cachedExpressions(currentHomeReadOwner())[0].review).toEqual({ planDate, practiceRank: 2, petCandidate: true, nextReviewAt });
});
