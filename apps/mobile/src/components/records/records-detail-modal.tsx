import { useMemo } from "react";
import { Modal, ScrollView, Text, View } from "react-native";
import BottomBar from "@/components/loop-card/bottom-bar";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import StampRow from "@/components/loop-card/stamp-row";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import { VisiblePracticeFeedbackContent } from "@/components/visible-practice-feedback-content";
import { getDifficultyLabel } from "@/lib/difficulty";
import type { HistorySession } from "@/lib/types";
import {
  buildSessionStampSlots,
  getLatestAttempt,
  formatHistoryTime,
  getHistoryWordCount,
  getAttemptCardLabel
} from "./records-helpers";
import { styles } from "./records-styles";

// 작문 기록 상세 창: 질문 도장 카드(찍힌 차수와 완료 칸), 차수 순서대로 쓴 답과 그때 피드백, 닫기와 이어 쓰기.
// 도장 카드 화면의 '찍힌 도장 다시 보기' 창과 같은 모양이다(같은 피드백 부품을 쓴다).
export type HistorySessionDetailModalProps = {
  onClose: () => void;
  onResume: (session: HistorySession) => void;
  session: HistorySession | null;
};

export function HistorySessionDetailModal({
  onClose,
  onResume,
  session
}: HistorySessionDetailModalProps) {
  const orderedAttempts = useMemo(
    () =>
      session
        ? [...session.attempts].sort(
            (left, right) =>
              left.attemptNo - right.attemptNo ||
              new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()
          )
        : [],
    [session]
  );

  const latestAttempt = useMemo(() => (session ? getLatestAttempt(session) : null), [session]);
  const stampSlots = useMemo(() => (session ? buildSessionStampSlots(session) : []), [session]);
  if (!session) {
    return null;
  }

  const canResume = session.status !== "COMPLETED" && Boolean(latestAttempt?.visibleFeedback);

  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={onClose}
    >
      {/* 아래 고정 줄이 있으면 그 줄이 아래 안전 영역을 맡는다 */}
      <ModalSafeAreaView style={styles.modalSafeArea} edges={canResume ? ["top"] : ["top", "bottom"]}>
        <View style={styles.modalHeader}>
          <View style={styles.modalHeaderCopy}>
            <Text style={styles.modalTitle} accessibilityRole="header">
              질문 기록
            </Text>
          </View>
          <PillButton label="닫기" onPress={onClose} />
        </View>

        <ScrollView contentContainerStyle={styles.modalContent} showsVerticalScrollIndicator={false}>
          <View style={styles.sessionDetailStack}>
            <Panel style={styles.promptCard}>
              <View style={styles.chipRow}>
                <View style={styles.topicChip}>
                  <Text style={styles.topicChipText}>{session.topic}</Text>
                </View>
                <View style={styles.neutralChip}>
                  <Text style={styles.neutralChipText}>
                    {getDifficultyLabel(session.difficulty)}
                  </Text>
                </View>
              </View>
              <Text style={styles.promptQuestionEn}>{session.questionEn}</Text>
              <Text style={styles.promptQuestionKo}>{session.questionKo}</Text>
              {stampSlots.length > 0 ? (
                <View style={styles.cardStamps}>
                  <StampRow slots={stampSlots} />
                </View>
              ) : null}
            </Panel>

            <View style={styles.detailHeader}>
              <Text style={styles.detailTitle}>이 질문에 남긴 답변</Text>
              <Text style={styles.detailMeta}>{`${orderedAttempts.length}개 시도`}</Text>
            </View>

            <View style={styles.attemptStack}>
              {orderedAttempts.map((attempt) => {
                const isLatest = latestAttempt?.id === attempt.id;

                return (
                  <View key={attempt.id} style={styles.attemptCard}>
                    <View style={styles.attemptHeader}>
                      <View style={styles.attemptHeaderCopy}>
                        <View style={styles.attemptChipRow}>
                          <Text style={styles.attemptTypeChipText}>{getAttemptCardLabel(attempt)}</Text>
                          {isLatest ? (
                            <View style={styles.latestChip}>
                              <Text style={styles.latestChipText}>마지막 답변</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.attemptMeta}>
                          {`${formatHistoryTime(attempt.createdAt)} · ${getHistoryWordCount(attempt.answerText)}단어`}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.attemptAnswerBlock}>
                      <Text style={styles.attemptAnswer}>{attempt.answerText}</Text>
                    </View>
                    <VisiblePracticeFeedbackContent
                      snapshot={attempt.visibleFeedback}
                      learnerAnswer={attempt.answerText}
                    />
                  </View>
                );
              })}
            </View>
          </View>
        </ScrollView>

        {canResume ? (
          <BottomBar>
            <PillButton
              label={session.status === "READY_TO_FINISH" ? "완료 화면으로 이어가기" : "이어서 다시 쓰기"}
              variant="primary"
              size="large"
              onPress={() => onResume(session)}
              style={styles.resumeSessionButton}
            />
          </BottomBar>
        ) : null}
      </ModalSafeAreaView>
    </Modal>
  );
}
