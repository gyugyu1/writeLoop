import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { AppState } from "react-native";
import {
  getDiaryCalendarSummary,
  getFeaturedDailyPrompt,
  getMobileHomeSnapshot,
  getTodayWritingStatus,
  getWritingDraft
} from "@/lib/api";
import { currentAuthGeneration } from "@/lib/auth-expiry";
import { clearIncompleteLoop, getIncompleteLoop, type IncompleteLoopState } from "@/lib/incomplete-loop";
import { useSession } from "@/lib/session";
import { hydratePracticeFeedbackState } from "@/lib/practice-feedback-state";
import { getLocalWritingDraft } from "@/lib/writing-drafts";
import { getNowInEnglishSummary, type NowInEnglishSummary } from "@/lib/now-in-english";
import type {
  DailyDifficulty,
  DiaryCalendarSummary,
  FeaturedDailyPromptRecommendation,
  TodayWritingStatus
} from "@/lib/types";

// 홈 화면의 데이터: 학습 일지·추천 질문·일기 달력·Now in English 요약 불러오기, 이어 쓰기 상태 확인(포커스마다),
// 당겨서 새로고침. 효과 ①~⑥을 원래 순서대로 담는다. 화면의 첫 효과 자리(상태 선언 자리)에서 부른다.
export function useHomeData({
  currentUser,
  refreshSession
}: {
  currentUser: ReturnType<typeof useSession>["currentUser"];
  refreshSession: ReturnType<typeof useSession>["refreshSession"];
}) {
  const [todayStatus, setTodayStatus] = useState<TodayWritingStatus | null>(null);
  const [incompleteLoop, setIncompleteLoop] = useState<IncompleteLoopState | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [featuredRecommendation, setFeaturedRecommendation] =
    useState<FeaturedDailyPromptRecommendation | null>(null);
  const [isFeaturedRecommendationLoading, setIsFeaturedRecommendationLoading] = useState(false);
  const [featuredRecommendationError, setFeaturedRecommendationError] = useState("");
  const [isFeaturedRecommendationTranslationVisible, setIsFeaturedRecommendationTranslationVisible] =
    useState(false);
  const [isResolvingIncompleteLoop, setIsResolvingIncompleteLoop] = useState(true);
  const [diaryCalendarSummary, setDiaryCalendarSummary] = useState<DiaryCalendarSummary | null>(null);
  const [isDiaryCalendarLoading, setIsDiaryCalendarLoading] = useState(false);
  const [diaryCalendarError, setDiaryCalendarError] = useState("");
  const [nowInEnglishSummary, setNowInEnglishSummary] = useState<NowInEnglishSummary | null>(null);
  const [isInitialHomeLoadComplete, setIsInitialHomeLoadComplete] = useState(false);
  // 홈 정보(오늘 작문 상태·일기 요약 등)를 다 읽을 때마다 늘어난다. 로비 인사가 다시 읽기가 끝났는지 볼 때 쓴다.
  const [homeLoadCount, setHomeLoadCount] = useState(0);
  const featuredRecommendationRequestIdRef = useRef(0);
  const homeSnapshotRequestIdRef = useRef(0);
  const diaryCalendarLoadPromiseRef = useRef<Promise<void> | null>(null);
  const hasCompletedInitialHomeLoadRef = useRef(false);
  const featuredRecommendationDifficulty = incompleteLoop?.difficulty ?? "I";
  const featuredRecommendationItem = featuredRecommendation?.featured ?? null;
  const featuredRecommendationPrompt = featuredRecommendationItem?.prompt ?? null;

  useEffect(() => {
    hasCompletedInitialHomeLoadRef.current = false;
    setIsInitialHomeLoadComplete(false);
  }, [currentUser?.id]);

  const loadTodayStatus = useCallback(async () => {
    try {
      setStatusError("");
      setTodayStatus(await getTodayWritingStatus());
    } catch (caughtError) {
      setStatusError(
        caughtError instanceof Error ? caughtError.message : "학습 일지를 불러오지 못했어요."
      );
    }
  }, []);

  const loadDiaryEntries = useCallback(async () => {
    if (!currentUser) {
      setDiaryCalendarSummary(null);
      setDiaryCalendarError("");
      setIsDiaryCalendarLoading(false);
      return;
    }

    if (diaryCalendarLoadPromiseRef.current) {
      await diaryCalendarLoadPromiseRef.current;
      return;
    }

    const loadPromise = (async () => {
      try {
        setIsDiaryCalendarLoading(true);
        setDiaryCalendarError("");
        setDiaryCalendarSummary(await getDiaryCalendarSummary());
      } catch (caughtError) {
        setDiaryCalendarError(
          caughtError instanceof Error ? caughtError.message : "영어일기 달력을 불러오지 못했어요."
        );
      } finally {
        setIsDiaryCalendarLoading(false);
      }
    })();

    diaryCalendarLoadPromiseRef.current = loadPromise;
    try {
      await loadPromise;
    } finally {
      if (diaryCalendarLoadPromiseRef.current === loadPromise) {
        diaryCalendarLoadPromiseRef.current = null;
      }
    }
  }, [currentUser]);

  const loadNowInEnglishSummary = useCallback(async () => {
    setNowInEnglishSummary(await getNowInEnglishSummary());
  }, []);

  const loadFeaturedRecommendation = useCallback(
    async (difficulty: DailyDifficulty = featuredRecommendationDifficulty) => {
      if (!currentUser) {
        setFeaturedRecommendation(null);
        setFeaturedRecommendationError("");
        setIsFeaturedRecommendationLoading(false);
        return;
      }

      if (isResolvingIncompleteLoop) {
        return;
      }

      const requestId = featuredRecommendationRequestIdRef.current + 1;
      featuredRecommendationRequestIdRef.current = requestId;

      try {
        setIsFeaturedRecommendationLoading(true);
        setFeaturedRecommendationError("");
        const nextRecommendation = await getFeaturedDailyPrompt(difficulty);
        if (featuredRecommendationRequestIdRef.current !== requestId) {
          return;
        }
        setFeaturedRecommendation(nextRecommendation);
      } catch (caughtError) {
        if (featuredRecommendationRequestIdRef.current !== requestId) {
          return;
        }
        setFeaturedRecommendation(null);
        setFeaturedRecommendationError(
          caughtError instanceof Error ? caughtError.message : "오늘의 추천 질문을 불러오지 못했어요."
        );
      } finally {
        if (featuredRecommendationRequestIdRef.current === requestId) {
          setIsFeaturedRecommendationLoading(false);
        }
      }
    },
    [currentUser, featuredRecommendationDifficulty, isResolvingIncompleteLoop]
  );

  const loadHomeSnapshot = useCallback(
    async (difficulty: DailyDifficulty = featuredRecommendationDifficulty) => {
      if (!currentUser) {
        setTodayStatus(null);
        setStatusError("");
        setFeaturedRecommendation(null);
        setFeaturedRecommendationError("");
        setDiaryCalendarSummary(null);
        setDiaryCalendarError("");
        setIsFeaturedRecommendationLoading(false);
        setIsDiaryCalendarLoading(false);
        hasCompletedInitialHomeLoadRef.current = false;
        setIsInitialHomeLoadComplete(false);
        return;
      }

      if (isResolvingIncompleteLoop) {
        return;
      }

      const requestId = homeSnapshotRequestIdRef.current + 1;
      homeSnapshotRequestIdRef.current = requestId;

      try {
        setStatusError("");
        setDiaryCalendarError("");
        setFeaturedRecommendationError("");
        setIsDiaryCalendarLoading(true);
        setIsFeaturedRecommendationLoading(true);

        const snapshot = await getMobileHomeSnapshot(difficulty);
        if (homeSnapshotRequestIdRef.current !== requestId) {
          return;
        }

        setTodayStatus(snapshot.todayStatus ?? null);
        setDiaryCalendarSummary(snapshot.diaryCalendarSummary ?? null);
        setFeaturedRecommendation(snapshot.featuredRecommendation ?? null);
      } catch {
        if (homeSnapshotRequestIdRef.current !== requestId) {
          return;
        }

        await Promise.allSettled([
          loadTodayStatus(),
          loadDiaryEntries(),
          loadFeaturedRecommendation(difficulty)
        ]);
      } finally {
        if (homeSnapshotRequestIdRef.current === requestId) {
          setIsDiaryCalendarLoading(false);
          setIsFeaturedRecommendationLoading(false);
          hasCompletedInitialHomeLoadRef.current = true;
          setIsInitialHomeLoadComplete(true);
          setHomeLoadCount((count) => count + 1);
        }
      }
    },
    [
      currentUser,
      featuredRecommendationDifficulty,
      isResolvingIncompleteLoop,
      loadDiaryEntries,
      loadFeaturedRecommendation,
      loadTodayStatus
    ]
  );

  useEffect(() => {
    if (!currentUser) {
      hasCompletedInitialHomeLoadRef.current = false;
      setIsInitialHomeLoadComplete(false);
      setTodayStatus(null);
      setStatusError("");
      setFeaturedRecommendation(null);
      setFeaturedRecommendationError("");
      setDiaryCalendarSummary(null);
      setDiaryCalendarError("");
      return;
    }

    if (isResolvingIncompleteLoop) {
      return;
    }

    void loadHomeSnapshot(featuredRecommendationDifficulty);
  }, [
    currentUser,
    featuredRecommendationDifficulty,
    isResolvingIncompleteLoop,
    loadHomeSnapshot
  ]);

  useEffect(() => {
    setIsFeaturedRecommendationTranslationVisible(false);
  }, [featuredRecommendationPrompt?.id]);

  useEffect(() => {
    void loadNowInEnglishSummary();
  }, [loadNowInEnglishSummary]);

  // 다른 앱에 갔다가 돌아오면(배경 → 앞) 포커스를 다시 받은 것처럼 다시 확인한다. 아래 포커스 효과들이 이 값으로 다시 돈다.
  const [appActiveCount, setAppActiveCount] = useState(0);
  useEffect(() => {
    let previous = AppState.currentState;
    const subscription = AppState.addEventListener("change", (next) => {
      if (previous !== "active" && next === "active") setAppActiveCount((count) => count + 1);
      previous = next;
    });
    return () => subscription.remove();
  }, []);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      setIsResolvingIncompleteLoop(true);

      // 확인을 시작한 로그인 세대. 확인하는 사이 계정이 바뀌면 이어 쓰기 상태를 지우지 않는다(이어 쓰기 상태는 기기에
      // 하나라 늦게 지우면 새 계정의 것을 지운다. 2026-11-30)
      const generation = currentAuthGeneration();
      const clearIfSameAccount = async () => {
        if (currentAuthGeneration() === generation) {
          await clearIncompleteLoop();
        }
      };
      const loadIncompleteLoop = async () => {
        try {
          const nextLoop = await getIncompleteLoop();
          if (!nextLoop) {
            if (!cancelled) {
              setIncompleteLoop(null);
            }
            return;
          }

          if (nextLoop.step === "feedback") {
            const feedbackState = await hydratePracticeFeedbackState(nextLoop.difficulty, nextLoop.promptId);
            if (!feedbackState) {
              await clearIfSameAccount();
              if (!cancelled) {
                setIncompleteLoop(null);
              }
              return;
            }
          } else {
            const draftType = nextLoop.draftType ?? (nextLoop.step === "rewrite" ? "REWRITE" : "ANSWER");
            const localDraft = await getLocalWritingDraft(nextLoop.promptId, draftType);

            if (currentUser) {
              try {
                const serverDraft = await getWritingDraft(nextLoop.promptId, draftType);
                if (!localDraft && !serverDraft) {
                  await clearIfSameAccount();
                  if (!cancelled) {
                    setIncompleteLoop(null);
                  }
                  return;
                }
              } catch {
                // Keep the card when the server check fails temporarily.
              }
            } else if (!localDraft) {
              await clearIfSameAccount();
              if (!cancelled) {
                setIncompleteLoop(null);
              }
              return;
            }
          }

          if (!cancelled) {
            setIncompleteLoop(nextLoop);
          }
        } finally {
          if (!cancelled) {
            setIsResolvingIncompleteLoop(false);
          }
        }
      };

      void loadIncompleteLoop();

      return () => {
        cancelled = true;
      };
      // appActiveCount는 본문에서 쓰지 않지만, 앱으로 돌아올 때 이 효과를 다시 돌리려고 넣는다.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentUser, appActiveCount])
  );

  useFocusEffect(
    useCallback(() => {
      if (!hasCompletedInitialHomeLoadRef.current) {
        return;
      }

      void loadDiaryEntries();
      void loadNowInEnglishSummary();
      // appActiveCount는 본문에서 쓰지 않지만, 앱으로 돌아올 때 이 효과를 다시 돌리려고 넣는다.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loadDiaryEntries, loadNowInEnglishSummary, appActiveCount])
  );

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    const user = await refreshSession();
    await loadNowInEnglishSummary();
    if (user) {
      await loadHomeSnapshot();
    } else {
      setTodayStatus(null);
      setStatusError("");
      setFeaturedRecommendation(null);
      setFeaturedRecommendationError("");
      setDiaryCalendarSummary(null);
      setDiaryCalendarError("");
    }
    setIsRefreshing(false);
  }, [
    loadNowInEnglishSummary,
    loadHomeSnapshot,
    refreshSession
  ]);

  return {
    diaryCalendarError,
    diaryCalendarSummary,
    featuredRecommendation,
    featuredRecommendationDifficulty,
    featuredRecommendationError,
    featuredRecommendationItem,
    featuredRecommendationPrompt,
    handleRefresh,
    homeLoadCount,
    incompleteLoop,
    isDiaryCalendarLoading,
    isFeaturedRecommendationLoading,
    isFeaturedRecommendationTranslationVisible,
    isInitialHomeLoadComplete,
    isRefreshing,
    isResolvingIncompleteLoop,
    loadFeaturedRecommendation,
    nowInEnglishSummary,
    setIsFeaturedRecommendationTranslationVisible,
    statusError,
    todayStatus
  };
}
