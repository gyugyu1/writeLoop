// 4색 멀티라인 성장 그래프: 범례 칩 = 필터(단독 보기 토글), Y축 자동 하한, 변화량, 축별 점 모양, 1주 안내, 스크린리더 요약,
// 5편 미만 예시 미리보기(점선·범례·1주~4주)와 5칸 도장 진행도, 다시 쓰기 자력 해결 막대.
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { LearningGrowthChart } from "@/components/records/learning-growth-chart";
import { AnalysisProgress, RewriteSummary } from "@/components/records/records-report-sections";
import type { LearningGroupTrend, LearningImprovement, LearningWeakness } from "@/lib/types";
import { chartColors, colors, CONTROL_MAX_FONT_SCALE } from "@/theme/loop-card";

const WEEKS = ["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"] as const;

const sampleTrends: LearningGroupTrend[] = [
  {
    group: "GRAMMAR_ACCURACY",
    weeks: [
      { weekStartDate: WEEKS[0], exposureCount: 5, errorCount: 2, errorRate: 0.4, deltaPct: null },
      { weekStartDate: WEEKS[1], exposureCount: 4, errorCount: 1, errorRate: 0.25, deltaPct: -15 },
      { weekStartDate: WEEKS[2], exposureCount: 5, errorCount: 1, errorRate: 0.24, deltaPct: -1 },
      { weekStartDate: WEEKS[3], exposureCount: 7, errorCount: 1, errorRate: 0.14, deltaPct: -10 }
    ]
  },
  {
    group: "SENTENCE_STRUCTURE",
    weeks: [
      { weekStartDate: WEEKS[0], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
      { weekStartDate: WEEKS[1], exposureCount: 5, errorCount: 2, errorRate: 0.4, deltaPct: null },
      { weekStartDate: WEEKS[2], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
      { weekStartDate: WEEKS[3], exposureCount: 5, errorCount: 2, errorRate: 0.48, deltaPct: 8 }
    ]
  },
  {
    group: "NATURAL_EXPRESSION",
    weeks: [
      { weekStartDate: WEEKS[0], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
      { weekStartDate: WEEKS[1], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
      { weekStartDate: WEEKS[2], exposureCount: 4, errorCount: 1, errorRate: 0.25, deltaPct: null },
      { weekStartDate: WEEKS[3], exposureCount: 4, errorCount: 1, errorRate: 0.25, deltaPct: 0 }
    ]
  },
  {
    group: "CONTENT_DEVELOPMENT",
    weeks: [
      { weekStartDate: WEEKS[0], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
      { weekStartDate: WEEKS[1], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
      { weekStartDate: WEEKS[2], exposureCount: 4, errorCount: 1, errorRate: 0.25, deltaPct: null },
      { weekStartDate: WEEKS[3], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null }
    ]
  }
];

const sampleWeaknesses: LearningWeakness[] = [
  {
    tag: "ARTICLE",
    group: "GRAMMAR_ACCURACY",
    displayLabel: "a·an·the 골라 쓰기",
    errorCount: 3,
    errorRate: 0.4,
    latestSuggestion: "a quiet cafe"
  },
  {
    tag: "WORD_CHOICE",
    group: "NATURAL_EXPRESSION",
    displayLabel: "자연스러운 단어 고르기",
    errorCount: 2,
    errorRate: 0.3,
    latestSuggestion: "take a break"
  }
];

const sampleImprovements: LearningImprovement[] = [
  {
    tag: "PREPOSITION",
    group: "GRAMMAR_ACCURACY",
    displayLabel: "시간·장소에 맞는 짧은 말 쓰기",
    previousErrorRate: 0.5,
    currentErrorRate: 0.2,
    deltaPct: -30
  }
];

async function renderChart(trends: LearningGroupTrend[] = sampleTrends) {
  await render(
    <LearningGrowthChart
      trends={trends}
      weaknesses={sampleWeaknesses}
      improvements={sampleImprovements}
      currentWeekStartDate={WEEKS[3]}
    />
  );
}

const legend = (key: string) => screen.getByTestId(`growth-legend-${key}`);
const styleOf = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style);

describe("LearningGrowthChart", () => {
  it("일간·월간 전환 시 실제 날짜, 축 내역, 변화 기준과 단일 기록 안내를 함께 바꾼다", async () => {
    const point = (periodStartDate: string, recorded: boolean) => ({
      periodStartDate, exposureCount: recorded ? 4 : 0, errorCount: recorded ? 3 : 0,
      errorRate: recorded ? 0.75 : null, deltaPct: null
    });
    const group = "GRAMMAR_ACCURACY";
    await render(<LearningGrowthChart trends={sampleTrends} currentDate="2026-12-11"
      dailyTrends={[{group, points: Array.from({length: 7}, (_, i) => point(`2026-12-${String(i + 5).padStart(2, "0")}`, i === 5)).reverse()}]}
      monthlyTrends={[{group, points: [point("2026-11-01", false),
        { ...point("2026-12-01", true), exposureCount: 6, errorCount: 1, errorRate: 1 / 6 }]}]}
      weaknesses={[]} improvements={[]} />);
    expect(within(legend(group)).getByText("86%")).toBeOnTheScreen();
    await fireEvent.press(legend(group));
    const daily = screen.getByTestId("growth-period-daily");
    await fireEvent.press(daily);
    expect(daily.props.accessibilityState).toEqual({ selected: true });
    expect(within(daily).getByText("일간").props.maxFontSizeMultiplier).toBe(CONTROL_MAX_FONT_SCALE);
    expect(within(legend(group)).getByText("25%")).toHaveStyle({ color: chartColors.grammarInk });
    expect(legend(group).props.accessibilityState).toEqual({ selected: true });
    expect(legend(group).props.accessibilityLabel).toBe("문법 정확도, 25%");
    expect(within(legend("NATURAL_EXPRESSION")).getByText("–")).toBeOnTheScreen();
    expect(legend("NATURAL_EXPRESSION").props.accessibilityLabel).toBe("자연스러운 표현, 기록 없음");
    expect(screen.getByText("내일 쓰면 선이 이어져요")).toBeOnTheScreen();
    expect(screen.getByText("아직 어제와 비교할 기록이 없어요")).toBeOnTheScreen();
    expect(screen.getAllByText("오늘")).toHaveLength(2);
    expect(screen.getAllByText("12/5")).toHaveLength(2);
    expect(screen.getAllByText("기록 없음")).toHaveLength(6);
    await fireEvent.press(screen.getByTestId("growth-period-monthly"));
    expect(within(legend(group)).getByText("83%")).toBeOnTheScreen();
    expect(screen.getByText("다음 달에 선이 이어져요")).toBeOnTheScreen();
    expect(screen.getAllByText("이번 달")).toHaveLength(2);
    expect(screen.getAllByText("11월")).toHaveLength(2);
    expect(screen.getByText("아직 지난달과 비교할 기록이 없어요")).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId("growth-period-weekly"));
    expect(within(legend(group)).getByText("86%")).toBeOnTheScreen();
    expect(within(legend("CONTENT_DEVELOPMENT")).getByText("75%")).toBeOnTheScreen();
    expect(screen.getByText("지난주보다 실수가 10%p 줄었어요")).toBeOnTheScreen();
  });

  it("구버전 응답에서도 새 기간을 열고 주간으로 돌아올 수 있다", async () => {
    await renderChart();
    await fireEvent.press(screen.getByRole("button", {name: "일간"}));
    expect(screen.getByText("아직 살펴볼 글이 없어요")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", {name: "주간"}));
    expect(screen.getByText("이번 주")).toBeOnTheScreen();
  });

  it("전체 보기에서 4색 꺾은선·범례 칩 4개·축 라벨을 그리고 점 위 %와 내부 코드는 숨긴다(필터 줄 없음)", async () => {
    await renderChart();

    expect(screen.queryByTestId("growth-filter-ALL")).toBeNull();
    expect(within(screen.getByTestId("growth-legend")).getAllByRole("button")).toHaveLength(4);
    expect(legend("GRAMMAR_ACCURACY").parent).toBe(legend("SENTENCE_STRUCTURE").parent);
    expect(legend("NATURAL_EXPRESSION").parent).toBe(legend("CONTENT_DEVELOPMENT").parent);
    expect(legend("GRAMMAR_ACCURACY").parent).not.toBe(legend("CONTENT_DEVELOPMENT").parent);
    for (const key of ["GRAMMAR_ACCURACY", "SENTENCE_STRUCTURE", "NATURAL_EXPRESSION", "CONTENT_DEVELOPMENT"]) {
      expect(legend(key).props.accessibilityState).toEqual({ selected: false });
    }
    expect(screen.getByText("10/19")).toBeOnTheScreen();
    expect(screen.getByText("10/26")).toBeOnTheScreen();
    expect(screen.getByText("11/2")).toBeOnTheScreen();
    expect(screen.getByText("이번 주")).toBeOnTheScreen();

    // 크림·잉크 세계관 4색(비텍스트 대비 3:1 이상)과 축별 점 모양: 원·네모·마름모·고리
    expect(styleOf(`growth-marker-GRAMMAR_ACCURACY-${WEEKS[3]}`)).toMatchObject({
      backgroundColor: chartColors.grammarLine,
      borderRadius: 4.5
    });
    expect(styleOf(`growth-marker-SENTENCE_STRUCTURE-${WEEKS[3]}`)).toMatchObject({
      backgroundColor: chartColors.structureLine,
      borderRadius: 1.5
    });
    expect(styleOf(`growth-marker-NATURAL_EXPRESSION-${WEEKS[3]}`)).toMatchObject({
      backgroundColor: chartColors.naturalLine,
      transform: [{ rotate: "45deg" }]
    });
    expect(styleOf(`growth-marker-CONTENT_DEVELOPMENT-${WEEKS[2]}`)).toMatchObject({
      borderColor: chartColors.contentLine,
      backgroundColor: colors.paper
    });

    expect(screen.queryByTestId(`growth-value-GRAMMAR_ACCURACY-${WEEKS[3]}`)).toBeNull();
    expect(screen.queryByText(/GRAMMAR_ACCURACY|SENTENCE_STRUCTURE|NATURAL_EXPRESSION|CONTENT_DEVELOPMENT|ARTICLE/)).toBeNull();
  });

  it("Y축 하한을 최솟값-10의 10 단위 내림(0~60)으로 자동 조정한다", async () => {
    await renderChart();

    // 전체 최솟값 52%(문장 구조) → 하한 40, 가운데 70
    expect(screen.getByTestId("growth-y-label-100")).toHaveTextContent("100%");
    expect(screen.getByTestId("growth-y-label-70")).toHaveTextContent("70%");
    expect(screen.getByTestId("growth-y-label-40")).toHaveTextContent("40%");
    expect(screen.queryByText("0%")).toBeNull();

    // 문법 정확도 단독(최솟값 60%) → 하한 50
    await fireEvent.press(legend("GRAMMAR_ACCURACY"));
    expect(screen.getByTestId("growth-y-label-50")).toHaveTextContent("50%");
    expect(screen.getByTestId("growth-y-label-75")).toHaveTextContent("75%");
  });

  it("값이 아주 낮으면 하한은 0, 아주 높아도 60을 넘지 않는다", async () => {
    const lowAndHigh = (errorRate: number): LearningGroupTrend[] => [
      {
        group: "GRAMMAR_ACCURACY",
        weeks: [
          { weekStartDate: WEEKS[2], exposureCount: 4, errorCount: 1, errorRate, deltaPct: null },
          { weekStartDate: WEEKS[3], exposureCount: 4, errorCount: 0, errorRate: 0, deltaPct: null }
        ]
      }
    ];
    const { rerender } = await render(
      <LearningGrowthChart trends={lowAndHigh(0.95)} weaknesses={[]} improvements={[]} />
    );
    expect(screen.getByTestId("growth-y-label-0")).toBeOnTheScreen();

    await rerender(<LearningGrowthChart trends={lowAndHigh(0.03)} weaknesses={[]} improvements={[]} />);
    expect(screen.getByTestId("growth-y-label-60")).toBeOnTheScreen();
  });

  it("범례 칩을 누르면 그 축만 단독으로(%·변화량·자세한 내역), 다시 누르면 전체 4색으로 돌아온다", async () => {
    await renderChart();

    await fireEvent.press(legend("GRAMMAR_ACCURACY"));

    // 선택 상태: 하단 탭과 같은 고칠 곳 바탕 + 2px 잉크 선
    expect(legend("GRAMMAR_ACCURACY").props.accessibilityState).toEqual({ selected: true });
    expect(StyleSheet.flatten(legend("GRAMMAR_ACCURACY").props.style)).toMatchObject({
      backgroundColor: colors.highlight,
      borderColor: colors.line,
      borderWidth: 2,
      minHeight: 48
    });
    expect(screen.getByTestId(`growth-dot-GRAMMAR_ACCURACY-${WEEKS[3]}`)).toBeOnTheScreen();
    expect(screen.queryByTestId(`growth-dot-SENTENCE_STRUCTURE-${WEEKS[3]}`)).toBeNull();
    expect(screen.queryByTestId(`growth-dot-NATURAL_EXPRESSION-${WEEKS[3]}`)).toBeNull();

    // 우상향 안정 비율(1 - errorRate) 라벨은 축의 진한 글자색(대비 4.5:1 이상)
    expect(screen.getByTestId(`growth-value-GRAMMAR_ACCURACY-${WEEKS[0]}`)).toHaveTextContent("60%");
    expect(screen.getByTestId(`growth-value-GRAMMAR_ACCURACY-${WEEKS[3]}`)).toHaveTextContent("86%");
    expect(screen.getByTestId(`growth-value-GRAMMAR_ACCURACY-${WEEKS[3]}`)).toHaveStyle({ color: chartColors.grammarInk });
    // 마지막 점의 변화량(76% → 86%)
    expect(screen.getByTestId("growth-delta-GRAMMAR_ACCURACY")).toHaveTextContent("+10%p");

    expect(screen.getByTestId("growth-detail-GRAMMAR_ACCURACY")).toBeOnTheScreen();
    expect(screen.getByText("지난주보다 실수가 10%p 줄었어요")).toBeOnTheScreen();
    expect(screen.getByText("오류 1건 / 평가 7건")).toBeOnTheScreen();
    expect(screen.getByText("a·an·the 골라 쓰기")).toBeOnTheScreen();
    expect(screen.getByText("이렇게 써 보세요: a quiet cafe")).toBeOnTheScreen();
    expect(screen.getByText("시간·장소에 맞는 짧은 말 쓰기")).toBeOnTheScreen();
    expect(screen.queryByText("자연스러운 단어 고르기")).toBeNull();

    await fireEvent.press(legend("GRAMMAR_ACCURACY"));
    expect(legend("GRAMMAR_ACCURACY").props.accessibilityState).toEqual({ selected: false });
    expect(screen.getByTestId(`growth-dot-SENTENCE_STRUCTURE-${WEEKS[3]}`)).toBeOnTheScreen();
    expect(screen.queryByTestId("growth-detail-GRAMMAR_ACCURACY")).toBeNull();
    expect(screen.queryByTestId(`growth-value-GRAMMAR_ACCURACY-${WEEKS[3]}`)).toBeNull();
  });

  it("다른 축 칩으로 바로 바꾸고 감소·변화 없음·비교 불가 변화량과 빈 약점 안내를 보인다", async () => {
    await renderChart();

    await fireEvent.press(legend("SENTENCE_STRUCTURE"));
    expect(screen.getByTestId("growth-detail-SENTENCE_STRUCTURE")).toBeOnTheScreen();
    expect(screen.getByTestId("growth-delta-SENTENCE_STRUCTURE")).toHaveTextContent("-8%p");
    expect(screen.getByText("지난주보다 실수가 8%p 늘었어요")).toBeOnTheScreen();
    expect(screen.getByText("이 영역에서 반복되는 약점이 아직 없어요.")).toBeOnTheScreen();

    await fireEvent.press(legend("NATURAL_EXPRESSION"));
    expect(legend("SENTENCE_STRUCTURE").props.accessibilityState).toEqual({ selected: false });
    expect(screen.getByTestId("growth-delta-NATURAL_EXPRESSION")).toHaveTextContent("±0%p");
    expect(screen.getByText("지난주와 비슷한 흐름이에요")).toBeOnTheScreen();
    expect(screen.getByText("자연스러운 단어 고르기")).toBeOnTheScreen();

    // 점이 하나뿐인 축은 변화량을 만들지 않는다
    await fireEvent.press(legend("CONTENT_DEVELOPMENT"));
    expect(screen.queryByTestId("growth-delta-CONTENT_DEVELOPMENT")).toBeNull();
  });

  it("errorRate가 null인 주차는 점을 생략하고 유효 점 사이만 선분으로 연결하며 유효 점 1개는 점만 그린다", async () => {
    await render(
      <LearningGrowthChart trends={sampleTrends} weaknesses={[]} improvements={[]} currentWeekStartDate={WEEKS[3]} />
    );

    expect(screen.queryByTestId(`growth-dot-SENTENCE_STRUCTURE-${WEEKS[0]}`)).toBeNull();
    expect(screen.getByTestId(`growth-dot-SENTENCE_STRUCTURE-${WEEKS[1]}`)).toBeOnTheScreen();
    expect(screen.queryByTestId(`growth-dot-SENTENCE_STRUCTURE-${WEEKS[2]}`)).toBeNull();
    expect(screen.getByTestId(`growth-dot-SENTENCE_STRUCTURE-${WEEKS[3]}`)).toBeOnTheScreen();
    expect(screen.getByTestId("growth-line-SENTENCE_STRUCTURE-0")).toBeOnTheScreen();
    expect(screen.queryByTestId("growth-line-SENTENCE_STRUCTURE-1")).toBeNull();

    expect(screen.getByTestId(`growth-dot-CONTENT_DEVELOPMENT-${WEEKS[2]}`)).toBeOnTheScreen();
    expect(screen.queryByTestId("growth-line-CONTENT_DEVELOPMENT-0")).toBeNull();

    await fireEvent.press(legend("SENTENCE_STRUCTURE"));
    expect(screen.getAllByText("기록 없음")).toHaveLength(2);
    expect(screen.getByTestId(`growth-value-SENTENCE_STRUCTURE-${WEEKS[1]}`)).toHaveTextContent("60%");
    expect(screen.getByTestId(`growth-value-SENTENCE_STRUCTURE-${WEEKS[3]}`)).toHaveTextContent("52%");

    await fireEvent(screen.getByTestId("growth-plot-canvas"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 320, height: 156 } }
    });
    expect(screen.getByTestId("growth-line-SENTENCE_STRUCTURE-0")).toBeOnTheScreen();
    expect(screen.getByTestId(`growth-value-SENTENCE_STRUCTURE-${WEEKS[3]}`)).toHaveTextContent("52%");
  });

  it("고정 폭 축·점 % 라벨·범례 칩에 CONTROL_MAX_FONT_SCALE을 적용한다", async () => {
    await renderChart();

    expect(screen.getByText("100%").props.maxFontSizeMultiplier).toBe(CONTROL_MAX_FONT_SCALE);
    expect(screen.getByText("40%").props.maxFontSizeMultiplier).toBe(CONTROL_MAX_FONT_SCALE);
    expect(screen.getByText("10/19").props.maxFontSizeMultiplier).toBe(CONTROL_MAX_FONT_SCALE);
    expect(screen.getByText("이번 주").props.maxFontSizeMultiplier).toBe(CONTROL_MAX_FONT_SCALE);
    expect(within(legend("GRAMMAR_ACCURACY")).getByText("문법 정확도").props.maxFontSizeMultiplier).toBe(
      CONTROL_MAX_FONT_SCALE
    );

    await fireEvent.press(legend("GRAMMAR_ACCURACY"));
    expect(screen.getByTestId(`growth-value-GRAMMAR_ACCURACY-${WEEKS[3]}`).props.maxFontSizeMultiplier).toBe(
      CONTROL_MAX_FONT_SCALE
    );
  });

  it("그래프 영역은 스크린리더에 축별 처음→마지막 값 요약을 한 줄로 읽어 준다", async () => {
    await renderChart();

    expect(screen.getByTestId("growth-chart-summary").props.accessibilityLabel).toBe(
      "최근 4주 실수 없이 쓴 비율. 문법 정확도 60%에서 86%로, 문장 구조 60%에서 52%로, 자연스러운 표현 75%에서 75%로, 내용 전개 75%"
    );
  });

  it("단일 축을 선택하면 스크린리더 요약도 선택한 축 기준으로 읽고, 해제하면 전체 4축으로 돌아온다", async () => {
    const trendsWithEmptyAxis: LearningGroupTrend[] = [
      ...sampleTrends.filter((item) => item.group !== "NATURAL_EXPRESSION"),
      { group: "NATURAL_EXPRESSION", weeks: [] }
    ];
    await renderChart(trendsWithEmptyAxis);

    expect(screen.getByTestId("growth-chart-summary").props.accessibilityLabel).toBe(
      "최근 4주 실수 없이 쓴 비율. 문법 정확도 60%에서 86%로, 문장 구조 60%에서 52%로, 내용 전개 75%"
    );

    await fireEvent.press(legend("GRAMMAR_ACCURACY"));
    expect(screen.getByTestId("growth-chart-summary").props.accessibilityLabel).toBe(
      "최근 4주 실수 없이 쓴 비율. 문법 정확도 60%에서 86%로"
    );

    await fireEvent.press(legend("NATURAL_EXPRESSION"));
    expect(screen.getByTestId("growth-chart-summary").props.accessibilityLabel).toBe(
      "성장 그래프, 아직 살펴볼 글이 없어요"
    );

    await fireEvent.press(legend("NATURAL_EXPRESSION"));
    expect(screen.getByTestId("growth-chart-summary").props.accessibilityLabel).toBe(
      "최근 4주 실수 없이 쓴 비율. 문법 정확도 60%에서 86%로, 문장 구조 60%에서 52%로, 내용 전개 75%"
    );
  });

  it("이번 주 기록이 비어 있고 이전 두 주에만 기록이 있는 축은 변화량 배지와 비교 불가 문구가 모순되지 않는다", async () => {
    const staleAxisTrends: LearningGroupTrend[] = [
      {
        group: "GRAMMAR_ACCURACY",
        weeks: [
          { weekStartDate: WEEKS[0], exposureCount: 5, errorCount: 2, errorRate: 0.4, deltaPct: null },
          { weekStartDate: WEEKS[1], exposureCount: 4, errorCount: 1, errorRate: 0.25, deltaPct: -15 },
          { weekStartDate: WEEKS[2], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
          { weekStartDate: WEEKS[3], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null }
        ]
      },
      {
        group: "SENTENCE_STRUCTURE",
        weeks: [
          { weekStartDate: WEEKS[0], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
          { weekStartDate: WEEKS[1], exposureCount: 5, errorCount: 2, errorRate: 0.4, deltaPct: null },
          { weekStartDate: WEEKS[2], exposureCount: 4, errorCount: 1, errorRate: 0.25, deltaPct: -15 },
          { weekStartDate: WEEKS[3], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null }
        ]
      },
      {
        group: "NATURAL_EXPRESSION",
        weeks: [{ weekStartDate: WEEKS[3], exposureCount: 4, errorCount: 1, errorRate: 0.25, deltaPct: null }]
      }
    ];
    await renderChart(staleAxisTrends);

    await fireEvent.press(legend("GRAMMAR_ACCURACY"));
    expect(screen.queryByTestId("growth-delta-GRAMMAR_ACCURACY")).toBeNull();
    expect(screen.queryByText("+15%p")).toBeNull();
    expect(screen.getByText("아직 지난주와 비교할 기록이 없어요")).toBeOnTheScreen();

    await fireEvent.press(legend("SENTENCE_STRUCTURE"));
    expect(screen.queryByTestId("growth-delta-SENTENCE_STRUCTURE")).toBeNull();
    expect(screen.queryByText("+15%p")).toBeNull();
    expect(screen.getByText("아직 지난주와 비교할 기록이 없어요")).toBeOnTheScreen();
  });

  it("유효 주차가 1주뿐이면 '다음 주에 선이 이어져요'를 보이고, 2주 이상이면 숨긴다", async () => {
    const oneWeek: LearningGroupTrend[] = [
      {
        group: "GRAMMAR_ACCURACY",
        weeks: [
          { weekStartDate: WEEKS[2], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
          { weekStartDate: WEEKS[3], exposureCount: 5, errorCount: 1, errorRate: 0.2, deltaPct: null }
        ]
      },
      {
        group: "SENTENCE_STRUCTURE",
        weeks: [{ weekStartDate: WEEKS[3], exposureCount: 5, errorCount: 1, errorRate: 0.2, deltaPct: null }]
      }
    ];
    const { rerender } = await render(<LearningGrowthChart trends={oneWeek} weaknesses={[]} improvements={[]} />);
    expect(screen.getByTestId("growth-one-week-note")).toHaveTextContent("다음 주에 선이 이어져요");

    await rerender(<LearningGrowthChart trends={sampleTrends} weaknesses={[]} improvements={[]} />);
    expect(screen.queryByTestId("growth-one-week-note")).toBeNull();
  });

  it("유효 점이 0개이면 안내 문구를 보이고 점과 선분, 1주 안내를 그리지 않는다", async () => {
    const emptyTrends: LearningGroupTrend[] = [
      {
        group: "GRAMMAR_ACCURACY",
        weeks: [
          { weekStartDate: WEEKS[0], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
          { weekStartDate: WEEKS[1], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null }
        ]
      }
    ];
    await render(<LearningGrowthChart trends={emptyTrends} weaknesses={[]} improvements={[]} />);

    expect(screen.getByText("아직 살펴볼 글이 없어요")).toBeOnTheScreen();
    expect(screen.queryByTestId(`growth-dot-GRAMMAR_ACCURACY-${WEEKS[0]}`)).toBeNull();
    expect(screen.queryByTestId("growth-line-GRAMMAR_ACCURACY-0")).toBeNull();
    expect(screen.queryByTestId("growth-one-week-note")).toBeNull();
    expect(screen.getByTestId("growth-chart-summary").props.accessibilityLabel).toBe(
      "성장 그래프, 아직 살펴볼 글이 없어요"
    );
  });
});

describe("AnalysisProgress 미리보기", () => {
  it("초안 5편 미만이면 예시 그래프(점선·4색 범례·1주~4주)와 5칸 도장 진행도, 한 줄 안내를 보인다", async () => {
    await render(<AnalysisProgress draftCount={2} requiredCount={5} />);

    expect(screen.getByTestId("growth-chart-preview")).toBeOnTheScreen();
    expect(screen.getByText("예시 그래프")).toBeOnTheScreen();
    expect(screen.getByText("질문 답변·영어 일기 5편이면 그래프가 열려요 (2/5)")).toBeOnTheScreen();
    expect(screen.queryByText(/앞으로 \d+편 더 쓰면/)).toBeNull();

    // 예시 그래프는 흐림(opacity) 대신 점선 조각으로 그리고, 4색 범례와 1주~4주 라벨을 둔다
    const previewLine = screen.getByTestId("growth-preview-line-GRAMMAR_ACCURACY-0", { includeHiddenElements: true });
    expect(StyleSheet.flatten(previewLine.props.style)).toMatchObject({ backgroundColor: "transparent" });
    expect(previewLine.children.length).toBeGreaterThan(1);
    const previewLegend = within(screen.getByTestId("growth-preview-legend"));
    for (const label of ["문법 정확도", "문장 구조", "자연스러운 표현", "내용 전개"]) {
      expect(previewLegend.getByText(label)).toBeOnTheScreen();
    }
    for (const label of ["1주", "2주", "3주", "4주"]) {
      expect(screen.getByText(label, { includeHiddenElements: true })).toBeTruthy();
    }

    // 5칸 도장: 채운 칸 2(찍힌 도장), 남은 칸 3(점선 빈 칸)
    const progress = screen.getByRole("progressbar");
    expect(progress).toHaveAccessibilityValue({ min: 0, max: 5, now: 2 });
    expect(progress.props.accessibilityLabel).toBe("성장 그래프까지 5편 중 2편");
    expect(within(progress).getByText("1편")).toBeOnTheScreen();
    expect(within(progress).getByText("5편")).toBeOnTheScreen();
    expect(screen.getByLabelText("2편 채움")).toBeOnTheScreen();
    expect(screen.getByLabelText("3편 남음")).toBeOnTheScreen();
    const emptyCell = within(screen.getByLabelText("3편 남음")).getByText("3편").parent!;
    expect(StyleSheet.flatten(emptyCell.props.style)).toMatchObject({ borderStyle: "dashed" });
  });

  it("쓴 편수가 필요 편수를 넘어도 칸은 필요 편수만큼만 채운다", async () => {
    await render(<AnalysisProgress draftCount={9} requiredCount={5} />);

    expect(screen.getByText("질문 답변·영어 일기 5편이면 그래프가 열려요 (5/5)")).toBeOnTheScreen();
    expect(screen.getByRole("progressbar")).toHaveAccessibilityValue({ min: 0, max: 5, now: 5 });
    expect(screen.queryByLabelText(/남음$/)).toBeNull();
  });
});

describe("RewriteSummary 자력 해결 비율 막대", () => {
  it("스스로 해결과 참고 후 해결이 함께 있으면 4대 축 색과 겹치지 않는 갈색 계열 가로 비율 막대를 그린다", async () => {
    await render(
      <RewriteSummary stats={{ evaluatedCount: 5, resolvedCount: 4, resolutionRate: 0.8, assistedCount: 1 }} />
    );

    expect(screen.getByText("스스로 해결 3곳 · 참고 후 해결 1곳")).toBeOnTheScreen();
    expect(screen.getByTestId("rewrite-resolution-bar")).toBeOnTheScreen();
    expect(screen.getByTestId("rewrite-bar-self")).toHaveStyle({ backgroundColor: chartColors.rewriteSelf, width: "75%" });
    expect(screen.getByTestId("rewrite-bar-assisted")).toHaveStyle({
      backgroundColor: chartColors.rewriteAssisted,
      width: "25%"
    });
    const axisLines = [
      chartColors.grammarLine,
      chartColors.structureLine,
      chartColors.naturalLine,
      chartColors.contentLine
    ];
    expect(axisLines).not.toContain(chartColors.rewriteSelf);
    expect(axisLines).not.toContain(chartColors.rewriteAssisted);
  });

  it("전부 스스로 해결하거나 전부 참고 후 해결한 경계와 미해결·assistedCount 없음 상태를 안전하게 처리한다", async () => {
    const { rerender } = await render(
      <RewriteSummary stats={{ evaluatedCount: 3, resolvedCount: 2, resolutionRate: 0.67, assistedCount: 0 }} />
    );
    expect(screen.getByTestId("rewrite-bar-self")).toHaveStyle({ width: "100%" });
    expect(screen.queryByTestId("rewrite-bar-assisted")).toBeNull();

    await rerender(
      <RewriteSummary stats={{ evaluatedCount: 3, resolvedCount: 2, resolutionRate: 0.67, assistedCount: 2 }} />
    );
    expect(screen.queryByTestId("rewrite-bar-self")).toBeNull();
    expect(screen.getByTestId("rewrite-bar-assisted")).toHaveStyle({ width: "100%" });

    await rerender(
      <RewriteSummary stats={{ evaluatedCount: 3, resolvedCount: 0, resolutionRate: 0, assistedCount: 0 }} />
    );
    expect(screen.queryByTestId("rewrite-resolution-bar")).toBeNull();

    await rerender(
      <RewriteSummary stats={{ evaluatedCount: 3, resolvedCount: 2, resolutionRate: 0.67, assistedCount: null }} />
    );
    expect(screen.queryByTestId("rewrite-resolution-bar")).toBeNull();
  });

  it("assistedCount가 resolvedCount를 초과하거나 음수여도 클램핑된 값으로 문구·막대·접근성 라벨을 일치시킨다", async () => {
    const { rerender } = await render(
      <RewriteSummary stats={{ evaluatedCount: 5, resolvedCount: 3, resolutionRate: 0.6, assistedCount: 5 }} />
    );

    expect(screen.getByText("스스로 해결 0곳 · 참고 후 해결 3곳")).toBeOnTheScreen();
    expect(screen.getByTestId("rewrite-resolution-bar").props.accessibilityLabel).toBe(
      "스스로 해결 0곳, 참고 후 해결 3곳"
    );
    expect(screen.queryByTestId("rewrite-bar-self")).toBeNull();
    expect(screen.getByTestId("rewrite-bar-assisted")).toHaveStyle({ width: "100%" });

    await rerender(
      <RewriteSummary stats={{ evaluatedCount: 5, resolvedCount: 3, resolutionRate: 0.6, assistedCount: -2 }} />
    );

    expect(screen.getByText("스스로 해결 3곳 · 참고 후 해결 0곳")).toBeOnTheScreen();
    expect(screen.getByTestId("rewrite-resolution-bar").props.accessibilityLabel).toBe(
      "스스로 해결 3곳, 참고 후 해결 0곳"
    );
    expect(screen.getByTestId("rewrite-bar-self")).toHaveStyle({ width: "100%" });
    expect(screen.queryByTestId("rewrite-bar-assisted")).toBeNull();
  });
});
