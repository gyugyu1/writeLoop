import type {
  CoachMove,
  LanguageCorrection,
  RefinementExpression,
  UsedExpression,
  VisibleFeedback
} from "../../api/types";
import { TextBlock } from "../../components/ui";

const CORRECTION_KINDS: Record<string, string> = {
  STRUCTURE: "문장 구조",
  GRAMMAR_BLOCKING: "뜻을 막는 문법",
  GRAMMAR_LOCAL: "작은 문법"
};

export function BeforeAfter({ before, after }: { before?: string | null; after?: string | null }) {
  if (!before && !after) return null;
  return (
    <div className="before-after" lang="en">
      {before ? <del>{before}</del> : null}
      {before && after ? <span aria-hidden>→</span> : null}
      {after ? <ins>{after}</ins> : null}
    </div>
  );
}

function Corrections({ title, items }: { title: string; items?: LanguageCorrection[] | null }) {
  if (!items?.length) return null;
  return (
    <div className="text-block">
      <span className="text-label">{title}</span>
      <ul className="corrections">
        {items.map((item, index) => (
          <li key={index}>
            <small>{[CORRECTION_KINDS[item.kind ?? ""], item.label].filter(Boolean).join(" · ")}</small>
            <BeforeAfter before={item.before} after={item.after} />
            {item.reason ? <p>{item.reason}</p> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function CoachMoveView({ title, move }: { title: string; move: CoachMove }) {
  const phrases = (move.suggestedPhrases ?? []).map((item) =>
    typeof item === "string" ? item : [item.phrase, item.meaningKo].filter(Boolean).join(" — ")
  );
  const deferred = move.deferredLanguageFixCount ?? move.deferredGrammarCount;

  return (
    <section className="feedback-section" aria-label={title}>
      <h4>
        {title}
        {move.focus ? `: ${move.focus}` : ""}
      </h4>
      <TextBlock label="이유" text={move.why} />
      <BeforeAfter before={move.before} after={move.after} />
      <TextBlock label="할 일" text={move.instruction} />
      <TextBlock label="문장 틀" text={move.skeletonEn} lang="en" />
      <TextBlock label="문장 틀 뜻" text={move.skeletonKo} />
      <Corrections title="언어 교정" items={move.languageCorrections} />
      {phrases.length ? (
        <div className="text-block">
          <span className="text-label">제안 표현</span>
          <ul>
            {phrases.map((phrase, index) => (
              <li key={index}>{phrase}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <TextBlock label="성공 기준" text={move.successCheck} />
      {deferred ? <p className="muted">다음으로 미룬 교정 {deferred}건</p> : null}
    </section>
  );
}

function Refinements({ items }: { items: RefinementExpression[] }) {
  return (
    <section className="feedback-section" aria-label="표현 추천">
      <h4>표현 추천</h4>
      <ul className="corrections">
        {items.map((item, index) => (
          <li key={index}>
            <strong lang="en">{item.expression}</strong>
            {item.meaningKo ? <span> — {item.meaningKo}</span> : null}
            {(item.guidanceKo ?? item.guidance) ? <p>{item.guidanceKo ?? item.guidance}</p> : null}
            {(item.exampleEn ?? item.example) ? <p lang="en">{item.exampleEn ?? item.example}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function usedExpressionText(item: string | UsedExpression): string {
  return typeof item === "string" ? item : (item.expression ?? item.matchedText ?? "");
}

/** 학습자 화면에 실제로 보인 피드백(visibleFeedback). */
export function FeedbackView({ feedback }: { feedback: VisibleFeedback }) {
  const { completion } = feedback;
  return (
    <div className="feedback">
      <TextBlock label="잘한 점" text={feedback.strength} />
      {feedback.coachMove ? <CoachMoveView title="다시쓰기 미션" move={feedback.coachMove} /> : null}
      {completion ? (
        <section className="feedback-section" aria-label="완료 화면">
          <h4>{completion.headline || "완료 화면"}</h4>
          <TextBlock label="좋아진 점" text={completion.improvedPoint} />
          <TextBlock label="응원" text={completion.encouragement} />
          <TextBlock label="다음 목표" text={completion.nextTinyGoal} />
          <Corrections title="작은 팁" items={completion.minorTips} />
          {completion.enrichment ? <CoachMoveView title="더 늘려 보기" move={completion.enrichment} /> : null}
        </section>
      ) : null}
      {feedback.refinementExpressions?.length ? <Refinements items={feedback.refinementExpressions} /> : null}
      <TextBlock label="모범 답안" text={feedback.modelAnswer} lang="en" />
      <TextBlock label="모범 답안 뜻" text={feedback.modelAnswerKo} />
    </div>
  );
}
