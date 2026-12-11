// 학습 리포트 API의 주소·메서드·쿠키와 에러 코드 전달.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  generateWeeklyLearningReport,
  getLearningReport,
  getWeeklyLearningReport,
  openWeeklyLearningReport
} from "../../lib/api";

function stubFetch(body: unknown, status = 200) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("학습 리포트 API", () => {
  it("네 엔드포인트를 쿠키와 함께 부른다", async () => {
    const fetchMock = stubFetch({ metrics: {}, summary: {}, weeklyStatus: {} });

    await getLearningReport();
    await generateWeeklyLearningReport("2026-11-30");
    await getWeeklyLearningReport("2026-11-30");
    await openWeeklyLearningReport("2026-11-30");

    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([url, init]) => [new URL(url).pathname, init.method ?? "GET", init.credentials])).toEqual([
      ["/api/learning/report", "GET", "include"],
      ["/api/learning/reports/weekly/2026-11-30/generate", "POST", "include"],
      ["/api/learning/reports/weekly/2026-11-30", "GET", "include"],
      ["/api/learning/reports/weekly/2026-11-30/open", "POST", "include"]
    ]);
  });

  it("빠진 목록은 빈 목록으로 채운다", async () => {
    stubFetch({ summary: {}, weeklyStatus: {} });

    const report = await getLearningReport();

    expect(report.weeklyReports).toEqual([]);
    expect(report.summary.currentWeekActivities).toEqual({ activities: [], totalCount: 0 });
  });

  it("409 코드와 401 상태를 ApiError로 넘긴다", async () => {
    stubFetch({ code: "WEEKLY_REPORT_OUTSIDE_WINDOW", message: "직전 완료 주만 발행할 수 있어요." }, 409);
    await expect(generateWeeklyLearningReport("2026-11-23")).rejects.toMatchObject({
      status: 409,
      code: "WEEKLY_REPORT_OUTSIDE_WINDOW"
    });

    stubFetch({ error: "Unauthorized" }, 401);
    await expect(getLearningReport()).rejects.toMatchObject({ status: 401 });
  });

  it("뼈대가 없는 응답은 오류로 본다", async () => {
    stubFetch({});

    await expect(getLearningReport()).rejects.toMatchObject({ code: "LEARNING_REPORT_INVALID_RESPONSE" });
  });
});
