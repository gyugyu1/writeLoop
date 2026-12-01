import { useMemo, useState } from "react";
import { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import { Modal, ScrollView, Text, View } from "react-native";
import BottomBar from "@/components/loop-card/bottom-bar";
import PillButton from "@/components/loop-card/pill-button";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import { QuestionStampCard } from "@/components/stamp-card/stamp-card-parts";
import { getDifficultyLabel } from "@/lib/difficulty";
import type { HistorySession } from "@/lib/types";
import { HistoryAttemptDetail } from "./history-attempt-detail";
import { buildHistoryPrompt, buildSessionStampSlots, getLatestAttempt } from "./records-helpers";
import { styles } from "./records-styles";

// 작문 기록 상세 창: 연습 완료 화면과 같은 부품으로 보인다(2026-12-01 화면 점검 6).
// 도장 카드(질문·해석·난이도·찍힌 차수와 완료 칸) → 고른 차수의 'N차에 쓴 답' 묶음(화살표로 1차부터 마지막 차수까지 오감)과
// 그때 받은 피드백 → 아래 고정 줄의 이어 쓰기. 처음엔 마지막 차수를 보이고, 도장을 눌러도 그 차수로 바꾼다.
export type HistorySessionDetailModalProps = {
  onClose: () => void;
  onResume: (session: HistorySession) => void;
  session: HistorySession | null;
};

export function HistorySessionDetailModal({ onClose, onResume, session }: HistorySessionDetailModalProps) {
  if (!session) {
    return null;
  }

  const latestAttempt = getLatestAttempt(session);
  const canResume = session.status !== "COMPLETED" && Boolean(latestAttempt?.visibleFeedback);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      {/* 아래 고정 줄이 있으면 그 줄이 아래 안전 영역을 맡는다 */}
      <ModalSafeAreaView style={styles.modalSafeArea} edges={canResume ? ["top"] : ["top", "bottom"]}>
        <View style={[styles.modalHeader, sheetHeaderRow]}>
          <SheetCloseButton onPress={onClose} />
          <View style={styles.modalHeaderCopy}>
            <Text style={styles.modalTitle} accessibilityRole="header">
              질문 기록
            </Text>
          </View>
        </View>

        {/* 다른 기록을 열면 고른 차수·펼친 칸을 처음부터 */}
        <HistorySessionDetailContent key={session.sessionId} session={session} />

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

function HistorySessionDetailContent({ session }: { session: HistorySession }) {
  const orderedAttempts = useMemo(
    () =>
      [...session.attempts].sort(
        (left, right) =>
          left.attemptNo - right.attemptNo ||
          new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()
      ),
    [session]
  );
  const stampSlots = useMemo(() => buildSessionStampSlots(session), [session]);
  const prompt = useMemo(() => buildHistoryPrompt(session), [session]);
  const [selectedAttemptNo, setSelectedAttemptNo] = useState<number | null>(null);
  const [isTranslationVisible, setIsTranslationVisible] = useState(true);

  const selectedAttempt =
    orderedAttempts.find((attempt) => attempt.attemptNo === selectedAttemptNo) ??
    orderedAttempts[orderedAttempts.length - 1] ??
    null;
  const canPressAttempt = (attemptNo: number) => orderedAttempts.some((attempt) => attempt.attemptNo === attemptNo);

  return (
    <ScrollView contentContainerStyle={styles.modalContent} showsVerticalScrollIndicator={false}>
      <View style={styles.sessionDetailStack}>
        <QuestionStampCard
          prompt={prompt}
          isTranslationVisible={isTranslationVisible}
          onToggleTranslation={() => setIsTranslationVisible((current) => !current)}
          slots={stampSlots}
          justStampedAttempt={null}
          onPressAttempt={setSelectedAttemptNo}
          canPressAttempt={canPressAttempt}
          rewardLabel={session.status === "COMPLETED" ? "완료했어요" : ""}
          meta={`난이도 ${getDifficultyLabel(session.difficulty)}`}
        />

        {selectedAttempt ? (
          <HistoryAttemptDetail
            // 차수를 바꾸면 펼친 칸을 접은 채로 시작한다
            key={selectedAttempt.id}
            session={session}
            attempt={selectedAttempt}
            attempts={orderedAttempts}
            onSelectAttempt={setSelectedAttemptNo}
          />
        ) : null}
      </View>
    </ScrollView>
  );
}
