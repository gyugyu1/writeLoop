// 영어일기 한 차수에 학습자가 모바일에서 본 피드백 화면(diary-feedback-panel.tsx)을 같은 순서·규칙·문구로 옮긴 것.
// 모바일에 안 보이는 백엔드 값은 아래 접이식에 따로 둔다. 옛 기록은 저장 열에서 채운다.
import type { DiaryReviewAttempt } from "../../api/types";
import { TextBlock } from "../../components/ui";
import { diffWords, type DiffPart } from "./diff";
import { asArray, asObject, text, textList, type Json } from "./feedbackModel";
import { BulletList, PhraseChips, RawJson } from "./parts";

const HEADLINES: Record<string, string> = {
  DIARY_TOO_SHORT: "조금만 더 쓰면 좋은 일기가 돼요",
  DIARY_NOT_ENGLISH: "쉬운 영어 문장으로 옮겨보면 좋아요",
  DIARY_GRAMMAR_BLOCKING: "의미가 보이도록 문장을 먼저 정리했어요",
  DIARY_FLOW_THIN: "일기의 흐름을 더 살릴 수 있어요",
  DIARY_NATURAL_COMPLETE: "이미 자연스러운 일기예요"
};

function first(...values: unknown[]) {
  return values.map(text).find(Boolean) ?? "";
}

function objects(value: unknown): Json[] {
  return asArray(value)
    .map(asObject)
    .filter((item) => item !== null);
}

const expressionKey = (value: unknown) => text(value).replace(/\s+/g, " ").toLowerCase();

function toPhrase(item: Json) {
  return {
    phrase: text(item.expression),
    meaningKo: [text(item.meaningKo), text(item.usageTipKo)].filter(Boolean).join(" · "),
    example: text(item.exampleEn)
  };
}

function Marked({ value, parts, mark }: { value: string; parts?: DiffPart[]; mark: "del" | "ins" }) {
  const Mark = mark;
  return (
    <p className="diff" lang="en">
      {parts
        ? parts.map((part, index) => (part.changed ? <Mark key={index}>{part.text}</Mark> : <span key={index}>{part.text}</span>))
        : value}
    </p>
  );
}

function FixPoint({ point, index, finished }: { point: Json; index: number; finished: boolean }) {
  const original = text(point.originalText);
  const revised = text(point.revisedText);
  const diff = original && revised && original !== revised ? diffWords(original, revised) : null;
  return (
    <li>
      <strong>{first(point.title, `포인트 ${index + 1}`)}</strong>
      {original ? <Marked value={original} parts={diff?.before} mark="del" /> : null}
      {text(point.reasonKo) ? <p>{text(point.reasonKo)}</p> : null}
      {original && revised ? (
        <span className="text-label">
          고친 문장{finished ? null : <small className="muted"> · 모바일: 펼치기 전 숨김</small>}
        </span>
      ) : null}
      {revised ? <Marked value={revised} parts={diff?.after} mark="ins" /> : null}
      {text(point.exampleEn) ? <p lang="en">{text(point.exampleEn)}</p> : null}
    </li>
  );
}

export function DiaryFeedbackView({ attempt, finished }: { attempt: DiaryReviewAttempt; finished: boolean }) {
  const payload = asObject(attempt.feedbackPayload);
  const flow = asObject(payload?.diaryFlow);
  const band = first(payload?.diaryAnswerBand, attempt.answerBand);
  const summary = first(payload?.summaryKo, flow?.commentKo, attempt.feedbackSummary);
  const strengths = textList(payload ? payload.strengths : attempt.strengths);

  const allPoints = asArray(payload ? payload.fixPoints : attempt.corrections).map(
    (raw): Json => asObject(raw) ?? { reasonKo: text(raw) }
  );
  // 모바일 getDiaryFixPoints: 제목·설명이 있거나, 원문 없이 고친 문장만 있는 항목만 보인다.
  const visiblePoints = allPoints.filter(
    (point) => first(point.title, point.reasonKo) || (!text(point.originalText) && text(point.revisedText))
  );
  const fixPoints = visiblePoints.slice(0, 5);
  const omittedPoints = allPoints.filter((point) => !fixPoints.includes(point));

  const used = objects(payload?.usedDiaryExpressions);
  const seen = new Set(used.map((item) => expressionKey(item.expression)));
  const expressions = objects(payload?.diaryExpressions).filter((item) => {
    const key = expressionKey(item.expression);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const mission = payload ? asObject(payload.nextDiaryMission) : { instructionKo: attempt.rewriteChallenge };
  const missionText = first(mission?.instructionKo, mission?.titleKo);
  const starter = finished ? "" : text(mission?.starterEn);
  const ideas = objects(payload?.rewriteIdeas).filter((idea) => first(idea.title, idea.meaningKo, idea.noteKo, idea.exampleEn));
  const tips = textList(flow?.connectionTips);
  const flowRows: [string, unknown][] = [
    ["총평", flow?.commentKo],
    ["시간 흐름", flow?.timeFlow],
    ["감정", flow?.emotion],
    ["세부 묘사", flow?.detail],
    ["돌아보기", flow?.reflection]
  ];
  const model = first(payload?.modelDiary, attempt.modelAnswer);

  return (
    <div className="feedback">
      <section className="fb-card" aria-label="라룹이 머리글">
        <p className="fb-headline">{HEADLINES[band] ?? "일기를 더 자연스럽게 다듬었어요"}</p>
        {summary ? <p>{summary}</p> : null}
      </section>
      {strengths.length ? (
        <section className="fb-card" aria-label="좋았던 점">
          <h4>좋았던 점</h4>
          <ul>
            {strengths.slice(0, 3).map((strength, index) => (
              <li key={index}>{strength}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {fixPoints.length ? (
        <section className="fb-card fb-mission" aria-label="이번에 고칠 곳">
          <h4>이번에 고칠 곳</h4>
          <ul className="corrections">
            {fixPoints.map((point, index) => (
              <FixPoint key={index} point={point} index={index} finished={finished} />
            ))}
          </ul>
        </section>
      ) : null}
      {expressions.length ? (
        <section className="fb-card" aria-label="써 볼 표현">
          <PhraseChips label="써 볼 표현" phrases={expressions.slice(0, 6).map(toPhrase)} />
        </section>
      ) : null}
      {missionText || starter || ideas.length ? (
        <section
          className={finished ? "fb-card fb-model" : "fb-card fb-mission"}
          aria-label={finished ? "지난 미션" : "다시 써보기 미션"}
        >
          <h4>{finished ? "지난 미션" : "다시 써보기 미션"}</h4>
          {missionText ? <p>{missionText}</p> : null}
          {starter ? <p lang="en">{starter}</p> : null}
          {ideas.length ? (
            <details className="ideas" open={band === "DIARY_NOT_ENGLISH"}>
              <summary>다른 아이디어 보기 ({ideas.length})</summary>
              <div className="fb-body">
                <span className="text-label">다시 쓸 때 붙여볼 아이디어</span>
                {ideas.map((idea, index) => (
                  <div key={index}>
                    <strong>{first(idea.title, idea.meaningKo, `아이디어 ${index + 1}`)}</strong>
                    {text(idea.noteKo) ? <p>{text(idea.noteKo)}</p> : null}
                    {text(idea.exampleEn) ? <p lang="en">{text(idea.exampleEn)}</p> : null}
                  </div>
                ))}
              </div>
            </details>
          ) : null}
        </section>
      ) : null}
      <details className="raw-json backend-only">
        <summary>모바일 미노출 백엔드 상세</summary>
        <div className="fb-body">
          <TextBlock label="finishable" text={payload ? String(payload.finishable === true) : ""} />
          <TextBlock label="diaryAnswerBand" text={band} />
          <BulletList label="safetyFlags" items={textList(payload?.safetyFlags)} />
          <TextBlock label="고친 일기(correctedDiary)" text={text(payload?.correctedDiary)} lang="en" />
          <TextBlock label="이렇게도 써 볼 수 있어요(modelDiary)" text={model} lang="en" />
          <TextBlock label="modelDiaryKo" text={text(payload?.modelDiaryKo)} />
          <PhraseChips label="사용한 표현(usedDiaryExpressions)" phrases={used.map(toPhrase)} />
          {flowRows.some(([, value]) => text(value)) || tips.length ? (
            <div className="fb-group" role="group" aria-label="흐름 피드백(diaryFlow)">
              <span className="text-label">흐름 피드백(diaryFlow)</span>
              {flowRows.map(([label, value]) => (
                <TextBlock key={label} label={label} text={text(value)} />
              ))}
              <BulletList label="연결 팁" items={tips} />
            </div>
          ) : null}
          <BulletList label="생략된 좋았던 점" items={strengths.slice(3)} />
          {omittedPoints.length ? (
            <BulletList
              label="생략된 고칠 곳"
              items={omittedPoints.map((point) =>
                [point.title, point.originalText, point.revisedText, point.reasonKo, point.exampleEn]
                  .map(text)
                  .filter(Boolean)
                  .join(" · ")
              )}
            />
          ) : null}
          <PhraseChips label="생략된 표현" phrases={expressions.slice(6).map(toPhrase)} />
          <TextBlock label="미션 초점(focus)" text={text(mission?.focus)} />
          <TextBlock label="미션 제목(titleKo)" text={text(mission?.titleKo)} />
          {finished ? <TextBlock label="미션 시작 문장(starterEn)" text={text(mission?.starterEn)} lang="en" /> : null}
          {payload ? <RawJson value={payload} /> : null}
        </div>
      </details>
    </div>
  );
}
