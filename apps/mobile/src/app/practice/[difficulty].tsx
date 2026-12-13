import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SkeletonBox } from "@/components/skeleton-box";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import TopPillBar from "@/components/loop-card/top-pill-bar";
import { getDailyPrompts, trackDailyPromptClick } from "@/lib/api";
import { getDifficultyLabel } from "@/lib/difficulty";
import { getOrCreateGuestId } from "@/lib/guest-id";
import { saveLastDifficulty } from "@/lib/last-difficulty";
import { isDailyDifficulty } from "@/lib/practice";
import { getVisibleTopicLabel } from "@/lib/topic-label";
import type { DailyDifficulty, DailyPromptRecommendation } from "@/lib/types";
import { colors, minTouch, radius, space, type } from "@/theme/loop-card";
import SignInGate, { buildReturnPath } from "@/components/sign-in-gate";

// 질문 목록 화면. 홈 질문 판의 '다른 질문 보기'와 완료 화면의 '다른 질문'이 오는 곳이다.
// 질문 하나하나를 작은 도장 카드로 보이고, 카드를 누르면 그 질문으로 도장 카드 화면(/practice/write)에 간다.

type ListPrompt = DailyPromptRecommendation["prompts"][number];

const LOAD_ERROR = "오늘의 질문을 불러오지 못했어요.";
const REFRESH_ERROR = "새 질문을 불러오지 못했어요.";
const REFRESH_EMPTY_ERROR = "새 질문을 아직 불러오지 못했어요.";
const EMPTY_MESSAGE = "이 난이도의 질문이 아직 준비되지 않았어요.";

const START_ICON = { ios: "chevron.right", android: "chevron_right", web: "chevron_right" } as const;

function messageOf(caughtError: unknown, fallback: string) {
  return caughtError instanceof Error && caughtError.message ? caughtError.message : fallback;
}

function PracticeQuestionScreenContent() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ difficulty?: string }>();
  const rawDifficulty = typeof params.difficulty === "string" ? params.difficulty : "";
  const requestedDifficulty: DailyDifficulty = isDailyDifficulty(rawDifficulty) ? rawDifficulty : "I";
  const difficultyLabel = getDifficultyLabel(requestedDifficulty);

  useEffect(() => {
    void saveLastDifficulty(rawDifficulty);
  }, [rawDifficulty]);

  const [recommendation, setRecommendation] = useState<DailyPromptRecommendation | null>(null);
  const [revealedTranslations, setRevealedTranslations] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshingQuestions, setIsRefreshingQuestions] = useState(false);
  // 처음 불러오기 오류(목록이 없음)와 새 질문 받기 오류(지금 목록은 그대로)를 나눠 둔다.
  // 처음 불러오기가 실패하면 빈 목록 안내를 함께 띄우지 않고 오류와 다시 불러오기만 보인다.
  const [loadError, setLoadError] = useState("");
  const [refreshError, setRefreshError] = useState("");

  const prompts = recommendation?.prompts ?? [];
  const featuredPromptId = recommendation?.featured?.prompt?.id ?? null;

  const loadPrompts = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadError("");
      setRefreshError("");
      const guestId = await getOrCreateGuestId();
      const nextRecommendation = await getDailyPrompts(requestedDifficulty, guestId);
      setRecommendation(nextRecommendation);
      setRevealedTranslations({});
    } catch (caughtError) {
      setRecommendation(null);
      setLoadError(messageOf(caughtError, LOAD_ERROR));
    } finally {
      setIsLoading(false);
    }
  }, [requestedDifficulty]);

  useEffect(() => {
    void loadPrompts();
  }, [loadPrompts]);

  function togglePromptTranslation(promptId: string) {
    setRevealedTranslations((current) => ({
      ...current,
      [promptId]: !current[promptId]
    }));
  }

  function handleStartPrompt(prompt: ListPrompt) {
    void (async () => {
      const guestId = await getOrCreateGuestId();
      await trackDailyPromptClick(prompt.id, guestId || undefined);
    })().catch(() => undefined);

    router.push({
      pathname: "/practice/write",
      params: {
        difficulty: requestedDifficulty,
        promptId: prompt.id
      }
    });
  }

  async function handleRefreshPromptList() {
    try {
      setIsRefreshingQuestions(true);
      setRefreshError("");

      const guestId = await getOrCreateGuestId();
      const excludePromptIds = prompts.map((prompt) => prompt.id);
      const nextRecommendation = await getDailyPrompts(requestedDifficulty, guestId, excludePromptIds);

      if (!nextRecommendation.prompts.length) {
        throw new Error(REFRESH_EMPTY_ERROR);
      }

      setRecommendation(nextRecommendation);
      setRevealedTranslations({});
    } catch (caughtError) {
      setRefreshError(messageOf(caughtError, REFRESH_ERROR));
    } finally {
      setIsRefreshingQuestions(false);
    }
  }

  function renderBody() {
    if (isLoading) {
      return (
        <View accessible accessibilityRole="progressbar" accessibilityState={{ busy: true }} accessibilityLabel="질문을 불러오는 중" style={styles.list}>
          {[0, 1, 2].map((row) => (
            <Panel key={row} tone="flat" style={styles.skeletonCard}>
              <SkeletonBox height={space.xl} width="85%" />
              <SkeletonBox height={space.lg} width="45%" />
            </Panel>
          ))}
        </View>
      );
    }

    if (prompts.length === 0) {
      const retry = <PillButton label="다시 불러오기" variant="primary" size="large" onPress={() => void loadPrompts()} />;
      if (loadError) return retry;
      return (
        <Panel style={styles.statePanel} testID="question-list-state">
          <Text style={styles.stateText}>{EMPTY_MESSAGE}</Text>
          {retry}
        </Panel>
      );
    }

    return (
      <>
        <View style={styles.list}>
          {prompts.map((prompt) => (
            <QuestionCard
              key={prompt.id}
              prompt={prompt}
              isFeatured={prompt.id === featuredPromptId}
              isTranslationVisible={Boolean(revealedTranslations[prompt.id])}
              onToggleTranslation={() => togglePromptTranslation(prompt.id)}
              onStart={() => handleStartPrompt(prompt)}
            />
          ))}
        </View>
        <PillButton
          label="새 질문 보기"
          onPress={() => void handleRefreshPromptList()}
          loading={isRefreshingQuestions}
          accessibilityHint="지금 목록에 없는 질문으로 바꿔요"
        />
      </>
    );
  }

  return (
    // 아래 안전 영역만큼 여백을 둬 Android edge-to-edge의 반투명 내비게이션 바 뒤로 목록이 비치지 않게 한다
    <View testID="question-list-screen" style={[styles.screen, { paddingBottom: Math.max(insets.bottom, 0) }]}>
      <TopPillBar title={`${difficultyLabel} 질문`} leading="back" onPressLeading={() => router.dismissTo("/")} />
      {loadError || refreshError ? (
        <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">
          {loadError || refreshError}
        </Text>
      ) : null}
      <ScrollView testID="question-list-scroll" contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!loadError && (
          <MascotBubble>
            <Text style={styles.title} accessibilityRole="header">
              쓰고 싶은 질문을 골라요
            </Text>
          </MascotBubble>
        )}
        {renderBody()}
      </ScrollView>
    </View>
  );
}

/** 질문 하나의 작은 도장 카드. 카드를 누르면 시작하고, 해석 보기는 카드 아래 따로 누르는 버튼이다 */
function QuestionCard({
  prompt,
  isFeatured,
  isTranslationVisible,
  onToggleTranslation,
  onStart
}: {
  prompt: ListPrompt;
  isFeatured: boolean;
  isTranslationVisible: boolean;
  onToggleTranslation: () => void;
  onStart: () => void;
}) {
  // 주제 이름이 영어 내부 분류명(Intro Health - Health and Exercise 등)이면 화면에 보이지 않는다. 한글 이름만 보인다
  const topic = getVisibleTopicLabel(prompt.topic);
  const meta = [topic, isFeatured ? "오늘의 추천" : ""].filter(Boolean).join(" · ");

  return (
    <Panel testID={`question-card-${prompt.id}`} style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={prompt.questionEn}
        accessibilityHint="이 질문으로 도장 카드를 시작해요"
        onPress={onStart}
        style={({ pressed }) => [styles.cardStart, pressed && styles.pressed]}
      >
        <View style={styles.cardCopy}>
          <Text style={styles.question}>{prompt.questionEn}</Text>
          {isTranslationVisible ? <Text style={styles.questionKo}>{prompt.questionKo}</Text> : null}
        </View>
        <View style={styles.startMark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <SymbolView name={START_ICON} size={24} weight="bold" tintColor={colors.ink} />
        </View>
      </Pressable>
      <View style={styles.cardFooter}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: isTranslationVisible }}
          onPress={onToggleTranslation}
          style={styles.translationToggle}
        >
          <Text style={styles.translationToggleText}>{isTranslationVisible ? "해석 숨기기" : "해석 보기"}</Text>
        </Pressable>
        {meta ? (
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>
    </Panel>
  );
}

const START_MARK = 28;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ground },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.xxl * 2,
    gap: space.lg
  },
  title: { ...type.mission, color: colors.ink },
  list: { gap: space.md },
  skeletonCard: { gap: space.lg, paddingVertical: space.xl },
  card: { paddingVertical: space.md, gap: space.xs },
  cardStart: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    minHeight: minTouch,
    paddingVertical: space.xs
  },
  cardCopy: { flex: 1, gap: space.xs },
  question: { ...type.question, color: colors.ink },
  questionKo: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkMute },
  // 누르면 시작한다는 표시는 잉크색 chevron만 둔다(주황 점선 원은 지금 할 미션 자리 하나에만 쓴다)
  startMark: {
    width: START_MARK,
    height: START_MARK,
    alignItems: "center",
    justifyContent: "center"
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.sunken,
    borderRadius: radius.field,
    paddingHorizontal: space.md
  },
  translationToggle: { minHeight: minTouch, minWidth: minTouch, justifyContent: "center" },
  translationToggleText: { ...type.label, color: colors.ink, textDecorationLine: "underline" },
  meta: { ...type.caption, color: colors.inkMute, flex: 1, textAlign: "right" },
  pressed: { opacity: 0.7 },
  statePanel: { minHeight: 140, alignItems: "stretch", justifyContent: "center", gap: space.lg, paddingVertical: space.xl },
  stateText: { ...type.body, color: colors.inkSoft, textAlign: "center" },
  error: { ...type.body, color: colors.removed, backgroundColor: colors.panel, paddingHorizontal: space.lg, paddingVertical: space.sm }
});

// 로그인하지 않았으면 로그인 화면으로 보낸다(모바일은 게스트 쓰기가 없다. components/sign-in-gate.tsx)
export default function PracticeQuestionScreen() {
  const { difficulty, ...rest } = useLocalSearchParams<Record<string, string>>();
  return (
    <SignInGate returnPath={buildReturnPath(`/practice/${difficulty ?? ""}`, rest)}>
      <PracticeQuestionScreenContent />
    </SignInGate>
  );
}
