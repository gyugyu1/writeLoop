import { router, useLocalSearchParams } from "expo-router";
import { goToLobby } from "@/lib/lobby-navigation";
import { PracticeReceipt } from "@/components/saved-expression-practice";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import BottomBar from "@/components/loop-card/bottom-bar";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import { LoopCoinFlight, useLoopRewardMotion } from "@/components/loop-card/loop-coin-flight";
import StampRow, { type StampSlot } from "@/components/loop-card/stamp-row";
import { BalancePill } from "@/components/loop-card/top-pill-bar";
import { EmptyStatePanel, Fold } from "@/components/stamp-card/stamp-card-parts";
import { deleteWritingDraft } from "@/lib/api";
import { currentAuthGeneration } from "@/lib/auth-expiry";
import { buildAnswerComparison, type AnswerDiffSegment } from "@/lib/answer-diff";
import { useVillageBgmWritingScreen } from "@/lib/audio/use-village-bgm-writing";
import { clearIncompleteLoop } from "@/lib/incomplete-loop";
import { isDailyDifficulty } from "@/lib/practice";
import {
  clearPracticeFeedbackState,
  getPracticeFeedbackState,
  hydratePracticeFeedbackState,
  type PracticeFeedbackState
} from "@/lib/practice-feedback-state";
import { useSession } from "@/lib/session";
import type { DailyDifficulty } from "@/lib/types";
import { deleteLocalWritingDraft } from "@/lib/writing-drafts";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";
import SignInGate, { buildReturnPath } from "@/components/sign-in-gate";

// 질문에 답하기 완료 화면. 도장 카드의 완료 칸이 찍히는 화면이다.
// 보이는 것: 완료 도장과 받은 룹(서버 응답), 처음 답과 마지막 답 비교, 접어 둔 모범답안. 버튼은 '다른 질문'과 '로비로' 둘.

/**
 * 화면이 들어오는 전환(Android 기본 약 0.35초) 동안 완료 도장이 찍혀 버려 움직임이 안 보였다(2026-12-01 2차 촬영).
 * 도장과 동전 연출을 이만큼 늦게 시작한다
 */
export const COMPLETE_ENTER_MS = 350;

const COMPLETION_TITLE = "질문 하나를 끝냈어요";

function trimText(value?: string | null) {
  return value?.trim() ?? "";
}

function pickFirstNonEmpty(...values: (string | null | undefined)[]) {
  for (const value of values) {
    const trimmed = trimText(value);
    if (trimmed) {
      return trimmed;
    }
  }
  return "";
}

/** 비교 조각을 원래 띄어쓰기대로 잇는다. 띄어쓰기는 칠하지 않고 낱말만 칠한다 */
function DiffSegments({
  segments,
  changedStyle,
  changedTestID
}: {
  segments: AnswerDiffSegment[];
  changedStyle: typeof styles.removedText | typeof styles.addedText;
  changedTestID: string;
}) {
  return (
    <>
      {segments.map((segment, index) => (
        <Text key={`${index}-${segment.text}`}>
          {index > 0 && segment.spaceBefore ? " " : ""}
          {segment.changed ? (
            <Text style={changedStyle} testID={changedTestID}>
              {segment.text}
            </Text>
          ) : (
            segment.text
          )}
        </Text>
      ))}
    </>
  );
}

function AnswerComparisonBlocks({ initialAnswer, finalAnswer }: { initialAnswer?: string | null; finalAnswer: string }) {
  const comparison = useMemo(() => buildAnswerComparison(initialAnswer, finalAnswer), [finalAnswer, initialAnswer]);

  if (!comparison) {
    // 첫 답으로 바로 마쳤거나 처음 답과 같으면 비교할 것이 없어 마지막 답만 보인다
    return trimText(finalAnswer) ? (
      <View style={[styles.answerBlock, styles.finalBlock]} testID="complete-final-answer">
        <Text style={styles.answerLabel}>내 답</Text>
        <Text style={styles.answerText}>{trimText(finalAnswer)}</Text>
      </View>
    ) : null;
  }

  return (
    <View style={styles.comparison}>
      <View style={styles.answerBlock} testID="complete-initial-answer">
        <Text style={styles.answerLabel}>처음 답</Text>
        <Text style={[styles.answerText, styles.initialText]}>
          <DiffSegments
            segments={comparison.initialSegments}
            changedStyle={styles.removedText}
            changedTestID="answer-diff-removed"
          />
        </Text>
      </View>
      <View style={[styles.answerBlock, styles.finalBlock]} testID="complete-final-answer">
        <Text style={styles.answerLabel}>마지막 답</Text>
        <Text style={styles.answerText}>
          <DiffSegments
            segments={comparison.finalSegments}
            changedStyle={styles.addedText}
            changedTestID="answer-diff-added"
          />
        </Text>
      </View>
    </View>
  );
}

/** params의 숫자 글자. 0 이상의 정수가 아니면 null */
function readCount(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return null;
  }
  return Number(value);
}

function PracticeCompleteScreenContent() {
  // 마을에서 열었으면 마을 배경음악을 낮춰 이어 간다
  useVillageBgmWritingScreen();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    difficulty?: string;
    promptId?: string;
    loopNotice?: string;
    loopBalance?: string;
    loopEarned?: string;
  }>();
  // 도장 카드 화면에서 '완료하기'로 왔을 때만 있는 룹 적립 안내(서버 완료 응답의 값으로 만든 문구)
  const loopNotice = typeof params.loopNotice === "string" && params.loopNotice.trim() ? params.loopNotice : null;
  // 같은 때 넘겨받은 서버 완료 응답의 잔액·적립 룹. 잔액 알약과 동전 연출에만 쓴다(지급은 서버가 이미 했다)
  const loopBalance = readCount(params.loopBalance);
  const loopEarned = readCount(params.loopEarned) ?? 0;
  const rootRef = useRef<View>(null);
  const balanceRef = useRef<View>(null);
  const { shownBalance, flight, clearFlight, chipStyle } = useLoopRewardMotion({
    balance: loopBalance,
    earned: loopEarned,
    toRef: balanceRef,
    rootRef,
    startDelayMs: COMPLETE_ENTER_MS
  });
  const rawDifficulty = typeof params.difficulty === "string" ? params.difficulty : "";
  const requestedDifficulty: DailyDifficulty = isDailyDifficulty(rawDifficulty) ? rawDifficulty : "I";
  const requestedPromptId = typeof params.promptId === "string" ? params.promptId : "";
  const { currentUser } = useSession();
  const [feedbackState, setFeedbackState] = useState<PracticeFeedbackState | null>(() =>
    getPracticeFeedbackState(requestedDifficulty, requestedPromptId)
  );
  const [isHydratingFeedbackState, setIsHydratingFeedbackState] = useState(
    () => !getPracticeFeedbackState(requestedDifficulty, requestedPromptId)
  );
  const [isModelAnswerOpen, setIsModelAnswerOpen] = useState(false);

  useEffect(() => {
    const inMemoryState = getPracticeFeedbackState(requestedDifficulty, requestedPromptId);
    if (inMemoryState) {
      setFeedbackState(inMemoryState);
      setIsHydratingFeedbackState(false);
      return;
    }

    let cancelled = false;
    setIsHydratingFeedbackState(true);

    // 저장된 상태를 읽지 못해도 로딩을 끝낸다. 상태가 없으면 화면이 빈 상태 안내를 보여 준다.
    void hydratePracticeFeedbackState(requestedDifficulty, requestedPromptId)
      .catch(() => null)
      .then((nextState) => {
        if (cancelled) {
          return;
        }
        setFeedbackState(nextState);
        setIsHydratingFeedbackState(false);
      });

    return () => {
      cancelled = true;
    };
  }, [requestedDifficulty, requestedPromptId]);

  useEffect(() => {
    if (!feedbackState) {
      return;
    }

    const promptId = feedbackState.prompt.id;

    // 정리를 시작한 로그인 세대. 서버 초안을 지우는 사이 계정이 바뀌면(A 로그아웃 → B 로그인) 그 뒤 기기 초안을 지우지
    // 않는다. 늦게 부르면 새 계정의 같은 질문 초안을 지운다(2026-11-30)
    const generation = currentAuthGeneration();
    const clearCompletedDrafts = async () => {
      await clearIncompleteLoop();

      // 이어 쓰기를 지우는 사이 계정이 바뀌었으면 서버 초안도 지우지 않는다(새 계정의 토큰으로 지우게 된다)
      if (currentAuthGeneration() !== generation) {
        return;
      }
      if (currentUser) {
        await Promise.allSettled([deleteWritingDraft(promptId, "ANSWER"), deleteWritingDraft(promptId, "REWRITE")]);
      }

      if (currentAuthGeneration() !== generation) {
        return;
      }
      await Promise.allSettled([
        deleteLocalWritingDraft(promptId, "ANSWER"),
        deleteLocalWritingDraft(promptId, "REWRITE")
      ]);
    };

    void clearCompletedDrafts();
  }, [currentUser, feedbackState]);

  const submittedCount = feedbackState?.feedback.attemptNo ?? 0;
  const stampSlots = useMemo<StampSlot[]>(() => {
    const slots: StampSlot[] = [];
    for (let attempt = 1; attempt <= submittedCount; attempt += 1) {
      slots.push({ kind: "done", attempt });
    }
    slots.push({ kind: "finish", stamped: true });
    return slots;
  }, [submittedCount]);

  function handleGoToQuestions() {
    clearPracticeFeedbackState();
    router.replace({
      pathname: "/practice/[difficulty]",
      params: {
        difficulty: requestedDifficulty
      }
    });
  }

  function handleGoHome() {
    clearPracticeFeedbackState();
    goToLobby();
  }

  if (isHydratingFeedbackState) {
    return (
      <View style={[styles.safeArea, styles.centered, { paddingTop: insets.top }]}>
        <ActivityIndicator color={colors.accent} accessibilityLabel="불러오는 중" />
      </View>
    );
  }

  if (!feedbackState) {
    return (
      <View style={[styles.safeArea, styles.emptyShell, { paddingTop: insets.top }]}>
        <EmptyStatePanel
          title="완료 화면을 찾지 못했어요"
          body="방금 마친 질문 정보가 초기화되었을 수 있어요. 질문 목록으로 돌아가 다시 시작해 주세요."
          actionLabel="질문 목록으로 돌아가기"
          onAction={handleGoToQuestions}
        />
      </View>
    );
  }

  const { feedback, prompt } = feedbackState;
  const message = pickFirstNonEmpty(feedback.completionMessage, "도장 카드를 다 채웠어요.");
  const modelAnswer = pickFirstNonEmpty(feedback.visibleFeedback?.modelAnswer, feedback.modelAnswer);
  const modelAnswerKo = pickFirstNonEmpty(feedback.visibleFeedback?.modelAnswerKo, feedback.modelAnswerKo);

  return (
    <View ref={rootRef} style={[styles.safeArea, { paddingTop: insets.top }]}>
      {/* 잔액 알약이 있으면 스크롤 칸을 그 줄 아래에서 시작해, 내려도 글자가 알약 밑으로 지나가지 않는다(2026-12-01 2차 촬영) */}
      <ScrollView
        style={shownBalance !== null ? styles.scrollBelowBalance : null}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        testID="complete-scroll"
      >
        <Panel testID="complete-stamp-card">
          <Text style={styles.question}>{prompt.questionEn}</Text>
          <View style={styles.stamps}>
            <StampRow slots={stampSlots} justStampedFinish stampDelayMs={COMPLETE_ENTER_MS} />
          </View>
          <PracticeReceipt practice={feedback.savedExpressionPractice} />
          {loopNotice ? (
            <View
              accessible
              accessibilityLabel={loopNotice}
              style={styles.reward}
              testID="complete-loop-notice"
            >
              <Text style={styles.rewardText}>{loopNotice}</Text>
            </View>
          ) : null}
        </Panel>

        <MascotBubble>
          <Text style={styles.title} accessibilityRole="header">
            {COMPLETION_TITLE}
          </Text>
          <Text style={styles.message}>{message}</Text>
        </MascotBubble>

        <AnswerComparisonBlocks initialAnswer={feedbackState.initialAnswer} finalAnswer={feedbackState.answer} />

        {modelAnswer ? (
          <Fold
            title="모범답안"
            open={isModelAnswerOpen}
            onToggle={() => setIsModelAnswerOpen((current) => !current)}
            openLabel="모범답안 접기"
            closedLabel="모범답안 펼치기"
            testID="complete-model-answer"
          >
            <Text style={styles.modelAnswer}>{modelAnswer}</Text>
            {modelAnswerKo ? <Text style={styles.modelAnswerKo}>{modelAnswerKo}</Text> : null}
          </Fold>
        ) : null}
      </ScrollView>

      <BottomBar>
        <PillButton label="로비로" size="large" onPress={handleGoHome} />
        <PillButton
          label="다른 질문"
          variant="primary"
          size="large"
          onPress={handleGoToQuestions}
          style={styles.primary}
        />
      </BottomBar>
      {/* 새로 룹을 받았을 때만 위 오른쪽에 잔액 알약을 두고, 동전이 날아와 닿으면 알약이 살짝 흔들린 뒤 숫자가 서버 잔액까지
          올라간다. 화면 순서(질문이 먼저)를 지키려고 맨 뒤에 그려 위에 띄운다 */}
      {shownBalance !== null ? (
        <Animated.View
          style={[styles.balanceRow, { top: insets.top + space.sm }, chipStyle]}
          pointerEvents="box-none"
          testID="complete-loop-balance-chip"
        >
          <BalancePill balance={shownBalance} pillRef={balanceRef} testID="complete-loop-balance" />
        </Animated.View>
      ) : null}
      {flight ? <LoopCoinFlight from={flight.from} to={flight.to} earned={loopEarned} onDone={clearFlight} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.ground },
  // 적립 연출 때 위 오른쪽에 띄우는 잔액 알약 자리. 스크롤 칸은 이 줄 아래(scrollBelowBalance)에서 시작해 내용이 알약과 겹치지 않는다
  balanceRow: { position: "absolute", right: space.lg, flexDirection: "row" },
  scrollBelowBalance: { marginTop: space.sm + minTouch },
  centered: { alignItems: "center", justifyContent: "center" },
  emptyShell: { paddingHorizontal: space.lg, justifyContent: "center" },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.xxl,
    gap: space.lg
  },
  question: { ...type.question, color: colors.ink },
  stamps: { marginTop: space.xs },
  // 받은 룹은 눌리지 않는 안내라 알약 없이 도장 칸 줄 아래 caption 한 줄이다(DESIGN.md '보상 안내')
  reward: { marginTop: space.xs },
  rewardText: { ...type.caption, color: colors.inkSoft, fontFamily: fontFamilyFor("700") },
  title: { ...type.mission, color: colors.ink },
  message: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  comparison: { gap: space.md },
  answerBlock: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.sm
  },
  finalBlock: {
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line
  },
  answerLabel: { ...type.caption, color: colors.inkSoft, fontFamily: fontFamilyFor("700") },
  answerText: { ...type.body, color: colors.ink },
  initialText: { color: colors.inkSoft },
  removedText: {
    color: colors.removed,
    backgroundColor: colors.highlight,
    textDecorationLine: "line-through"
  },
  addedText: { color: colors.added, fontFamily: fontFamilyFor("700"), backgroundColor: "#E3F0DD" },
  modelAnswer: { ...type.body, color: colors.ink },
  modelAnswerKo: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkMute },
  primary: { flex: 1 }
});

// 로그인하지 않았으면 로그인 화면으로 보낸다(모바일은 게스트 쓰기가 없다. components/sign-in-gate.tsx)
export default function PracticeCompleteScreen() {
  const { difficulty, promptId } = useLocalSearchParams<{ difficulty?: string; promptId?: string }>();
  return (
    <SignInGate returnPath={buildReturnPath("/practice/complete", { difficulty, promptId })}>
      <PracticeCompleteScreenContent />
    </SignInGate>
  );
}
