import {
  generateWeeklyLearningReport,
  getLearningReport,
  getWeeklyLearningReport,
  openWeeklyLearningReport
} from "@/lib/api";
import { apiFetch } from "@/lib/api/http";
import { describeRateChange, formatReportRate, getLearningGroupLabel } from "@/lib/learning-report";

jest.mock("@/lib/api/http", () => ({ ...jest.requireActual("@/lib/api/http"), apiFetch: jest.fn() }));

function respondWith(status: number, body: unknown) {
  jest.mocked(apiFetch).mockResolvedValueOnce({ ok: status < 400, status, json: async () => body } as Response);
}

beforeEach(() => jest.mocked(apiFetch).mockReset());

it("백엔드 학습 리포트 경로와 메서드를 그대로 부른다", async () => {
  for (let index = 0; index < 4; index += 1) respondWith(200, {});

  await getLearningReport();
  await generateWeeklyLearningReport("2026-11-02");
  await getWeeklyLearningReport("2026-11-02");
  await openWeeklyLearningReport("2026-11-02");

  expect(jest.mocked(apiFetch).mock.calls).toEqual([
    ["/api/learning/report", { method: "GET" }],
    ["/api/learning/reports/weekly/2026-11-02/generate", { method: "POST" }],
    ["/api/learning/reports/weekly/2026-11-02", { method: "GET" }],
    ["/api/learning/reports/weekly/2026-11-02/open", { method: "POST" }]
  ]);
});

it.each([
  [401, undefined],
  [409, "WEEKLY_REPORT_INSUFFICIENT_ACTIVITY"],
  [409, "WEEKLY_REPORT_OUTSIDE_WINDOW"]
])("실패 응답의 상태(%p)와 코드(%p)를 오류에 담는다", async (status, code) => {
  respondWith(status, { code, message: "안내" });

  await expect(generateWeeklyLearningReport("2026-11-02")).rejects.toMatchObject({ status, code, message: "안내" });
});

it("분모가 없는 비율은 대시로 두고 변화 문장을 만들지 않는다. 내부 축 코드는 내보내지 않는다", () => {
  expect(formatReportRate(null)).toBe("-");
  expect(describeRateChange(null)).toBeNull();
  expect(describeRateChange(-12.4)).toBe("지난주보다 12%p 줄었어요");
  expect(describeRateChange(0.2)).toBe("지난주와 비슷해요");
  expect(getLearningGroupLabel("NEW_GROUP")).toBe("그 밖의 습관");
});
