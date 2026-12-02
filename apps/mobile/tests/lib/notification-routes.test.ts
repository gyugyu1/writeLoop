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
