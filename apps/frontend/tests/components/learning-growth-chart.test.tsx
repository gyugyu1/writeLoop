import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  LearningGrowthChart,
  LearningGrowthPreview
} from "../../components/learning-report/learning-growth-chart";
import { RewriteSummary } from "../../components/learning-report/learning-report-sections";
import type {
  LearningGroupTrend,
  LearningImprovement,
  LearningReportSummary,
  LearningWeakness
} from "../../lib/types";

vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children?: ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  )
}));

const WEEKS = ["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"] as const;

const SAMPLE_TRENDS: LearningGroupTrend[] = [
  {
    group: "GRAMMAR_ACCURACY",
    weeks: [
      { weekStartDate: WEEKS[0], exposureCount: 8, errorCount: 4, errorRate: 0.5, deltaPct: null },
      { weekStartDate: WEEKS[1], exposureCount: 10, errorCount: 3, errorRate: 0.3, deltaPct: -20 },
      { weekStartDate: WEEKS[2], exposureCount: 10, errorCount: 2, errorRate: 0.2, deltaPct: -10 },
      { weekStartDate: WEEKS[3], exposureCount: 10, errorCount: 1, errorRate: 0.1, deltaPct: -10 }
    ]
  },
  {
    group: "SENTENCE_STRUCTURE",
    weeks: [
      { weekStartDate: WEEKS[0], exposureCount: 6, errorCount: 3, errorRate: 0.5, deltaPct: null },
      { weekStartDate: WEEKS[1], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
      { weekStartDate: WEEKS[2], exposureCount: 8, errorCount: 2, errorRate: 0.25, deltaPct: null },
      { weekStartDate: WEEKS[3], exposureCount: 10, errorCount: 4, errorRate: 0.4, deltaPct: 15 }
    ]
  },
  {
    group: "NATURAL_EXPRESSION",
    weeks: [
      { weekStartDate: WEEKS[0], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
      { weekStartDate: WEEKS[1], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
      { weekStartDate: WEEKS[2], exposureCount: 5, errorCount: 2, errorRate: 0.4, deltaPct: null },
      { weekStartDate: WEEKS[3], exposureCount: 5, errorCount: 2, errorRate: 0.4, deltaPct: 0 }
    ]
  },
  {
    group: "CONTENT_DEVELOPMENT",
    weeks: [
      { weekStartDate: WEEKS[0], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
      { weekStartDate: WEEKS[1], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
      { weekStartDate: WEEKS[2], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
      { weekStartDate: WEEKS[3], exposureCount: 4, errorCount: 1, errorRate: 0.25, deltaPct: null }
    ]
  }
];

const SAMPLE_WEAKNESSES: LearningWeakness[] = [
  {
    tag: "ARTICLE",
    group: "GRAMMAR_ACCURACY",
    displayLabel: "a·an·the 골라 쓰기",
    errorCount: 3,
    errorRate: 0.3,
    latestSuggestion: "I visited a quiet cafe."
  },
  {
    tag: "WORD_ORDER",
    group: "SENTENCE_STRUCTURE",
    displayLabel: "문장 어순 맞추기",
    errorCount: 2,
    errorRate: 0.25,
    latestSuggestion: "I usually walk to work."
  }
];

const SAMPLE_IMPROVEMENTS: LearningImprovement[] = [
  {
    tag: "TENSE",
    group: "GRAMMAR_ACCURACY",
    displayLabel: "시제 맞추기",
    previousErrorRate: 0.4,
    currentErrorRate: 0.1,
    deltaPct: -30
  }
];

const LOCKED_SUMMARY: LearningReportSummary = {
  recent28dDraftCount: 2,
  requiredDraftCount: 5,
  analysisUnlocked: false,
  draftsNeededForAnalysis: 3,
  currentWeekStartDate: "2026-12-07",
  currentWeekActivities: { activities: [], totalCount: 0 }
};

describe("LearningGrowthChart", () => {
  it("전체 보기에서 4색 멀티라인 SVG, 가이드라인, 4주 날짜 라벨, 하단 범례를 렌더하고 점 위 % 라벨은 생략한다", () => {
    const { container } = render(
      <LearningGrowthChart
        trends={SAMPLE_TRENDS}
        weaknesses={SAMPLE_WEAKNESSES}
        improvements={SAMPLE_IMPROVEMENTS}
      />
    );

    const filterGroup = screen.getByRole("group", { name: "성장 그래프 영역 필터" });
    expect(within(filterGroup).getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "true");
    expect(within(filterGroup).getByRole("button", { name: "문법 정확도" })).toBeInTheDocument();
    expect(within(filterGroup).getByRole("button", { name: "문장 구조" })).toBeInTheDocument();
    expect(within(filterGroup).getByRole("button", { name: "자연스러운 표현" })).toBeInTheDocument();
    expect(within(filterGroup).getByRole("button", { name: "내용 전개" })).toBeInTheDocument();

    const svg = screen.getByRole("img", { name: "4개 영역 최근 4주 성장 그래프" });
    expect(svg.querySelector('path[data-chart-line="문법 정확도"]')).toHaveAttribute("stroke", "#2E9E6B");
    expect(svg.querySelector('path[data-chart-line="문장 구조"]')).toHaveAttribute("stroke", "#E05A47");
    expect(svg.querySelector('path[data-chart-line="자연스러운 표현"]')).toHaveAttribute("stroke", "#3B82F6");
    // 내용 전개는 유효 점이 1개뿐이므로 점만 표시하고 선분은 그리지 않는다.
    expect(svg.querySelector('path[data-chart-line="내용 전개"]')).toBeNull();
    expect(svg.querySelectorAll('circle[data-chart-point="내용 전개"]')).toHaveLength(1);
    expect(svg.querySelector('circle[data-chart-point="내용 전개"]')).toHaveAttribute("fill", "#E59824");

    // 0%, 50%, 100% 점선 가이드라인과 최근 4주 날짜 라벨
    expect(svg.querySelectorAll('line[stroke-dasharray="4 4"]')).toHaveLength(3);
    expect(within(svg).getByText("100%")).toBeInTheDocument();
    expect(within(svg).getByText("50%")).toBeInTheDocument();
    expect(within(svg).getByText("0%")).toBeInTheDocument();
    expect(within(svg).getByText("11월 16일")).toBeInTheDocument();
    expect(within(svg).getByText("11월 23일")).toBeInTheDocument();
    expect(within(svg).getByText("11월 30일")).toBeInTheDocument();
    expect(within(svg).getByText("12월 7일")).toBeInTheDocument();

    // 전체 모드에서는 점 위 % 숫자 라벨을 생략한다.
    expect(svg.querySelectorAll("[data-chart-value]")).toHaveLength(0);

    // 하단 4색 범례 표시
    const legendGroup = screen.getByRole("group", { name: "성장 그래프 범례" });
    expect(within(legendGroup).getAllByRole("button")).toHaveLength(4);

    // 내부 영어 코드와 점수·등급 표현 미노출
    expect(container.textContent).not.toMatch(
      /GRAMMAR_ACCURACY|SENTENCE_STRUCTURE|NATURAL_EXPRESSION|CONTENT_DEVELOPMENT|점수|등급/
    );
  });

  it("특정 축 필터 버튼 클릭 시 단독 선과 점 위 % 라벨, 자세한 내역을 표시하고 재클릭/전체로 복귀한다", async () => {
    const user = userEvent.setup();
    render(
      <LearningGrowthChart
        trends={SAMPLE_TRENDS}
        weaknesses={SAMPLE_WEAKNESSES}
        improvements={SAMPLE_IMPROVEMENTS}
      />
    );

    const filterGroup = screen.getByRole("group", { name: "성장 그래프 영역 필터" });
    await user.click(within(filterGroup).getByRole("button", { name: "문법 정확도" }));

    const svg = screen.getByRole("img", { name: "문법 정확도 최근 4주 성장 그래프" });
    expect(svg.querySelectorAll("[data-chart-series]")).toHaveLength(1);
    expect(svg.querySelector('path[data-chart-line="문법 정확도"]')).toHaveAttribute("stroke", "#2E9E6B");
    expect(svg.querySelector('path[data-chart-line="문장 구조"]')).toBeNull();

    // 점 위 안정 비율(%) 숫자 라벨 표시: 50%, 70%, 80%, 90%
    const valueLabels = Array.from(svg.querySelectorAll('[data-chart-value="문법 정확도"]')).map(
      (node) => node.textContent
    );
    expect(valueLabels).toEqual(["50%", "70%", "80%", "90%"]);

    // 자세한 내역 패널: 한 줄 요약, 주차별 상세 행, 해당 축 약점 & 나아진 항목
    const detail = screen.getByLabelText("문법 정확도 자세한 내역");
    expect(within(detail).getByText("지난주보다 실수가 10%p 줄었어요")).toBeInTheDocument();
    expect(within(detail).getByText("오류 4건 / 평가 8건")).toBeInTheDocument();
    expect(within(detail).getByText("오류 1건 / 평가 10건")).toBeInTheDocument();
    expect(within(detail).getByText("a·an·the 골라 쓰기")).toBeInTheDocument();
    expect(within(detail).getByText("오류 3회")).toBeInTheDocument();
    expect(within(detail).getByText("I visited a quiet cafe.")).toBeInTheDocument();
    expect(within(detail).getByText("시제 맞추기")).toBeInTheDocument();
    expect(within(detail).queryByText("문장 어순 맞추기")).not.toBeInTheDocument();

    // 같은 축 버튼 재클릭 시 전체 보기로 복귀
    await user.click(within(filterGroup).getByRole("button", { name: "문법 정확도" }));
    expect(screen.getByRole("img", { name: "4개 영역 최근 4주 성장 그래프" })).toBeInTheDocument();
    expect(screen.queryByLabelText("문법 정확도 자세한 내역")).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "성장 그래프 범례" })).toBeInTheDocument();
  });

  it("범례 클릭으로 단독 보기 전환, null 주차 생략·기록 없음 처리, 증가/유지 요약 및 약점 없음 문구를 표시한다", async () => {
    const user = userEvent.setup();
    render(
      <LearningGrowthChart
        trends={SAMPLE_TRENDS}
        weaknesses={SAMPLE_WEAKNESSES}
        improvements={SAMPLE_IMPROVEMENTS}
      />
    );

    // 하단 범례에서 문장 구조 클릭
    const legendGroup = screen.getByRole("group", { name: "성장 그래프 범례" });
    await user.click(within(legendGroup).getByRole("button", { name: /문장 구조/ }));

    const svg = screen.getByRole("img", { name: "문장 구조 최근 4주 성장 그래프" });
    // null 주차(2026-11-23)는 점을 생략해 유효 점 3개만 표시되고 선분으로 연결된다.
    const structurePoints = svg.querySelectorAll('circle[data-chart-point="문장 구조"]');
    expect(structurePoints).toHaveLength(3);
    expect(svg.querySelector('circle[data-week="2026-11-23"]')).toBeNull();
    expect(svg.querySelector('path[data-chart-line="문장 구조"]')).not.toBeNull();
    expect(
      Array.from(svg.querySelectorAll('[data-chart-value="문장 구조"]')).map((node) => node.textContent)
    ).toEqual(["50%", "75%", "60%"]);

    const structureDetail = screen.getByLabelText("문장 구조 자세한 내역");
    expect(within(structureDetail).getByText("지난주보다 실수가 15%p 늘었어요")).toBeInTheDocument();
    expect(within(structureDetail).getByText("기록 없음")).toBeInTheDocument();
    expect(within(structureDetail).getByText("오류 2건 / 평가 8건")).toBeInTheDocument();

    // 자연스러운 표현으로 전환: deltaPct === 0 + 약점 없음
    const filterGroup = screen.getByRole("group", { name: "성장 그래프 영역 필터" });
    await user.click(within(filterGroup).getByRole("button", { name: "자연스러운 표현" }));

    const naturalDetail = screen.getByLabelText("자연스러운 표현 자세한 내역");
    expect(within(naturalDetail).getByText("지난주와 비슷한 흐름이에요")).toBeInTheDocument();
    expect(within(naturalDetail).getByText("이 영역에서 반복되는 약점이 아직 없어요.")).toBeInTheDocument();

    // [ 전체 ] 버튼으로 복귀
    await user.click(within(filterGroup).getByRole("button", { name: "전체" }));
    expect(screen.getByRole("img", { name: "4개 영역 최근 4주 성장 그래프" })).toBeInTheDocument();
  });

  it("유효 점이 0개이면 안내 문구를 표시하고 점과 선분을 그리지 않는다", async () => {
    const user = userEvent.setup();
    const emptyTrends: LearningGroupTrend[] = [
      {
        group: "GRAMMAR_ACCURACY",
        weeks: [
          { weekStartDate: WEEKS[0], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null },
          { weekStartDate: WEEKS[1], exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null }
        ]
      }
    ];
    render(<LearningGrowthChart trends={emptyTrends} weaknesses={[]} improvements={[]} />);

    expect(screen.getByText("아직 살펴볼 글이 없어요")).toBeInTheDocument();
    const svg = screen.getByRole("img", { name: "4개 영역 최근 4주 성장 그래프" });
    expect(svg.querySelectorAll("[data-chart-point]")).toHaveLength(0);
    expect(svg.querySelectorAll("[data-chart-line]")).toHaveLength(0);

    const filterGroup = screen.getByRole("group", { name: "성장 그래프 영역 필터" });
    await user.click(within(filterGroup).getByRole("button", { name: "문법 정확도" }));
    expect(screen.getByText("아직 살펴볼 글이 없어요")).toBeInTheDocument();
  });

  it("deltaPct가 -0.5일 때 모바일과 동일하게 절댓값 반올림으로 1%p 줄었다고 표시한다", async () => {
    const user = userEvent.setup();
    const halfStepTrends: LearningGroupTrend[] = [
      {
        group: "GRAMMAR_ACCURACY",
        weeks: [
          { weekStartDate: WEEKS[2], exposureCount: 10, errorCount: 2, errorRate: 0.2, deltaPct: null },
          { weekStartDate: WEEKS[3], exposureCount: 10, errorCount: 2, errorRate: 0.195, deltaPct: -0.5 }
        ]
      }
    ];
    render(<LearningGrowthChart trends={halfStepTrends} weaknesses={[]} improvements={[]} />);

    const filterGroup = screen.getByRole("group", { name: "성장 그래프 영역 필터" });
    await user.click(within(filterGroup).getByRole("button", { name: "문법 정확도" }));

    const detail = screen.getByLabelText("문법 정확도 자세한 내역");
    expect(within(detail).getByText("지난주보다 실수가 1%p 줄었어요")).toBeInTheDocument();
  });
});

describe("LearningGrowthPreview", () => {
  it("초안 5편 미만일 때 예시 실루엣 4색 SVG, 진행률 바, 안내 문구, 쓰러 가기 링크를 보여 준다", () => {
    render(<LearningGrowthPreview summary={LOCKED_SUMMARY} />);

    expect(screen.getByText("예시 그래프")).toBeInTheDocument();
    const previewSvg = screen.getByRole("img", { name: "성장 그래프 예시 미리보기" });
    expect(previewSvg.querySelector('path[data-preview-line="문법 정확도"]')).toHaveAttribute("stroke", "#2E9E6B");
    expect(previewSvg.querySelector('path[data-preview-line="문장 구조"]')).toHaveAttribute("stroke", "#E05A47");
    expect(previewSvg.querySelector('path[data-preview-line="자연스러운 표현"]')).toHaveAttribute(
      "stroke",
      "#3B82F6"
    );
    expect(previewSvg.querySelector('path[data-preview-line="내용 전개"]')).toHaveAttribute("stroke", "#E59824");

    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuemax", "5");
    expect(screen.getByText("2/5편")).toBeInTheDocument();
    expect(screen.getByText("앞으로 3편 더 쓰면 내 성장 그래프가 열려요")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "오늘 질문 쓰러 가기" })).toHaveAttribute("href", "/");
  });
});

describe("RewriteSummary 가로 비율 막대", () => {
  it("resolvedCount > 0이고 assistedCount가 있으면 스스로·참고 후 가로 비율 막대를 표시한다", () => {
    const { container } = render(
      <RewriteSummary
        stats={{ evaluatedCount: 4, resolvedCount: 3, resolutionRate: 0.75, assistedCount: 1 }}
      />
    );

    expect(screen.getByText("스스로 해결 2개 · 참고 후 해결 1개")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "스스로 해결 67%, 참고 후 해결 33%" })).toBeInTheDocument();
    expect(container.querySelector('[data-rewrite-segment="self"]')).toHaveStyle({ width: "67%" });
    expect(container.querySelector('[data-rewrite-segment="assisted"]')).toHaveStyle({ width: "33%" });
  });

  it("참고 후 해결이 0개면 스스로 해결 100% 막대만 표시한다", () => {
    const { container } = render(
      <RewriteSummary
        stats={{ evaluatedCount: 4, resolvedCount: 3, resolutionRate: 0.75, assistedCount: 0 }}
      />
    );

    expect(screen.getByRole("img", { name: "스스로 해결 100%, 참고 후 해결 0%" })).toBeInTheDocument();
    expect(container.querySelector('[data-rewrite-segment="self"]')).toHaveStyle({ width: "100%" });
    expect(container.querySelector('[data-rewrite-segment="assisted"]')).toBeNull();
  });

  it("resolvedCount가 0이거나 assistedCount가 null이면 비율 막대를 숨긴다", () => {
    const { rerender, container } = render(
      <RewriteSummary
        stats={{ evaluatedCount: 4, resolvedCount: 0, resolutionRate: 0, assistedCount: 0 }}
      />
    );
    expect(container.querySelector("[data-rewrite-segment]")).toBeNull();

    rerender(
      <RewriteSummary
        stats={{ evaluatedCount: 4, resolvedCount: 3, resolutionRate: 0.75, assistedCount: null }}
      />
    );
    expect(container.querySelector("[data-rewrite-segment]")).toBeNull();
  });

  it("assistedCount가 resolvedCount를 초과하거나 음수여도 클램핑된 값으로 문구·막대·접근성 라벨을 일치시킨다", () => {
    const { rerender, container } = render(
      <RewriteSummary
        stats={{ evaluatedCount: 5, resolvedCount: 3, resolutionRate: 0.6, assistedCount: 5 }}
      />
    );

    expect(screen.getByText("스스로 해결 0개 · 참고 후 해결 3개")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "스스로 해결 0%, 참고 후 해결 100%" })).toBeInTheDocument();
    expect(container.querySelector('[data-rewrite-segment="self"]')).toBeNull();
    expect(container.querySelector('[data-rewrite-segment="assisted"]')).toHaveStyle({ width: "100%" });

    rerender(
      <RewriteSummary
        stats={{ evaluatedCount: 5, resolvedCount: 3, resolutionRate: 0.6, assistedCount: -2 }}
      />
    );

    expect(screen.getByText("스스로 해결 3개 · 참고 후 해결 0개")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "스스로 해결 100%, 참고 후 해결 0%" })).toBeInTheDocument();
    expect(container.querySelector('[data-rewrite-segment="self"]')).toHaveStyle({ width: "100%" });
    expect(container.querySelector('[data-rewrite-segment="assisted"]')).toBeNull();
  });
});
