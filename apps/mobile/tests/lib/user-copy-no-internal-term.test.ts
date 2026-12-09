import { getIncompleteLoopCopy, HOME_GUIDE_STEPS } from "@/components/home/home-helpers";
import { difficultyDeck } from "@/lib/difficulty";
import { buildHistoryFeedback } from "@/lib/practice-history-feedback";

// "루프"는 내부 용어라 사용자에게 보이는 문구에 쓰지 않는다(브랜드 이름 라이트루프는 예외).
describe("사용자 노출 문구에 내부 용어 '루프'를 쓰지 않는다", () => {
  const INTERNAL_TERM = /루프/;

  it("홈 사용법 안내 문구", () => {
    for (const step of HOME_GUIDE_STEPS) {
      expect(`${step.title} ${step.body}`).not.toMatch(INTERNAL_TERM);
    }
  });

  it("이어 쓰기 안내 문구", () => {
    for (const step of ["answer", "feedback", "rewrite"] as const) {
      const copy = getIncompleteLoopCopy(step);
      expect(`${copy.title} ${copy.body} ${copy.ctaLabel}`).not.toMatch(INTERNAL_TERM);
    }
  });

  it("난이도 안내 문구", () => {
    for (const deck of difficultyDeck) {
      expect(`${deck.title} ${deck.subtitle} ${deck.coachNote}`).not.toMatch(INTERNAL_TERM);
    }
  });

  it("기록에서 다시 만든 피드백의 마무리 버튼 문구", () => {
    const session = { promptId: "p1", sessionId: "s1" };
    const ready = buildHistoryFeedback(session, {
      attemptNo: 1,
      feedbackSummary: "",
      visibleFeedback: { state: "READY_TO_FINISH" } as never
    });
    const needsRewrite = buildHistoryFeedback(session, { attemptNo: 1, feedbackSummary: "", visibleFeedback: null });

    expect(ready.loop?.nextActionLabel).toBe("완료하기");
    expect(needsRewrite.loop?.nextActionLabel).toBe("다시 써보기");
  });
});
