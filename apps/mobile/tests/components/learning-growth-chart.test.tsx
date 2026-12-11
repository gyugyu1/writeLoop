// 4색 멀티라인 성장 그래프, 필터·범례 단독 보기, null 주차 처리, 5편 미만 예시 미리보기, 다시 쓰기 자력 해결 막대.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { LearningGrowthChart } from "@/components/records/learning-growth-chart";
import { AnalysisProgress, RewriteSummary } from "@/components/records/records-report-sections";
import type { LearningGroupTrend, LearningImprovement, LearningWeakness } from "@/lib/types";
import { CONTROL_MAX_FONT_SCALE } from "@/theme/loop-card";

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

describe("LearningGrowthChart", () => {
  it("전체 보기에서 4색 꺾은선·범례·축 라벨을 그리고 점 위 %와 내부 코드는 숨긴다", async () => {
    await render(
      <LearningGrowthChart
        trends={sampleTrends}
        weaknesses={sampleWeaknesses}
        improvements={sampleImprovements}
        currentWeekStartDate={WEEKS[3]}
      />
    );

    expect(screen.getByTestId("growth-filter-ALL").props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId("growth-legend")).toBeOnTheScreen();
    expect(screen.getByText("100%")).toBeOnTheScreen();
    expect(screen.getByText("50%")).toBeOnTheScreen();
    expect(screen.getByText("0%")).toBeOnTheScreen();
    expect(screen.getByText("10/19")).toBeOnTheScreen();
    expect(screen.getByText("10/26")).toBeOnTheScreen();
    expect(screen.getByText("11/2")).toBeOnTheScreen();
    expect(screen.getByText("이번 주")).toBeOnTheScreen();

    // 4색 선과 점 렌더 및 지정 색상 검증
    expect(screen.getByTestId(`growth-dot-GRAMMAR_ACCURACY-${WEEKS[3]}`)).toHaveStyle({
      backgroundColor: "#2E9E6B"
    });
    expect(screen.getByTestId(`growth-dot-SENTENCE_STRUCTURE-${WEEKS[3]}`)).toHaveStyle({
      backgroundColor: "#E05A47"
    });
    expect(screen.getByTestId(`growth-dot-NATURAL_EXPRESSION-${WEEKS[3]}`)).toHaveStyle({
      backgroundColor: "#3B82F6"
    });
    expect(screen.getByTestId(`growth-dot-CONTENT_DEVELOPMENT-${WEEKS[2]}`)).toHaveStyle({
      backgroundColor: "#E59824"
    });

    // 전체 모드에서는 점 위 % 라벨을 생략한다
    expect(screen.queryByTestId(`growth-value-GRAMMAR_ACCURACY-${WEEKS[3]}`)).toBeNull();
    expect(screen.queryByText(/GRAMMAR_ACCURACY|SENTENCE_STRUCTURE|NATURAL_EXPRESSION|CONTENT_DEVELOPMENT|ARTICLE/)).toBeNull();
  });

  it("축 필터 버튼을 누르면 단독 그래프·% 라벨·자세한 내역을 보이고, 다시 누르면 전체로 돌아간다", async () => {
    await render(
      <LearningGrowthChart
        trends={sampleTrends}
        weaknesses={sampleWeaknesses}
        improvements={sampleImprovements}
        currentWeekStartDate={WEEKS[3]}
      />
    );

    await fireEvent.press(screen.getByTestId("growth-filter-GRAMMAR_ACCURACY"));

    expect(screen.getByTestId("growth-filter-GRAMMAR_ACCURACY").props.accessibilityState).toEqual({ selected: true });
    expect(screen.queryByTestId("growth-legend")).toBeNull();
    expect(screen.getByTestId(`growth-dot-GRAMMAR_ACCURACY-${WEEKS[3]}`)).toBeOnTheScreen();
    expect(screen.queryByTestId(`growth-dot-SENTENCE_STRUCTURE-${WEEKS[3]}`)).toBeNull();
    expect(screen.queryByTestId(`growth-dot-NATURAL_EXPRESSION-${WEEKS[3]}`)).toBeNull();

    // 우상향 안정 비율(1 - errorRate) 라벨
    expect(screen.getByTestId(`growth-value-GRAMMAR_ACCURACY-${WEEKS[0]}`)).toHaveTextContent("60%");
    expect(screen.getByTestId(`growth-value-GRAMMAR_ACCURACY-${WEEKS[3]}`)).toHaveTextContent("86%");

    // 자세한 내역 패널: 변화 요약, 주차별 상세, 해당 축 약점·나아진 점만 집중 표시
    expect(screen.getByTestId("growth-detail-GRAMMAR_ACCURACY")).toBeOnTheScreen();
    expect(screen.getByText("지난주보다 실수가 10%p 줄었어요")).toBeOnTheScreen();
    expect(screen.getByText("오류 1건 / 평가 7건")).toBeOnTheScreen();
    expect(screen.getByText("a·an·the 골라 쓰기")).toBeOnTheScreen();
    expect(screen.getByText("이렇게 써 보세요: a quiet cafe")).toBeOnTheScreen();
    expect(screen.getByText("시간·장소에 맞는 짧은 말 쓰기")).toBeOnTheScreen();
    expect(screen.queryByText("자연스러운 단어 고르기")).toBeNull();

    // 같은 축 재탭 시 전체 보기로 복귀
    await fireEvent.press(screen.getByTestId("growth-filter-GRAMMAR_ACCURACY"));
    expect(screen.getByTestId("growth-filter-ALL").props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId("growth-legend")).toBeOnTheScreen();
    expect(screen.queryByTestId("growth-detail-GRAMMAR_ACCURACY")).toBeNull();
    expect(screen.queryByTestId(`growth-value-GRAMMAR_ACCURACY-${WEEKS[3]}`)).toBeNull();
  });

  it("범례 탭으로 축을 고르고 증가·비슷한 흐름·빈 약점 안내와 전체 복귀를 처리한다", async () => {
    await render(
      <LearningGrowthChart
        trends={sampleTrends}
        weaknesses={sampleWeaknesses}
        improvements={sampleImprovements}
        currentWeekStartDate={WEEKS[3]}
      />
    );

    await fireEvent.press(screen.getByTestId("growth-legend-SENTENCE_STRUCTURE"));
    expect(screen.getByTestId("growth-detail-SENTENCE_STRUCTURE")).toBeOnTheScreen();
    expect(screen.getByText("지난주보다 실수가 8%p 늘었어요")).toBeOnTheScreen();
    expect(screen.getByText("이 영역에서 반복되는 약점이 아직 없어요.")).toBeOnTheScreen();

    // deltaPct === 0인 축으로 전환
    await fireEvent.press(screen.getByTestId("growth-filter-NATURAL_EXPRESSION"));
    expect(screen.getByText("지난주와 비슷한 흐름이에요")).toBeOnTheScreen();
    expect(screen.getByText("자연스러운 단어 고르기")).toBeOnTheScreen();

    // [ 전체 ] 버튼으로 복귀
    await fireEvent.press(screen.getByTestId("growth-filter-ALL"));
    expect(screen.getByTestId("growth-legend")).toBeOnTheScreen();
    expect(screen.queryByTestId("growth-detail-NATURAL_EXPRESSION")).toBeNull();
  });

  it("errorRate가 null인 주차는 점을 생략하고 유효 점 사이만 선분으로 연결하며 유효 점 1개는 점만 그린다", async () => {
    await render(
      <LearningGrowthChart
        trends={sampleTrends}
        weaknesses={[]}
        improvements={[]}
        currentWeekStartDate={WEEKS[3]}
      />
    );

    // SENTENCE_STRUCTURE: null, 0.4, null, 0.48 -> 유효 점 2개, 선분 1개
    expect(screen.queryByTestId(`growth-dot-SENTENCE_STRUCTURE-${WEEKS[0]}`)).toBeNull();
    expect(screen.getByTestId(`growth-dot-SENTENCE_STRUCTURE-${WEEKS[1]}`)).toBeOnTheScreen();
    expect(screen.queryByTestId(`growth-dot-SENTENCE_STRUCTURE-${WEEKS[2]}`)).toBeNull();
    expect(screen.getByTestId(`growth-dot-SENTENCE_STRUCTURE-${WEEKS[3]}`)).toBeOnTheScreen();
    expect(screen.getByTestId("growth-line-SENTENCE_STRUCTURE-0")).toBeOnTheScreen();
    expect(screen.queryByTestId("growth-line-SENTENCE_STRUCTURE-1")).toBeNull();

    // CONTENT_DEVELOPMENT: 유효 점 1개 -> 점만 표시, 선분 0개
    expect(screen.getByTestId(`growth-dot-CONTENT_DEVELOPMENT-${WEEKS[2]}`)).toBeOnTheScreen();
    expect(screen.queryByTestId("growth-line-CONTENT_DEVELOPMENT-0")).toBeNull();

    // 단독 보기에서 null 주차는 '기록 없음'으로 표시
    await fireEvent.press(screen.getByTestId("growth-filter-SENTENCE_STRUCTURE"));
    expect(screen.getAllByText("기록 없음")).toHaveLength(2);
    expect(screen.getByTestId(`growth-value-SENTENCE_STRUCTURE-${WEEKS[1]}`)).toHaveTextContent("60%");
    expect(screen.getByTestId(`growth-value-SENTENCE_STRUCTURE-${WEEKS[3]}`)).toHaveTextContent("52%");

    // onLayout 폭 변경에도 점과 선분 좌표가 안전하게 재계산된다
    await fireEvent(screen.getByTestId("growth-plot-canvas"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 320, height: 156 } }
    });
    expect(screen.getByTestId("growth-line-SENTENCE_STRUCTURE-0")).toBeOnTheScreen();
    expect(screen.getByTestId(`growth-value-SENTENCE_STRUCTURE-${WEEKS[3]}`)).toHaveTextContent("52%");
  });

  it("고정 폭 축·점 % 라벨에 CONTROL_MAX_FONT_SCALE을 적용한다", async () => {
    await render(
      <LearningGrowthChart
        trends={sampleTrends}
        weaknesses={sampleWeaknesses}
        improvements={sampleImprovements}
        currentWeekStartDate={WEEKS[3]}
      />
    );

    expect(screen.getByText("100%").props.maxFontSizeMultiplier).toBe(CONTROL_MAX_FONT_SCALE);
    expect(screen.getByText("50%").props.maxFontSizeMultiplier).toBe(CONTROL_MAX_FONT_SCALE);
    expect(screen.getByText("0%").props.maxFontSizeMultiplier).toBe(CONTROL_MAX_FONT_SCALE);
    expect(screen.getByText("10/19").props.maxFontSizeMultiplier).toBe(CONTROL_MAX_FONT_SCALE);
    expect(screen.getByText("이번 주").props.maxFontSizeMultiplier).toBe(CONTROL_MAX_FONT_SCALE);

    await fireEvent.press(screen.getByTestId("growth-filter-GRAMMAR_ACCURACY"));
    expect(screen.getByTestId(`growth-value-GRAMMAR_ACCURACY-${WEEKS[3]}`).props.maxFontSizeMultiplier).toBe(
      CONTROL_MAX_FONT_SCALE
    );
  });

  it("유효 점이 0개이면 안내 문구를 보이고 점과 선분을 그리지 않는다", async () => {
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
  });
});

describe("AnalysisProgress 미리보기", () => {
  it("초안 5편 미만이면 예시 그래프 실루엣과 진행률, 안내 문구를 함께 보인다", async () => {
    await render(<AnalysisProgress draftCount={2} requiredCount={5} neededCount={3} />);

    expect(screen.getByTestId("growth-chart-preview")).toBeOnTheScreen();
    expect(screen.getByText("예시 그래프")).toBeOnTheScreen();
    expect(screen.getByText("앞으로 3편 더 쓰면 내 성장 그래프가 열려요")).toBeOnTheScreen();
    expect(screen.getByText("최근 28일 질문 답변·영어 일기의 첫 글 2/5편")).toBeOnTheScreen();
    expect(screen.getByRole("progressbar")).toHaveAccessibilityValue({ min: 0, max: 5, now: 2 });
  });
});

describe("RewriteSummary 자력 해결 비율 막대", () => {
  it("스스로 해결과 참고 후 해결이 함께 있으면 초록·앰버 가로 비율 막대를 그린다", async () => {
    await render(
      <RewriteSummary stats={{ evaluatedCount: 5, resolvedCount: 4, resolutionRate: 0.8, assistedCount: 1 }} />
    );

    expect(screen.getByText("스스로 해결 3곳 · 참고 후 해결 1곳")).toBeOnTheScreen();
    expect(screen.getByTestId("rewrite-resolution-bar")).toBeOnTheScreen();
    expect(screen.getByTestId("rewrite-bar-self")).toHaveStyle({ backgroundColor: "#2E9E6B", width: "75%" });
    expect(screen.getByTestId("rewrite-bar-assisted")).toHaveStyle({ backgroundColor: "#E59824", width: "25%" });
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
