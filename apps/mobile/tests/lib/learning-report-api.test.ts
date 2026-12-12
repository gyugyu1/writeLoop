import {
  generateWeeklyLearningReport,
  getLearningReport,
  getWeeklyLearningReport,
  openWeeklyLearningReport
} from "@/lib/api";
import { apiFetch } from "@/lib/api/http";
import {
  computeGrowthAxisFloor,
  describeAxisDeltaSummary,
  describeRateChange,
  describeStabilityChange,
  describeWeeklyReportArchive,
  errorRateToStabilityPct,
  formatGrowthDelta,
  formatReportRate,
  getLearningGroupColor,
  getLearningGroupLabel,
  LEARNING_GROUPS,
  pickLatestWeeklyReport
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

it("실시간과 주간 응답에서 누락되거나 null인 최근 예시를 빈 배열로 바꾼다", async () => {
  const example = {
    source: "QUESTION", before: "I see bird.", after: "I see a bird.", reason: "처음 소개해요.", observedDate: null
  };
  const weaknesses = [{ tag: "ARTICLE" }, { tag: "VERB_TENSE", recentExamples: null }, {
    tag: "NOUN_NUMBER", recentExamples: [example]
  }];
  const normalized = [
    { tag: "ARTICLE", recentExamples: [] },
    { tag: "VERB_TENSE", recentExamples: [] },
    { tag: "NOUN_NUMBER", recentExamples: [example] }
  ];

  respondWith(200, { weaknesses });
  expect((await getLearningReport()).weaknesses).toEqual(normalized);

  for (const request of [getWeeklyLearningReport, generateWeeklyLearningReport, openWeeklyLearningReport]) {
    respondWith(200, { metrics: { weaknesses } });
    expect((await request("2026-11-02")).metrics.weaknesses).toEqual(normalized);
  }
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

it("4대 축 색상·점 모양·우상향 안정 비율·단독 보기 변화 요약을 계산한다", () => {
  expect(LEARNING_GROUPS.map((group) => [group.key, group.label, group.color, group.marker])).toEqual([
    ["GRAMMAR_ACCURACY", "문법 정확도", "#2F5E8E", "circle"],
    ["SENTENCE_STRUCTURE", "문장 구조", "#8A3B6B", "square"],
    ["NATURAL_EXPRESSION", "자연스러운 표현", "#4F7A2E", "diamond"],
    ["CONTENT_DEVELOPMENT", "내용 전개", "#A8740F", "ring"]
  ]);
  expect(getLearningGroupColor("GRAMMAR_ACCURACY")).toBe("#2F5E8E");
  expect(errorRateToStabilityPct(null)).toBeNull();
  expect(errorRateToStabilityPct(0.14)).toBe(86);
  expect(errorRateToStabilityPct(0)).toBe(100);
  expect(errorRateToStabilityPct(1)).toBe(0);
  expect(describeAxisDeltaSummary(null)).toBeNull();
  expect(describeAxisDeltaSummary(-10)).toBe("지난주보다 실수가 10%p 줄었어요");
  expect(describeAxisDeltaSummary(7.6)).toBe("지난주보다 실수가 8%p 늘었어요");
  expect(describeAxisDeltaSummary(0)).toBe("지난주와 비슷한 흐름이에요");
  expect(describeStabilityChange(null)).toBeNull();
  expect(describeStabilityChange(-25)).toBe("지난주보다 25%p 올랐어요");
  expect(describeStabilityChange(8)).toBe("지난주보다 8%p 내려갔어요");
  expect(describeStabilityChange(0)).toBe("지난주와 비슷해요");
  expect(computeGrowthAxisFloor([])).toBe(0);
  expect(computeGrowthAxisFloor([52, 86])).toBe(40);
  expect(computeGrowthAxisFloor([5, 100])).toBe(0);
  expect(computeGrowthAxisFloor([95, 100])).toBe(60);
  expect(formatGrowthDelta([75])).toBeNull();
  expect(formatGrowthDelta([76, 86])).toBe("+10%p");
  expect(formatGrowthDelta([60, 52])).toBe("-8%p");
  expect(formatGrowthDelta([75, 75])).toBe("±0%p");
});

it("주간 리포트 자동 열기 대상과 머리 요약을 계산한다", () => {
  expect(pickLatestWeeklyReport([])).toBeNull();
  expect(
    pickLatestWeeklyReport([
      { weekStartDate: "2026-10-26", opened: false },
      { weekStartDate: "2026-11-02", opened: true },
      { weekStartDate: "2026-11-09", opened: false }
    ])
  ).toEqual({ weekStartDate: "2026-11-09", opened: false });
  expect(
    pickLatestWeeklyReport([
      { weekStartDate: "2026-10-26", opened: true },
      { weekStartDate: "2026-11-02", opened: true }
    ])
  ).toEqual({ weekStartDate: "2026-11-02", opened: true });

  expect(describeWeeklyReportArchive([])).toBeNull();
  expect(describeWeeklyReportArchive([{ opened: false }, { opened: true }])).toBe("새 리포트 1개");
  expect(describeWeeklyReportArchive([{ opened: true }, { opened: true }])).toBe("보관된 리포트 2개");
});
