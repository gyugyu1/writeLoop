import { Text, View } from "react-native";
import { AttemptFeedbackDetail } from "@/components/stamp-card/attempt-feedback-detail";
import { AttemptArrow } from "@/components/stamp-card/stamp-card-parts";
import { styles as stampStyles } from "@/components/stamp-card/stamp-card-styles";
import type { HistoryAttempt, HistorySession } from "@/lib/types";
import { buildHistoryFeedbackState, formatHistoryTime, getHistoryWordCount } from "./records-helpers";

export function HistoryAttemptDetail({
  session,
  attempt,
  attempts,
  onSelectAttempt
}: {
  session: HistorySession;
  attempt: HistoryAttempt;
  /** 차수 순으로 늘어놓은 이 질문의 답 전부. 둘 이상이면 화살표로 오간다 */
  attempts: HistoryAttempt[];
  onSelectAttempt: (attemptNo: number) => void;
}) {
  const index = attempts.findIndex((item) => item.id === attempt.id);
  const previousAttemptNo = index > 0 ? attempts[index - 1].attemptNo : null;
  const nextAttemptNo = index >= 0 && index < attempts.length - 1 ? attempts[index + 1].attemptNo : null;
  const label = `${attempt.attemptNo}차에 쓴 답`;

  return (
    <AttemptFeedbackDetail
      feedbackState={buildHistoryFeedbackState(session, attempt)}
      answerHeading={
        <>
          {attempts.length > 1 ? (
            <View style={stampStyles.lastAnswerHeader}>
              <Text style={[stampStyles.lastAnswerLabel, stampStyles.lastAnswerHeaderLabel]} accessibilityLiveRegion="polite">
                {label}
              </Text>
              <AttemptArrow direction="previous" targetAttemptNo={previousAttemptNo} onPress={onSelectAttempt} />
              <AttemptArrow direction="next" targetAttemptNo={nextAttemptNo} onPress={onSelectAttempt} />
            </View>
          ) : (
            <Text style={stampStyles.lastAnswerLabel}>{label}</Text>
          )}
          <Text style={stampStyles.questionMeta}>
            {`${formatHistoryTime(attempt.createdAt)} · ${getHistoryWordCount(attempt.answerText)}단어`}
          </Text>
        </>
      }
    />
  );
}
