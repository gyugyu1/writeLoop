// 작문 중 학습자가 AI 코치에게 물은 내역. 문장·영어일기·지금 영어로 검수가 함께 쓴다.
import type { CoachInteractionItem } from "../../api/types";
import { Badge, TextBlock } from "../../components/ui";
import { formatDateTime } from "../../lib/format";
import { asArray, asObject, text } from "./feedbackModel";
import { PhraseChips } from "./parts";

const MATCH_LABELS: Record<string, string> = { EXACT: "직접 연결", SNAPSHOT: "원문 일치", TIME_WINDOW: "시간 근접" };
const STAGE_LABELS: Record<string, string> = { INITIAL: "첫 작성", REWRITE: "다시쓰기" };

export function CoachCountBadge({ count }: { count?: number }) {
  return count && count > 0 ? <Badge tone="info">코치 질문 {count}</Badge> : null;
}

/** 표현은 문자열이거나 객체(추천은 example, 사용은 exampleEn·matchedText)다. */
function phrases(value: unknown) {
  return asArray(value).flatMap((raw) => {
    if (typeof raw === "string") return raw.trim() ? [{ phrase: raw.trim(), meaningKo: "", example: "" }] : [];
    const item = asObject(raw);
    const phrase = text(item?.expression);
    if (!item || !phrase) return [];
    return [{ phrase, meaningKo: text(item.meaningKo), example: text(item.matchedText ?? item.exampleEn ?? item.example) }];
  });
}

export function CoachQuestionsSection({ items, emptyText }: { items?: CoachInteractionItem[]; emptyText?: string }) {
  if (!items?.length) return emptyText ? <p className="muted">{emptyText}</p> : null;
  return (
    <section className="feedback-section" aria-label="AI 코치 질문 내역">
      <h4>AI 코치에게 한 질문 {items.length}</h4>
      <ol className="coach-questions">
        {items.map((item) => (
          <li key={item.id} className="fb-card">
            <span className="badges">
              {item.answerAttemptNo ? <Badge>{item.answerAttemptNo}차</Badge> : null}
              {item.attemptContextType ? (
                <Badge>{STAGE_LABELS[item.attemptContextType] ?? item.attemptContextType}</Badge>
              ) : null}
              <Badge tone={item.matchType === "EXACT" ? "good" : "neutral"}>
                {MATCH_LABELS[item.matchType] ?? item.matchType}
              </Badge>
              <span className="muted">{formatDateTime(item.createdAt)}</span>
            </span>
            <TextBlock label="학습자 질문" text={item.userQuestion} />
            <TextBlock label="작성 중 문장" text={item.answerSnapshot} lang="en" />
            <TextBlock label="코치 답변" text={item.coachReply} />
            <PhraseChips label="추천 표현" phrases={phrases(item.expressions)} />
            <PhraseChips label="실제 사용 표현" phrases={phrases(item.usedExpressions)} />
            <small className="muted">
              응답 출처 {item.responseSource ?? "-"}
              {item.responseModel ? ` · ${item.responseModel}` : ""}
            </small>
          </li>
        ))}
      </ol>
    </section>
  );
}
