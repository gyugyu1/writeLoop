import { resolveNotificationRoute } from "@/lib/notification-routes";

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
