import { resolveNotificationRoute } from "@/lib/notification-routes";

test.each([
  "/",
  "/now",
  "/diary",
  "/diary/write",
  "/records",
  "/me",
  "/practice/easy",
  "/practice/medium",
  "/practice/hard"
])("허용 경로 %s를 반환한다", (route) => {
  expect(resolveNotificationRoute(route)).toBe(route);
});

test("앞뒤 공백을 제거해 허용 경로를 반환한다", () => {
  expect(resolveNotificationRoute("  /diary/write  ")).toBe("/diary/write");
});

test.each([
  "/admin",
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
