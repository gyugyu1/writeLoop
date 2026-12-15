import type { SessionAttempt, UsedExpression } from "../../api/types";
import { MissionBadge } from "../../components/badges";
import { Badge, TextBlock } from "../../components/ui";
import { diffWords } from "./diff";
import { deriveReviewFeedback, type Coach, type ReviewFeedback } from "./feedbackModel";
import { BeforeAfter, BulletList, Corrections, DiffLine, PhraseChips, Section, SentenceFrame } from "./parts";

export function usedExpressionText(item: string | UsedExpression): string {
  return typeof item === "string" ? item : (item.expression ?? item.matchedText ?? "");
}

/** 고칠 문장이 답 안에 있으면 답 자리에서 고칠 곳과 고친 문장을 비교한다. */
function markedAnswer(answer: string, feedback: ReviewFeedback) {
  const coach = feedback.coach;
  if (!feedback.rewrite || !coach?.isComparison || !answer.includes(coach.before)) return null;
  return diffWords(answer, answer.replace(coach.before, () => coach.after));
}

/** 한 시도의 학습자 답과, 학습자가 그 답에 받은 피드백 화면 */
export function FeedbackView({ attempt }: { attempt: SessionAttempt }) {
  const feedback = deriveReviewFeedback(attempt);
  const marked = markedAnswer(attempt.answerText, feedback);
  const { previous, revisedAnswer } = feedback;
  const used = (attempt.usedCoachExpressions ?? []).map(usedExpressionText).filter(Boolean);

  return (
    <div className="feedback">
      {feedback.ready || feedback.rewrite || feedback.scaffoldTier !== null || feedback.softCompletable ? (
        <div className="badges">
          {feedback.ready ? <Badge tone="good">완료할 준비가 됐어요</Badge> : null}
          {feedback.rewrite ? <Badge tone="warning">다시 쓰기 미션</Badge> : null}
          {feedback.scaffoldTier !== null ? <Badge>힌트 {feedback.scaffoldTier}단계</Badge> : null}
          {feedback.softCompletable ? <Badge tone="info">"이 부분 참고하고 완료하기" 가능</Badge> : null}
        </div>
      ) : null}
      {feedback.fromPayloadOnly ? (
        <p className="muted">화면 스냅숏이 없어 원본 응답(feedbackPayload)으로 복원했어요.</p>
      ) : null}
      {feedback.legacy ? (
        <p className="muted">이전 형식의 피드백이라 당시 화면에 보였던 내용을 정확히 복원할 수 없어요.</p>
      ) : null}

      <Section title={`${attempt.attemptNo}차에 쓴 답`} tone="answer">
        {marked ? (
          <DiffLine label="고칠 문장" parts={marked.before} mark="del" />
        ) : (
          <p className="answer" lang="en">
            {attempt.answerText}
          </p>
        )}
        {feedback.answerKo ? <p className="muted">{feedback.answerKo}</p> : null}
        {marked ? <DiffLine label="고친 문장" parts={marked.after} mark="ins" /> : null}
        {revisedAnswer && revisedAnswer !== feedback.coach?.after ? (
          <TextBlock label="전체 교정 문장" text={revisedAnswer} lang="en" />
        ) : null}
        {previous ? (
          <section className="previous-mission" aria-label="지난 미션 결과">
            <span className="text-label">{previous.title ? `지난 미션: ${previous.title}` : "지난 미션"}</span>
            <MissionBadge status={previous.status} appliedCount={previous.appliedCount} totalCount={previous.totalCount} />
            {previous.message ? <p>{previous.message}</p> : null}
          </section>
        ) : null}
        <BulletList label="잘한 점" items={feedback.strengths} />
      </Section>

      {!feedback.hasData ? (
        <p className="muted">화면에 보여준 피드백 기록이 없어요. {attempt.feedbackSummary}</p>
      ) : null}
      {feedback.rewrite && feedback.coach ? (
        <Mission attemptNo={attempt.attemptNo} coach={feedback.coach} inlined={Boolean(marked)} />
      ) : null}
      {feedback.ready ? <Ready completion={feedback.completion} /> : null}
      {feedback.modelAnswer ? (
        <Section title="이렇게도 다듬어요" tone="model" foldable>
          {!feedback.ready ? <p className="muted">완료 전이라 학습자 화면에는 보이지 않았어요.</p> : null}
          <p lang="en">{feedback.modelAnswer}</p>
          {feedback.modelAnswerKo ? <p className="muted">{feedback.modelAnswerKo}</p> : null}
        </Section>
      ) : null}
      <Refine feedback={feedback} />

      <TextBlock label="요약" text={feedback.summary} />
      <BulletList label="사용한 코치 표현" items={used} />
      <BulletList label="저장 표현 복습" items={feedback.practicedExpressions} />
    </div>
  );
}

function Mission({ attemptNo, coach, inlined }: { attemptNo: number; coach: Coach; inlined: boolean }) {
  const hasHints = Boolean(coach.skeletonEn || coach.phrases.length);
  return (
    <Section title={`${attemptNo}차 답에 받은 미션`} tone="mission">
      <p className="fb-headline">{coach.title}</p>
      {coach.focus && coach.focus !== coach.title ? <p className="muted">미션 초점: {coach.focus}</p> : null}
      <div className="badges">
        {coach.focusType ? <Badge tone="info">{coach.focusType}</Badge> : null}
        {coach.targetSlot ? <Badge>{coach.targetSlot}</Badge> : null}
      </div>
      {!inlined ? <BeforeAfter before={coach.before} after={coach.after} /> : null}
      <Corrections title="핵심 교정" items={coach.focusCorrections} />
      <Corrections title="알아 두면 좋은 것" items={coach.otherCorrections} />
      {coach.deferredNote ? <p className="fb-note">{coach.deferredNote}</p> : null}
      <TextBlock label="이유" text={coach.why} />
      <TextBlock label="다시 쓸 때" text={coach.instruction} />
      {coach.isDirectCorrection && hasHints ? (
        <p className="muted">교정 미션이라 학습자 화면에는 문장 틀·써 볼 표현이 보이지 않았어요.</p>
      ) : null}
      <SentenceFrame en={coach.skeletonEn} ko={coach.skeletonKo} />
      <PhraseChips label="써 볼 표현" phrases={coach.phrases} />
      <TextBlock label="성공 기준" text={coach.successCheck} />
    </Section>
  );
}

function Ready({ completion }: { completion: ReviewFeedback["completion"] }) {
  const headline = completion.headline || completion.improvedPoint || completion.message;
  return (
    <Section title="완료할 준비가 됐어요" tone="ready">
      {headline ? <p className="fb-headline">{headline}</p> : null}
      {completion.improvedPoint !== headline ? <TextBlock label="좋아진 점" text={completion.improvedPoint} /> : null}
      {completion.message !== headline ? <TextBlock label="완료 안내" text={completion.message} /> : null}
      <TextBlock label="응원" text={completion.encouragement} />
      <TextBlock label="다음 목표" text={completion.nextTinyGoal} />
      <Corrections title="다음엔 이 한 가지만 챙겨 봐요" items={completion.minorTips} />
    </Section>
  );
}

function Refine({ feedback }: { feedback: ReviewFeedback }) {
  const { enrichment, refinements, ready } = feedback;
  if (!ready && !enrichment && !refinements.length) return null;
  return (
    <Section title="더 다듬어 보기(선택)" tone="refine" foldable>
      {!ready ? <p className="muted">완료 전이라 학습자 화면에는 보이지 않았어요.</p> : null}
      {!enrichment && !refinements.length ? (
        <p className="muted">이 시도에는 선택 다듬기 제안이 생성되지 않았어요.</p>
      ) : null}
      {enrichment ? (
        <div className="fb-group" role="group" aria-label="더 풍부하게 써 보기">
          <h5>더 풍부하게 써 보기</h5>
          {!enrichment.focus || !enrichment.skeletonEn ? (
            <p className="muted">초점이나 문장 틀이 없어 학습자 화면에는 보이지 않았어요.</p>
          ) : null}
          {enrichment.focus ? <p className="fb-headline">{enrichment.focus}</p> : null}
          <TextBlock label="이유" text={enrichment.why} />
          <TextBlock label="다시 쓸 때" text={enrichment.instruction} />
          <SentenceFrame en={enrichment.skeletonEn} ko={enrichment.skeletonKo} />
          <PhraseChips label="써 볼 표현" phrases={enrichment.phrases} />
        </div>
      ) : null}
      {refinements.length ? (
        <div className="fb-group" role="group" aria-label="다른 표현">
          <h5>다른 표현</h5>
          <ul className="chips">
            {refinements.map((item, index) => (
              <li key={index}>
                <strong lang="en">{item.expression}</strong>
                {item.meaningKo ? <span>{item.meaningKo}</span> : null}
                {item.guidance ? <span>{item.guidance}</span> : null}
                {item.example ? <span lang="en">{item.example}</span> : null}
                {item.exampleKo ? <span>{item.exampleKo}</span> : null}
                {item.meta.length ? <small>{item.meta.join(" · ")}</small> : null}
                {item.hiddenReason ? <small className="text-warning">학습자 화면에서 숨김: {item.hiddenReason}</small> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Section>
  );
}
