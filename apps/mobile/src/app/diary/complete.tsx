import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import BottomBar from "@/components/loop-card/bottom-bar";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import StampRow from "@/components/loop-card/stamp-row";
import { EmptyStatePanel } from "@/components/stamp-card/stamp-card-parts";
import { getDiaryEntry } from "@/lib/api";
import { buildAnswerComparison, type AnswerDiffSegment } from "@/lib/answer-diff";
import { buildLoginHref } from "@/lib/login-redirect";
import { useSession } from "@/lib/session";
import type { DiaryEntry } from "@/lib/types";
import { useVillageBgmWritingScreen } from "@/lib/audio/use-village-bgm-writing";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";
import SignInGate, { buildReturnPath } from "@/components/sign-in-gate";

// 영어일기 완료 화면. 질문에 답하기 완료 화면과 같은 결: 완료 도장이 찍힌 판과 받은 룹, 라룹이 말풍선,
// 처음 쓴 일기와 마지막 일기 비교. 하단 버튼은 '일기 기록'과 '로비로' 둘이다.

const COMPLETION_TITLE = "영어일기를 끝냈어요";
const DEFAULT_MESSAGE = "오늘의 생각을 영어로 남겼어요. 짧아도 직접 쓴 기록이 쌓이고 있어요.";

function trimText(value?: string | null) {
  return value?.trim() ?? "";
}

function countWords(text: string) {
  const trimmed = trimText(text);
  return trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
}

function getLatestAttemptText(entry: DiaryEntry | null) {
  const latestAttempt = entry?.attempts?.[entry.attempts.length - 1];
  return latestAttempt?.diaryText ?? entry?.content ?? "";
}

/** 완료로 저장한 본문. 마지막 피드백 뒤에 고쳐 완료했을 수 있어 일기 본문을 먼저 쓴다 */
function getFinalText(entry: DiaryEntry | null) {
  return trimText(entry?.content) || trimText(getLatestAttemptText(entry));
}

function formatDiaryDate(value?: string | null) {
  if (!value) {
    return "오늘의 일기";
  }

  const matched = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!matched) {
    return value;
  }

  const [, year, month, day] = matched;
  return `${year}년 ${Number(month)}월 ${Number(day)}일`;
}

const IMPROVED_NOTE = "처음 쓴 일기에서 바꾼 곳은 아래에 칠해 두었어요.";

/**
 * 끝낸 일기의 말풍선 글. 피드백 요약(summaryKo)은 'me를 고치고 …'처럼 다음에 고칠 것까지 말해 끝낸 일기에 맞지 않아 쓰지 않는다.
 * 피드백의 잘한 점 하나와, 처음보다 고쳤으면 바꾼 곳 안내를 보인다(2026-12-01 화면 점검)
 */
function getCompletionMessage(entry: DiaryEntry | null, improved: boolean) {
  const attempts = entry?.attempts ?? [];
  const strength = attempts
    .map((attempt) => (attempt.feedback?.strengths ?? []).map(trimText).find(Boolean) ?? "")
    .filter(Boolean)
    .pop();
  const lines = [strength, improved ? IMPROVED_NOTE : ""].filter(Boolean);
  return lines.length > 0 ? lines.join(" ") : DEFAULT_MESSAGE;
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

function DiaryComparisonBlocks({ initialText, finalText }: { initialText: string; finalText: string }) {
  const comparison = useMemo(() => buildAnswerComparison(initialText, finalText), [finalText, initialText]);

  if (!comparison) {
    // 처음 쓴 글 그대로 마쳤으면 비교할 것이 없어 마지막 일기만 보인다
    return finalText ? (
      <View style={[styles.answerBlock, styles.finalBlock]} testID="diary-complete-final">
        <Text style={styles.answerLabel}>내 일기</Text>
        <Text style={styles.answerText}>{finalText}</Text>
      </View>
    ) : null;
  }

  return (
    <View style={styles.comparison}>
      <View style={styles.answerBlock} testID="diary-complete-initial">
        <Text style={styles.answerLabel}>처음 쓴 일기</Text>
        <Text style={[styles.answerText, styles.initialText]}>
          <DiffSegments
            segments={comparison.initialSegments}
            changedStyle={styles.removedText}
            changedTestID="answer-diff-removed"
          />
        </Text>
      </View>
      <View style={[styles.answerBlock, styles.finalBlock]} testID="diary-complete-final">
        <Text style={styles.answerLabel}>마지막 일기</Text>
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

function DiaryCompleteScreenContent() {
  // 마을에서 열었으면 마을 배경음악을 낮춰 이어 간다
  useVillageBgmWritingScreen();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ entryId?: string; loopNotice?: string }>();
  const { currentUser, isHydrating } = useSession();
  const entryId = typeof params.entryId === "string" ? params.entryId : "";
  // 일기 화면에서 이번에 받은 첫 피드백의 룹 적립 안내(서버 응답의 값으로 만든 문구). 없으면 룹 표시를 두지 않는다
  const loopNotice = typeof params.loopNotice === "string" && params.loopNotice.trim() ? params.loopNotice : null;
  const [entry, setEntry] = useState<DiaryEntry | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const finalText = useMemo(() => getFinalText(entry), [entry]);
  const initialText = trimText(entry?.attempts?.[0]?.diaryText);
  const wordCount = useMemo(() => countWords(finalText), [finalText]);
  const attemptCount = entry?.attempts?.length ?? 0;
  const isImproved = useMemo(() => buildAnswerComparison(initialText, finalText) !== null, [finalText, initialText]);
  const completionMessage = useMemo(() => getCompletionMessage(entry, isImproved), [entry, isImproved]);
  // 기본 제목('2026년 12월 4일의 일기')이 이미 날짜를 말하면 날짜 줄을 따로 두지 않는다
  const dateLabel = formatDiaryDate(entry?.entryDate);
  const diaryTitle = entry?.title?.trim() || "오늘의 영어일기";
  const showDate = !diaryTitle.includes(dateLabel);

  useEffect(() => {
    let cancelled = false;

    async function loadEntry() {
      if (isHydrating) {
        return;
      }

      if (!currentUser) {
        setIsLoading(false);
        return;
      }

      if (!entryId) {
        setError("완료한 일기를 찾지 못했어요.");
        setIsLoading(false);
        return;
      }

      try {
        setError("");
        setIsLoading(true);
        const nextEntry = await getDiaryEntry(entryId);
        if (!cancelled) {
          setEntry(nextEntry);
          if (!nextEntry) {
            setError("완료한 일기를 찾지 못했어요.");
          }
        }
      } catch (caughtError) {
        if (!cancelled) {
          setError(caughtError instanceof Error ? caughtError.message : "완료 화면 정보를 불러오지 못했어요.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadEntry();

    return () => {
      cancelled = true;
    };
  }, [currentUser, entryId, isHydrating]);

  function handleOpenDiary() {
    if (!entryId) {
      router.replace("/diary" as Href);
      return;
    }

    router.replace({
      pathname: "/diary/[entryId]",
      params: { entryId }
    } as Href);
  }

  function handleGoDiaryList() {
    router.replace("/diary" as Href);
  }

  function handleWriteAnotherDiary() {
    router.replace("/diary/write" as Href);
  }

  function handleGoHome() {
    router.replace("/" as Href);
  }

  if (isHydrating || isLoading) {
    return (
      <View style={[styles.safeArea, styles.centered, { paddingTop: insets.top }]}>
        <ActivityIndicator color={colors.accent} accessibilityLabel="불러오는 중" />
      </View>
    );
  }

  if (!currentUser) {
    return (
      <View style={[styles.safeArea, styles.emptyShell, { paddingTop: insets.top }]}>
        <EmptyStatePanel
          title="로그인이 필요해요"
          body="완료한 영어일기는 로그인 후 다시 확인할 수 있어요."
          actionLabel="로그인하기"
          onAction={() => router.replace(buildLoginHref("/diary"))}
        />
      </View>
    );
  }

  if (error || !entry) {
    return (
      <View style={[styles.safeArea, styles.emptyShell, { paddingTop: insets.top }]}>
        <EmptyStatePanel
          title="완료 화면을 찾지 못했어요"
          body={error || "방금 쓴 일기 정보가 초기화됐을 수 있어요."}
          actionLabel="일기 기록으로 가기"
          onAction={handleGoDiaryList}
        />
      </View>
    );
  }

  return (
    <View style={[styles.safeArea, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Panel testID="diary-complete-card" style={styles.card}>
          <View style={styles.cardTop}>
            <View style={styles.cardCopy}>
              {showDate ? <Text style={styles.date}>{dateLabel}</Text> : null}
              <Text style={styles.diaryTitle}>{diaryTitle}</Text>
              <Text style={styles.meta}>{`${wordCount}단어 · 피드백 ${attemptCount}번`}</Text>
            </View>
            <StampRow slots={[{ kind: "finish", stamped: true }]} justStampedFinish />
          </View>
          {loopNotice ? (
            <View accessible accessibilityLabel={loopNotice} style={styles.reward} testID="diary-complete-loop-notice">
              <Text style={styles.rewardText}>{loopNotice}</Text>
            </View>
          ) : null}
        </Panel>

        <MascotBubble>
          <Text style={styles.title} accessibilityRole="header">
            {COMPLETION_TITLE}
          </Text>
          <Text style={styles.message}>{completionMessage}</Text>
        </MascotBubble>

        <DiaryComparisonBlocks initialText={initialText} finalText={finalText} />

        <View style={styles.links}>
          <Pressable accessibilityRole="button" onPress={handleOpenDiary} style={styles.link}>
            <Text style={styles.linkText}>방금 쓴 일기 보기</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={handleWriteAnotherDiary} style={styles.link}>
            <Text style={styles.linkText}>새 일기 쓰기</Text>
          </Pressable>
        </View>
      </ScrollView>

      <BottomBar>
        <PillButton label="일기 기록" size="large" onPress={handleGoDiaryList} />
        <PillButton label="로비로" variant="primary" size="large" onPress={handleGoHome} style={styles.primary} />
      </BottomBar>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.ground },
  centered: { alignItems: "center", justifyContent: "center" },
  emptyShell: { paddingHorizontal: space.lg, justifyContent: "center" },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.xxl,
    gap: space.lg
  },
  card: { paddingVertical: space.lg, gap: space.sm },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
  cardCopy: { flex: 1, gap: space.xs },
  date: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  diaryTitle: { ...type.question, color: colors.ink },
  meta: { ...type.caption, color: colors.inkSoft },
  // 받은 룹은 눌리지 않는 안내라 알약 없이 완료 판 아래 caption 한 줄이다(DESIGN.md '보상 안내')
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
  links: { flexDirection: "row", justifyContent: "center", gap: space.lg },
  link: { minHeight: minTouch, justifyContent: "center", paddingHorizontal: space.md },
  linkText: { ...type.label, color: colors.inkSoft, textDecorationLine: "underline" },
  primary: { flex: 1 }
});

// 로그인하지 않았으면 로그인 화면으로 보낸다(모바일은 게스트 쓰기가 없다. components/sign-in-gate.tsx)
export default function DiaryCompleteScreen() {
  const { entryId } = useLocalSearchParams<{ entryId?: string }>();
  return (
    <SignInGate returnPath={buildReturnPath("/diary/complete", { entryId })}>
      <DiaryCompleteScreenContent />
    </SignInGate>
  );
}
