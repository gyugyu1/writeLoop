// 영어일기 한 차수에 학습자가 받은 피드백 화면. feedbackPayload를 우선하고 빠진 항목은 시도의 저장 열에서 채운다.
import type { DiaryReviewAttempt } from "../../api/types";
import { Badge, TextBlock } from "../../components/ui";
import { asArray, asObject, text, textList } from "./feedbackModel";
import { BeforeAfter, BulletList, PhraseChips, RawJson, Section } from "./parts";

function objects(value: unknown) {
  return asArray(value)
    .map(asObject)
    .filter((item) => item !== null);
}

function expressions(value: unknown) {
  return objects(value).map((item) => ({
    phrase: text(item.expression),
    meaningKo: [text(item.meaningKo), text(item.usageTipKo), textList(item.tags).join(", ")].filter(Boolean).join(" · "),
    example: text(item.exampleEn)
  }));
}

export function DiaryFeedbackView({ attempt }: { attempt: DiaryReviewAttempt }) {
  const payload = asObject(attempt.feedbackPayload);
  const summary = text(payload?.summaryKo) || text(attempt.feedbackSummary);
  const strengths = textList(payload?.strengths);
  const fixPoints = asArray(payload?.fixPoints);
  const points = fixPoints.length ? fixPoints : asArray(attempt.corrections);
  const corrected = text(payload?.correctedDiary);
  const model = text(payload?.modelDiary) || text(attempt.modelAnswer);
  const modelKo = text(payload?.modelDiaryKo);
  const ideas = objects(payload?.rewriteIdeas);
  const recommended = expressions(payload?.diaryExpressions);
  const used = expressions(payload?.usedDiaryExpressions);
  const mission = asObject(payload?.nextDiaryMission);
  const missionLines = [mission?.titleKo, mission?.instructionKo, mission?.starterEn, mission?.focus].map(text);
  const [missionTitle, instruction, starter, focus] = missionLines;
  const challenge = missionLines.some(Boolean) ? "" : text(attempt.rewriteChallenge);
  const flow = asObject(payload?.diaryFlow);
  const flowRows = [
    ["총평", flow?.commentKo],
    ["시간 흐름", flow?.timeFlow],
    ["감정", flow?.emotion],
    ["세부 묘사", flow?.detail],
    ["돌아보기", flow?.reflection]
  ].map(([label, value]) => [label as string, text(value)] as const);
  const tips = textList(flow?.connectionTips);

  return (
    <div className="feedback">
      {payload ? (
        <div className="badges">
          <Badge tone={payload.finishable === true ? "good" : "warning"}>
            {payload.finishable === true ? "완료 가능(finishable)" : "다시 쓰기 필요"}
          </Badge>
          {text(payload.diaryAnswerBand) ? <Badge>{text(payload.diaryAnswerBand)}</Badge> : null}
        </div>
      ) : null}
      <TextBlock label="피드백 요약" text={summary} />
      <BulletList label="잘한 점" items={strengths.length ? strengths : textList(attempt.strengths)} />
      {corrected ? (
        <Section title="고친 일기" tone="answer">
          <p className="answer" lang="en">
            {corrected}
          </p>
        </Section>
      ) : null}
      {points.length ? (
        <Section title="고칠 곳" tone="mission">
          <ul className="corrections">
            {points.map((raw, index) => {
              const item = asObject(raw);
              if (!item) return <li key={index}>{text(raw)}</li>;
              return (
                <li key={index}>
                  <small>{text(item.title) || text(item.kind)}</small>
                  <BeforeAfter before={text(item.originalText)} after={text(item.revisedText)} />
                  {text(item.reasonKo) ? <p>{text(item.reasonKo)}</p> : null}
                  {text(item.exampleEn) ? <p lang="en">{text(item.exampleEn)}</p> : null}
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}
      {model ? (
        <Section title="이렇게도 써 볼 수 있어요" tone="model" foldable>
          <p lang="en">{model}</p>
          {modelKo ? <p className="muted">{modelKo}</p> : null}
        </Section>
      ) : null}
      {ideas.length ? (
        <Section title="다시 쓸 때 붙여볼 아이디어" tone="refine" foldable>
          <ul className="chips">
            {ideas.map((idea, index) => (
              <li key={index}>
                <strong>{text(idea.title)}</strong>
                <span>{text(idea.meaningKo)}</span>
                <span>{text(idea.noteKo)}</span>
                <span lang="en">{text(idea.exampleEn)}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      <PhraseChips label="추천 표현" phrases={recommended} />
      <PhraseChips label="사용한 표현" phrases={used} />
      {missionLines.some(Boolean) || challenge ? (
        <Section title="다음 일기 미션" tone="mission">
          {missionTitle ? <p className="fb-headline">{missionTitle}</p> : null}
          {instruction ? <p>{instruction}</p> : null}
          {starter ? <p lang="en">{starter}</p> : null}
          <TextBlock label="초점" text={focus} />
          {challenge ? <p>{challenge}</p> : null}
        </Section>
      ) : null}
      {flowRows.some(([, value]) => value) || tips.length ? (
        <Section title="흐름 피드백" tone="refine">
          {flowRows.map(([label, value]) => (
            <TextBlock key={label} label={label} text={value} />
          ))}
          <BulletList label="연결 팁" items={tips} />
        </Section>
      ) : null}
      <BulletList label="safetyFlags" items={textList(payload?.safetyFlags)} />
      {payload ? <RawJson value={payload} /> : null}
    </div>
  );
}
