import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLastDifficulty, saveLastDifficulty } from "@/lib/last-difficulty";
import { resolveLearningRoute, resolveQuestionList, resolveNotificationRoute } from "@/lib/notification-routes";

beforeEach(() => AsyncStorage.clear());
const list = (difficulty: string) => ({ pathname: "/practice/[difficulty]", params: { difficulty } });

test("기존 /now 알림 경로를 허용한다", () => {
  expect(resolveNotificationRoute("/now")).toBe("/now");
});

test.each([
  "/admin",
  "/diary",
  "/other",
  "https://example.test/now",
  "//example.test/now",
  "../",
  "/diary/../now",
  "/diary/%2e%2e/now",
  "/now?next=/admin",
  "/now?date=2026-02-29",
  "/now?date=2026-12-07&next=/admin",
  "/now?date=2026-12-07%2F..",
  "/now#section",
  "/now/",
  "now",
  "",
  "   ",
  null,
  undefined,
  1,
  false,
  ["/now"],
  { route: "/now" }
].map((raw) => [raw]))("차단 대상 %p에는 null을 반환한다", (raw) => {
  expect(resolveNotificationRoute(raw)).toBeNull();
});

test("회고 알림은 검증한 날짜만 /now에 전달한다", () => {
  expect(resolveNotificationRoute("/now?date=2028-02-29")).toEqual({ pathname: "/now", params: { date: "2028-02-29" } });
});

test("질문 탭은 현재 추천 질문의 작성 화면, 연속·복귀는 오늘 질문 목록을 연다", async () => {
  const featured = jest.fn().mockResolvedValue({ featured: { prompt: { id: "today" } }, difficulty: "A" });
  const draft = jest.fn();
  expect(await resolveLearningRoute("question", featured, draft)).toEqual({ pathname: "/practice/write", params: { difficulty: "A", promptId: "today" } });
  for (const kind of ["streak", "returning"]) expect(await resolveLearningRoute(kind, featured, draft)).toEqual(list("I"));
  expect(featured).toHaveBeenCalledWith("I");
  expect(await resolveLearningRoute("../admin", featured, draft)).toBeNull();
});
test("알림 탭은 마지막으로 고른 난이도의 질문을 연다", async () => {
  await saveLastDifficulty("B");
  const featured = jest.fn().mockResolvedValue({ featured: null, difficulty: "B" });
  const draft = jest.fn().mockResolvedValue(null);
  for (const kind of ["question", "streak", "returning", "draft"]) expect(await resolveLearningRoute(kind, featured, draft)).toEqual(list("B"));
  expect(featured).toHaveBeenCalledWith("B");
  expect(await resolveQuestionList()).toEqual(list("B"));
});
test("난이도가 아닌 값은 저장하지 않고, 깨진 저장값은 입문으로 읽는다", async () => {
  await saveLastDifficulty("C");
  await saveLastDifficulty("");
  await saveLastDifficulty("Z");
  expect(await getLastDifficulty()).toBe("C");
  await AsyncStorage.setItem("writeloop:last-difficulty:v1", "Z");
  expect(await getLastDifficulty()).toBe("I");
});
test.each(["answer", "rewrite", "feedback"])("초안 탭은 현재 %s 단계를 확인해 이어간다", async step => {
  const draft = jest.fn().mockResolvedValue({ step, difficulty: "I", promptId: "abc" });
  expect(await resolveLearningRoute("draft", jest.fn(), draft)).toEqual({
    pathname: step === "feedback" ? "/practice/feedback" : "/practice/write",
    params: { difficulty: "I", promptId: "abc", ...(step === "rewrite" && { mode: "rewrite", resume: "1" }) }
  });
});
