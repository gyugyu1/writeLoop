import {
  generateWeeklyLearningReport,
  getLearningReport,
  getWeeklyLearningReport,
  openWeeklyLearningReport
} from "@/lib/api";
import { apiFetch } from "@/lib/api/http";
import {
  describeAxisDeltaSummary,
  describeRateChange,
  errorRateToStabilityPct,
  formatReportRate,
  getLearningGroupColor,
  getLearningGroupLabel,
  LEARNING_GROUPS
} from "@/lib/learning-report";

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

it("4대 축 색상·우상향 안정 비율·단독 보기 변화 요약을 계산한다", () => {
  expect(LEARNING_GROUPS.map((group) => [group.key, group.label, group.color])).toEqual([
    ["GRAMMAR_ACCURACY", "문법 정확도", "#2E9E6B"],
    ["SENTENCE_STRUCTURE", "문장 구조", "#E05A47"],
    ["NATURAL_EXPRESSION", "자연스러운 표현", "#3B82F6"],
    ["CONTENT_DEVELOPMENT", "내용 전개", "#E59824"]
  ]);
  expect(getLearningGroupColor("GRAMMAR_ACCURACY")).toBe("#2E9E6B");
  expect(errorRateToStabilityPct(null)).toBeNull();
  expect(errorRateToStabilityPct(0.14)).toBe(86);
  expect(errorRateToStabilityPct(0)).toBe(100);
  expect(errorRateToStabilityPct(1)).toBe(0);
  expect(describeAxisDeltaSummary(null)).toBeNull();
  expect(describeAxisDeltaSummary(-10)).toBe("지난주보다 실수가 10%p 줄었어요");
  expect(describeAxisDeltaSummary(7.6)).toBe("지난주보다 실수가 8%p 늘었어요");
  expect(describeAxisDeltaSummary(0)).toBe("지난주와 비슷한 흐름이에요");
});
