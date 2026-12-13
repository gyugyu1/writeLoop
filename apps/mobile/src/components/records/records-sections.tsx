import { colors, CONTROL_MAX_FONT_SCALE } from "@/theme/loop-card";
import AppTextInput from "@/components/app-text-input";
import { router } from "expo-router";
import type { ReactElement, ReactNode } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import ChevronIcon from "@/components/loop-card/chevron-icon";
import { SymbolView } from "expo-symbols";
import MobileNavBar from "@/components/mobile-nav-bar";
import { DEFAULT_DIARY_TITLE, getDiaryEntryAttemptLabel, getDiaryEntryPreview, getTodayDiaryButtonLabel } from "@/lib/diary-today";
import { getDifficultyLabel } from "@/lib/difficulty";
import { buildLoginHref } from "@/lib/login-redirect";
import { formatNowInEnglishTime } from "@/lib/now-in-english";
import { formatPracticedBadge, formatPracticedContext, selectTodayExpressions } from "@/lib/saved-expression-review";
import { getVisibleTopicLabel } from "@/lib/topic-label";
import { getUnifiedStreakDays } from "@/lib/writing-status";
import {
  INITIAL_VISIBLE_DATE_GROUPS,
  buildDiaryRecordGroups,
  CALENDAR_WEEKDAY_LABELS,
  getLatestAttempt,
  formatHistoryDateHeading,
  getAttemptLabel,
  formatSavedExpressionDate,
  formatSavedExpressionTagLabel,
  getVisibleSavedExpressionTags,
  escapeRegExp,
  getSavedExpressionPromptText,
  resolveSavedExpressionPracticeTarget
} from "./records-helpers";
import type { RecordsScreenValues } from "./records-screen-values";
import { styles } from "./records-styles";

type RecordsProfileCardProps = Pick<
  RecordsScreenValues,
  | "currentUser"
  | "handleWriteTodayDiary"
  | "history"
  | "isDiaryLoading"
  | "todayDiaryEntry"
  | "todayStatus"
>;
type RecordsContentTabRowProps = Pick<
  RecordsScreenValues,
  | "activeTab"
  | "setActiveTab"
>;
type RecordsHistoryTabProps = Pick<
  RecordsScreenValues,
  | "groupedHistoryEntries"
  | "handleDateGroupLayout"
  | "handleOpenCalendar"
  | "handleOpenSession"
  | "hasMoreHistory"
  | "hiddenDateGroupCount"
  | "history"
  | "isHistoryLoading"
  | "isLoadingMoreHistory"
  | "loadMoreHistory"
  | "openDates"
  | "setOpenDates"
  | "setShowAllDateGroups"
  | "showAllDateGroups"
  | "todayStatus"
  | "visibleGroupedHistoryEntries"
>;
type RecordsDiaryTabProps = Pick<
  RecordsScreenValues,
  | "diaryEntries"
  | "handleOpenDiaryCalendar"
  | "handleOpenDiaryEntry"
  | "handleWriteTodayDiary"
  | "hasMoreDiary"
  | "isDiaryLoading"
  | "isLoadingMoreDiary"
  | "loadMoreDiaryEntries"
  | "todayDiaryEntry"
>;
type RecordsNowTabProps = Pick<
  RecordsScreenValues,
  | "isNowEnglishLoading"
  | "nowEnglishEntries"
  | "nowEnglishRecordGroups"
>;
type RecordsSavedExpressionsTabProps = Pick<
  RecordsScreenValues,
  | "deletingSavedExpressionIds"
  | "findHistorySessionForSavedExpression"
  | "handleDeleteSavedExpression"
  | "handleOpenSavedExpressionHistory"
  | "handlePracticeSavedExpression"
  | "handlePracticeSelectedSavedExpressionTag"
  | "handleResetSavedExpressionControls"
  | "handleSelectSavedExpressionTag"
  | "hasMoreSavedExpressions"
  | "isLoadingMoreSavedExpressions"
  | "isSavedExpressionsLoading"
  | "loadMoreSavedExpressions"
  | "normalizedSavedExpressionSearch"
  | "openSavedExpressionPrompts"
  | "savedExpressionSearchQuery"
  | "savedExpressionSectionMeta"
  | "savedExpressionTagOptions"
  | "savedExpressions"
  | "selectedSavedExpressionTag"
  | "selectedSavedExpressionTagLabel"
  | "selectedTagPracticeCandidate"
  | "setSavedExpressionSearchQuery"
  | "toggleSavedExpressionPrompt"
  | "visibleSavedExpressions"
>;
type RecordsErrorMessagesProps = Pick<
  RecordsScreenValues,
  | "activeTab"
  | "diaryError"
  | "historyError"
  | "nowEnglishError"
  | "savedExpressionError"
>;
type RecordsMonthCalendarModalProps = Pick<
  RecordsScreenValues,
  | "canGoToNextCalendarMonth"
  | "canGoToPreviousCalendarMonth"
  | "handleCloseCalendar"
  | "handleSelectCalendarDate"
  | "isCalendarOpen"
  | "monthCalendar"
  | "setCalendarMonthCursor"
>;

// 저장 표현 예문에서 표현 부분을 강조해 그린다(저장 표현 탭의 카드가 쓴다).
function renderSavedExpressionExample(exampleEn?: string | null, expression?: string | null) {
  const trimmedExample = exampleEn?.trim() ?? "";
  const trimmedExpression = expression?.trim() ?? "";

  if (!trimmedExample) {
    return null;
  }

  if (!trimmedExpression) {
    return <Text style={styles.savedExpressionExample}>{trimmedExample}</Text>;
  }

  const expressionPattern = new RegExp(`(${escapeRegExp(trimmedExpression)})`, "gi");
  if (!expressionPattern.test(trimmedExample)) {
    return <Text style={styles.savedExpressionExample}>{trimmedExample}</Text>;
  }

  const segments = trimmedExample.split(expressionPattern);

  return (
    <Text style={styles.savedExpressionExample}>
      {segments.map((segment, index) =>
        index % 2 === 1 ? (
          <Text key={`saved-expression-example-match-${index}`} style={styles.savedExpressionExampleHighlight}>
            {segment}
          </Text>
        ) : (
          segment
        )
      )}
    </Text>
  );
}

// 세션 확인 중 표시
export function RecordsLoadingState() {
  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.screen}>
        <View style={styles.loadingState}>
          <ActivityIndicator color={colors.accent} />
        </View>
        <MobileNavBar activeTab="records" />
      </View>
    </SafeAreaView>
  );
}

// 로그인 안내 카드
export function RecordsLoginCard({ activeTab }: Pick<RecordsScreenValues, "activeTab">) {
  // 로그인 뒤 누른 탭으로 돌아온다. 작문 기록 탭은 탭 없는 주소(기본 탭)로 돌아온다.
  const redirectTo = activeTab === "history" ? "/records" : `/records?tab=${activeTab}`;

  return (
    <View style={styles.emptyCard}>
      <Text style={styles.emptyTitle}>로그인이 필요해요</Text>
      <Text style={styles.emptyBody}>작문과 일기 기록은 로그인한 뒤 날짜별로 모아볼 수 있어요.</Text>
      <Pressable
        style={styles.primaryButton}
        onPress={() => router.push(buildLoginHref(redirectTo))}
      >
        <Text style={styles.primaryButtonText}>로그인 하기</Text>
      </Pressable>
    </View>
  );
}

// 프로필 카드: 이름, 연속·질문·문장 수, 일기 쓰기. 이메일은 내정보에만 둔다
export function RecordsProfileCard({
  currentUser,
  handleWriteTodayDiary,
  history,
  isDiaryLoading,
  todayDiaryEntry,
  todayStatus
}: RecordsProfileCardProps) {
  return (
    <>
      {currentUser ? (
        <View style={styles.profileCard}>
          <Text style={styles.name}>{currentUser.displayName}</Text>
          <View style={styles.metricRow}>
            <View style={styles.metricCard}>
              <Text style={styles.metricValue}>{getUnifiedStreakDays(todayStatus)}</Text>
              <Text style={styles.metricLabel}>연속 학습</Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={styles.metricValue}>{todayStatus?.totalAnswerSessions ?? history.length}</Text>
              <Text style={styles.metricLabel}>질문 기록</Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={styles.metricValue}>
                {(todayStatus?.totalWrittenSentences ?? 0).toLocaleString("ko-KR")}
              </Text>
              <Text style={styles.metricLabel}>문답 제출</Text>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: isDiaryLoading }}
            disabled={isDiaryLoading}
            style={({ pressed }) => [styles.diaryShortcutButton, pressed && styles.diaryShortcutButtonPressed]}
            onPress={handleWriteTodayDiary}
          >
            <Text style={styles.diaryShortcutButtonText}>{getTodayDiaryButtonLabel(todayDiaryEntry)}</Text>
            <ChevronIcon direction="right" size={16} color={colors.ink} />
          </Pressable>
        </View>
      ) : null}
    </>
  );
}

const RECORDS_TABS = [
  { key: "history", label: "기록" },
  { key: "diary", label: "일기" },
  { key: "now", label: "지금 영어로" },
  { key: "expressions", label: "내 표현" }
] as const;

export function RecordsContentTabRow({ activeTab, setActiveTab }: RecordsContentTabRowProps) {
  return (
    <View testID="records-content-tabs" accessibilityRole="tablist" style={styles.contentTabRow}>
      {RECORDS_TABS.map(({ key, label }) => {
        const selected = activeTab === key;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={[styles.contentTabButton, selected && styles.contentTabButtonActive]}
            onPress={() => setActiveTab(key)}
          >
            <Text
              maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
              style={[styles.contentTabButtonText, selected && styles.contentTabButtonTextActive]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// 탭 내용 판을 FlatList에 나눠 담는 모양: 머리(목록 헤더), 가상화할 행, 꼬리(목록 푸터의 버튼)
export type RecordsBoard = {
  head: ReactNode;
  rows: { key: string; node: ReactElement }[];
  tail: ReactElement[];
};

function LoadMoreButton({
  isLoading,
  label,
  onPress
}: {
  isLoading: boolean;
  label: string;
  onPress: () => Promise<void>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isLoading, busy: isLoading }}
      disabled={isLoading}
      style={styles.showMoreButton}
      onPress={() => void onPress()}
    >
      <Text style={styles.showMoreButtonText}>{isLoading ? "불러오는 중" : label}</Text>
    </Pressable>
  );
}

// 작문 기록 탭: 머리와 달력 버튼, 날짜별 묶음, 모두 보기, 더 불러오기
export function buildHistoryBoard({
  groupedHistoryEntries,
  handleDateGroupLayout,
  handleOpenCalendar,
  handleOpenSession,
  hasMoreHistory,
  hiddenDateGroupCount,
  history,
  isHistoryLoading,
  isLoadingMoreHistory,
  loadMoreHistory,
  openDates,
  setOpenDates,
  setShowAllDateGroups,
  showAllDateGroups,
  todayStatus,
  visibleGroupedHistoryEntries
}: RecordsHistoryTabProps): RecordsBoard {
  const head = (
      <View style={styles.sectionHeader}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionHeaderCopy}>
            <Text style={styles.sectionTitle}>날짜별 기록</Text>
            <Text style={styles.sectionMeta}>
              {todayStatus?.totalAnswerSessions ?? history.length}개의 질문
            </Text>
          </View>
          <Pressable style={styles.calendarOpenButton} onPress={handleOpenCalendar}>
            <Text style={styles.calendarOpenButtonText}>달력</Text>
          </Pressable>
        </View>
      </View>

  );

  const rows: RecordsBoard["rows"] = isHistoryLoading
    ? [{ key: "history:loading", node: (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>작문 기록을 불러오고 있어요</Text>
          <Text style={styles.emptyBody}>잠시만 기다려 주세요.</Text>
        </View>
      ) }]
    : groupedHistoryEntries.length === 0
      ? [{ key: "history:empty", node: (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>아직 기록이 없어요</Text>
          <Text style={styles.emptyBody}>오늘의 질문으로 첫 작문을 시작해 보세요.</Text>
          <Pressable style={styles.primaryButton} onPress={() => router.replace("/")}>
            <Text style={styles.primaryButtonText}>홈으로 가기</Text>
          </Pressable>
        </View>
      ) }]
      : visibleGroupedHistoryEntries.map(({ dateKey, sessions }, groupIndex) => {
          const isOpen = openDates[dateKey] ?? false;

          return { key: `history:${dateKey}`, node: (
              <View
                onLayout={(event) => handleDateGroupLayout(dateKey, event)}
                style={[
                  styles.dateGroup,
                  groupIndex > 0 && styles.dateGroupSeparated
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isOpen }}
                  style={styles.dateHeading}
                  onPress={() =>
                    setOpenDates((current) => ({
                      ...current,
                      [dateKey]: !(current[dateKey] ?? false)
                    }))
                  }
                >
                  <View style={styles.dateHeadingCopy}>
                    <Text style={styles.dateTitle}>{formatHistoryDateHeading(dateKey)}</Text>
                    <Text style={styles.dateMeta}>{`${sessions.length}개 질문`}</Text>
                  </View>
                  <View style={styles.dateToggle}>
                    <ChevronIcon direction={isOpen ? "up" : "down"} size={18} color={colors.ink} />
                  </View>
                </Pressable>

                {isOpen ? (
                  <View style={styles.questionStack}>
                    {sessions.map((session, sessionIndex) => {
                      const latestAttempt = getLatestAttempt(session);

                      return (
                        <Pressable
                          key={session.sessionId}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: !latestAttempt }}
                          style={({ pressed }) => [
                            styles.questionCard,
                            sessionIndex > 0 && styles.questionCardSeparated,
                            latestAttempt && styles.questionCardInteractive,
                            pressed && latestAttempt && styles.questionCardPressed
                          ]}
                          disabled={!latestAttempt}
                          onPress={() =>
                            latestAttempt ? handleOpenSession(session) : undefined
                          }
                        >
                          <View style={styles.chipRow}>
                            {getVisibleTopicLabel(session.topic) ? (
                              <View style={styles.topicChip}>
                                <Text style={styles.topicChipText}>{getVisibleTopicLabel(session.topic)}</Text>
                              </View>
                            ) : null}
                            <View style={styles.neutralChip}>
                              <Text style={styles.neutralChipText}>
                                {getDifficultyLabel(session.difficulty)}
                              </Text>
                            </View>
                            {latestAttempt ? (
                              <View style={styles.neutralChip}>
                                <Text style={styles.neutralChipText}>
                                  {getAttemptLabel(latestAttempt.attemptType)}
                                </Text>
                              </View>
                            ) : null}
                          </View>

                          <Text style={styles.questionEn}>{session.questionEn}</Text>
                          <Text style={styles.questionKo}>{session.questionKo}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
          ) };
        });

  const tail: ReactElement[] = [];
  if (groupedHistoryEntries.length > INITIAL_VISIBLE_DATE_GROUPS) {
    tail.push(
      <Pressable
        key="show-all"
        style={styles.showMoreButton}
        onPress={() => setShowAllDateGroups((current) => !current)}
      >
        <Text style={styles.showMoreButtonText}>
          {showAllDateGroups
            ? "최근 기록만 보기"
            : `전체 보기${hiddenDateGroupCount > 0 ? ` (${hiddenDateGroupCount}일 더)` : ""}`}
        </Text>
      </Pressable>
    );
  }
  if (hasMoreHistory) {
    tail.push(
      <LoadMoreButton
        key="load-more"
        isLoading={isLoadingMoreHistory}
        label="이전 기록 더 보기"
        onPress={loadMoreHistory}
      />
    );
  }

  return { head, rows, tail };
}

// 영어일기 탭: 불러온 일기를 날짜별로 보이고(누르면 그 일기로), 더 불러오기와 일기 달력, 오늘 일기 버튼을 둔다
export function buildDiaryBoard({
  diaryEntries,
  handleOpenDiaryCalendar,
  handleOpenDiaryEntry,
  handleWriteTodayDiary,
  hasMoreDiary,
  isDiaryLoading,
  isLoadingMoreDiary,
  loadMoreDiaryEntries,
  todayDiaryEntry
}: RecordsDiaryTabProps): RecordsBoard {
  const head = (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionHeaderRow}>
        <View style={styles.sectionHeaderCopy}>
          <Text style={styles.sectionTitle}>영어일기 기록</Text>
          {!isDiaryLoading && diaryEntries.length > 0 ? (
            <Text style={styles.sectionMeta}>{`${diaryEntries.length}개${hasMoreDiary ? " 이상" : ""}의 일기`}</Text>
          ) : null}
        </View>
        <Pressable accessibilityRole="button" style={styles.calendarOpenButton} onPress={handleOpenDiaryCalendar}>
          <Text style={styles.calendarOpenButtonText}>일기 달력</Text>
        </Pressable>
      </View>
    </View>
  );

  const rows: RecordsBoard["rows"] = isDiaryLoading
    ? [{ key: "diary:loading", node: (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>일기 기록을 불러오고 있어요</Text>
          <Text style={styles.emptyBody}>잠시만 기다려 주세요.</Text>
        </View>
      ) }]
    : diaryEntries.length === 0
      ? [{ key: "diary:empty", node: (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>아직 쓴 일기가 없어요</Text>
            <Text style={styles.emptyBody}>오늘 하루를 영어로 짧게 남겨보세요.</Text>
          </View>
        ) }]
      : buildDiaryRecordGroups(diaryEntries).map(({ dateKey, entries }, groupIndex) => ({
          key: `diary:${dateKey}`,
          node: (
            <View style={[styles.dateGroup, groupIndex > 0 && styles.dateGroupSeparated]}>
              <View style={styles.dateHeading}>
                <View style={styles.dateHeadingCopy}>
                  <Text style={styles.dateTitle}>{formatHistoryDateHeading(dateKey)}</Text>
                </View>
              </View>

              <View style={styles.questionStack}>
                {entries.map((entry, entryIndex) => {
                  const preview = getDiaryEntryPreview(entry);

                  return (
                    <Pressable
                      key={entry.entryId}
                      accessibilityRole="button"
                      accessibilityLabel="영어일기 열기"
                      style={({ pressed }) => [
                        styles.questionCard,
                        entryIndex > 0 && styles.questionCardSeparated,
                        pressed && styles.questionCardPressed
                      ]}
                      onPress={() => handleOpenDiaryEntry(entry)}
                    >
                      <View style={styles.chipRow}>
                        <View style={styles.neutralChip}>
                          <Text style={styles.neutralChipText}>{getDiaryRecordBadge(entry)}</Text>
                        </View>
                      </View>
                      <Text style={styles.diaryRecordTitle}>{entry.title?.trim() || DEFAULT_DIARY_TITLE}</Text>
                      {preview ? (
                        <Text style={styles.questionKo} numberOfLines={2}>
                          {preview}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )
        }));

  const tail: ReactElement[] = [];
  if (hasMoreDiary && !isDiaryLoading) {
    tail.push(
      <LoadMoreButton
        key="load-more"
        isLoading={isLoadingMoreDiary}
        label="더 불러오기"
        onPress={loadMoreDiaryEntries}
      />
    );
  }
  tail.push(
    <Pressable
      key="write-today"
      accessibilityRole="button"
      accessibilityState={{ disabled: isDiaryLoading }}
      disabled={isDiaryLoading}
      style={styles.primaryButton}
      onPress={handleWriteTodayDiary}
    >
      <Text style={styles.primaryButtonText}>{getTodayDiaryButtonLabel(todayDiaryEntry)}</Text>
    </Pressable>
  );

  return { head, rows, tail };
}

// 요약 목록에는 시도(attempts)가 없어 피드백 횟수를 알 수 없으므로 임시저장 여부만 보인다.
function getDiaryRecordBadge(entry: RecordsScreenValues["diaryEntries"][number]) {
  if (entry.attemptsOmitted) {
    return entry.draft ? "초안" : "작성 완료";
  }
  return getDiaryEntryAttemptLabel(entry);
}

// 지금 영어로(Now in English) 탭
export function buildNowBoard({
  isNowEnglishLoading,
  nowEnglishEntries,
  nowEnglishRecordGroups
}: RecordsNowTabProps): RecordsBoard {
  const head = (
      <View style={styles.sectionHeader}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionHeaderCopy}>
            <Text style={styles.sectionTitle}>지금 영어로 기록</Text>
            <Text style={styles.sectionMeta}>{nowEnglishEntries.length}개의 한 줄</Text>
          </View>
          <Pressable style={styles.calendarOpenButton} onPress={() => router.push("/now" as never)}>
            <Text style={styles.calendarOpenButtonText}>지금 쓰기</Text>
          </Pressable>
        </View>
      </View>

  );

  const rows: RecordsBoard["rows"] = isNowEnglishLoading
    ? [{ key: "now:loading", node: (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>지금 영어로 기록을 불러오고 있어요</Text>
          <Text style={styles.emptyBody}>잠시만 기다려 주세요.</Text>
        </View>
      ) }]
    : nowEnglishRecordGroups.length === 0
      ? [{ key: "now:empty", node: (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>아직 남긴 지금 영어로 기록이 없어요</Text>
          <Text style={styles.emptyBody}>
            지금 하고 있는 일이나 떠오른 생각을 한 줄로 먼저 남겨보세요.
          </Text>
          <Pressable style={styles.primaryButton} onPress={() => router.push("/now" as never)}>
            <Text style={styles.primaryButtonText}>지금 쓰기</Text>
          </Pressable>
        </View>
      ) }]
      : nowEnglishRecordGroups.map((group, groupIndex) => ({
          key: `now:${group.dateKey}`,
          node: (
            <View
              style={[
                styles.dateGroup,
                groupIndex > 0 && styles.dateGroupSeparated
              ]}
            >
              <View style={styles.dateHeading}>
                <View style={styles.dateHeadingCopy}>
                  <Text style={styles.dateTitle}>{group.label}</Text>
                  <Text style={styles.dateMeta}>{`${group.entries.length}개 한 줄`}</Text>
                </View>
              </View>

              <View style={styles.questionStack}>
                {group.entries.map((entry, entryIndex) => (
                  <View
                    key={entry.id}
                    style={[
                      styles.nowRecordCard,
                      entryIndex > 0 && styles.questionCardSeparated
                    ]}
                  >
                    <Text style={styles.nowRecordTime}>{formatNowInEnglishTime(entry.createdAt)}</Text>
                    <Text style={styles.nowRecordText}>{entry.text}</Text>
                  </View>
                ))}
              </View>
            </View>
          )
        }));

  return { head, rows, tail: [] };
}

// 저장 표현 탭: 검색·태그·태그 연습, 표현 카드
export function buildSavedExpressionsBoard({
  deletingSavedExpressionIds,
  findHistorySessionForSavedExpression,
  handleDeleteSavedExpression,
  handleOpenSavedExpressionHistory,
  handlePracticeSavedExpression,
  handlePracticeSelectedSavedExpressionTag,
  handleResetSavedExpressionControls,
  handleSelectSavedExpressionTag,
  hasMoreSavedExpressions,
  isLoadingMoreSavedExpressions,
  isSavedExpressionsLoading,
  loadMoreSavedExpressions,
  normalizedSavedExpressionSearch,
  openSavedExpressionPrompts,
  savedExpressionSearchQuery,
  savedExpressionSectionMeta,
  savedExpressionTagOptions,
  savedExpressions,
  selectedSavedExpressionTag,
  selectedSavedExpressionTagLabel,
  selectedTagPracticeCandidate,
  setSavedExpressionSearchQuery,
  toggleSavedExpressionPrompt,
  visibleSavedExpressions
}: RecordsSavedExpressionsTabProps): RecordsBoard {
  const todayExpressions = selectTodayExpressions(savedExpressions);

  const head = (
    <>
      <View style={styles.sectionHeader}>
        <View style={styles.sectionHeaderCopy}>
          <Text style={styles.sectionTitle}>저장한 표현</Text>
          <Text style={styles.sectionMeta}>{savedExpressionSectionMeta}</Text>
        </View>
      </View>

      {savedExpressions.length > 0 ? (
        <View style={styles.savedExpressionControls}>
          <AppTextInput
            value={savedExpressionSearchQuery}
            onChangeText={setSavedExpressionSearchQuery}
            placeholder="표현, 뜻, 예문, 질문, 태그 검색"
            placeholderTextColor={colors.stampEmpty}
            style={styles.savedExpressionSearchInput}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />

          {savedExpressionTagOptions.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.savedExpressionFilterRow}
            >
              {savedExpressionTagOptions.map((tagOption) => {
                const isSelected = selectedSavedExpressionTag === tagOption.tag;

                return (
                  <Pressable
                    key={tagOption.tag}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    style={[
                      styles.savedExpressionFilterChip,
                      isSelected && styles.savedExpressionFilterChipActive
                    ]}
                    onPress={() => handleSelectSavedExpressionTag(tagOption.tag)}
                  >
                    <Text
                      style={[
                        styles.savedExpressionFilterChipText,
                        isSelected && styles.savedExpressionFilterChipTextActive
                      ]}
                    >
                      {tagOption.label}
                    </Text>
                    <Text
                      style={[
                        styles.savedExpressionFilterChipCount,
                        isSelected && styles.savedExpressionFilterChipCountActive
                      ]}
                    >
                      {tagOption.count}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {normalizedSavedExpressionSearch || selectedSavedExpressionTag ? (
            <View style={styles.savedExpressionFilterSummaryGroup}>
              <View style={styles.savedExpressionFilterSummaryRow}>
                <Text style={styles.savedExpressionFilterSummaryText}>
                  {[
                    normalizedSavedExpressionSearch
                      ? `"${savedExpressionSearchQuery.trim()}" 검색`
                      : null,
                    selectedSavedExpressionTag
                      ? `${selectedSavedExpressionTagLabel} 상단 우선 정렬`
                      : null
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={{ top: 13, bottom: 13, left: 8, right: 8 }}
                  onPress={handleResetSavedExpressionControls}
                >
                  <Text style={styles.savedExpressionFilterClearText}>초기화</Text>
                </Pressable>
              </View>

              {selectedSavedExpressionTag ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !selectedTagPracticeCandidate }}
                  onPress={handlePracticeSelectedSavedExpressionTag}
                  disabled={!selectedTagPracticeCandidate}
                  style={styles.savedExpressionTagPracticeLink}
                >
                  <Text
                    style={[
                      styles.savedExpressionTagPracticeLinkText,
                      !selectedTagPracticeCandidate &&
                        styles.savedExpressionTagPracticeLinkTextDisabled
                    ]}
                  >
                    이 태그로 다시 써보기
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {!isSavedExpressionsLoading && todayExpressions.length > 0 ? (
        <View style={styles.savedExpressionToday} testID="saved-expression-today">
          <Text accessibilityRole="header" style={styles.savedExpressionTodayTitle}>오늘 써 볼 표현</Text>
          <View style={styles.savedExpressionTodayRow}>
            {todayExpressions.map((item) =>
              resolveSavedExpressionPracticeTarget(item, findHistorySessionForSavedExpression(item)) ? (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`오늘 써 볼 표현으로 한 문장 써보기: ${item.expression}`}
                  style={styles.savedExpressionTodayChip}
                  onPress={() => handlePracticeSavedExpression(item)}
                >
                  <Text style={styles.savedExpressionTodayChipText}>{item.expression}</Text>
                </Pressable>
              ) : (
                <View key={item.id} style={styles.savedExpressionTodayChip}>
                  <Text style={styles.savedExpressionTodayChipText}>{item.expression}</Text>
                </View>
              )
            )}
          </View>
        </View>
      ) : null}

    </>
  );

  const rows: RecordsBoard["rows"] = isSavedExpressionsLoading
    ? [{ key: "expressions:loading", node: (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>표현 목록을 불러오고 있어요</Text>
          <Text style={styles.emptyBody}>잠시만 기다려 주세요.</Text>
        </View>
      ) }]
    : savedExpressions.length === 0
      ? hasMoreSavedExpressions
        ? []
        : [{ key: "expressions:empty", node: (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>아직 저장한 표현이 없어요</Text>
          <Text style={styles.emptyBody}>
            피드백 화면이나 AI 코치 추천 카드에서 마음에 드는 표현을 저장해 보세요.
          </Text>
          <Pressable style={styles.primaryButton} onPress={() => router.replace("/")}>
            <Text style={styles.primaryButtonText}>질문 풀러 가기</Text>
          </Pressable>
        </View>
        ) }]
      : visibleSavedExpressions.length === 0
        ? [{ key: "expressions:no-result", node: (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>검색 결과가 없어요</Text>
          <Text style={styles.emptyBody}>
            다른 검색어로 다시 찾아보거나 태그 정렬을 초기화해 보세요.
          </Text>
          <Pressable
            style={styles.primaryButton}
            onPress={handleResetSavedExpressionControls}
          >
            <Text style={styles.primaryButtonText}>검색 초기화</Text>
          </Pressable>
        </View>
        ) }]
        : visibleSavedExpressions.map((item) => {
            const promptText = getSavedExpressionPromptText(item);
            const linkedHistorySession = findHistorySessionForSavedExpression(item);
            const practiceTarget = resolveSavedExpressionPracticeTarget(
              item,
              linkedHistorySession
            );
            const savedExpressionTags = getVisibleSavedExpressionTags(item);
            const isPromptOpen = Boolean(openSavedExpressionPrompts[item.id]);
            const hasLinkedHistory = Boolean(linkedHistorySession);
            const practicedBadge = formatPracticedBadge(item.practiceCount);
            const practicedContext = formatPracticedContext(item);

            return { key: `expressions:${item.id}`, node: (
              <View style={styles.savedExpressionCard}>
                <View style={styles.savedExpressionHeaderRow}>
                  <View style={styles.savedExpressionMetaWrap}>
                    {savedExpressionTags.length > 0 || item.saveCount > 1 ? (
                      <View style={styles.savedExpressionTagRow}>
                        {savedExpressionTags.map((tag) => {
                          const isSelected = selectedSavedExpressionTag === tag;

                          return (
                            <Pressable
                              key={`${item.id}-${tag}`}
                              accessibilityRole="button"
                              accessibilityState={{ selected: isSelected }}
                              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                              style={[
                                styles.savedExpressionTagChip,
                                isSelected && styles.savedExpressionTagChipActive
                              ]}
                              onPress={() => handleSelectSavedExpressionTag(tag, item.id)}
                            >
                              <Text
                                style={[
                                  styles.savedExpressionTagChipText,
                                  isSelected && styles.savedExpressionTagChipTextActive
                                ]}
                              >
                                {formatSavedExpressionTagLabel(tag)}
                              </Text>
                            </Pressable>
                          );
                        })}
                        {item.saveCount > 1 ? (
                          <Text style={styles.savedExpressionSaveCount}>
                            {`${item.saveCount}번 저장`}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}
                    <Text style={styles.savedExpressionText}>{item.expression}</Text>
                  </View>

                  <View style={styles.savedExpressionHeaderAside}>
                    <Text style={styles.savedExpressionDate}>
                      {formatSavedExpressionDate(item.lastSavedAt)}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`저장한 표현 삭제: ${item.expression}`}
                      accessibilityState={{ busy: deletingSavedExpressionIds[item.id] === true }}
                      style={styles.savedExpressionDeleteButton}
                      onPress={() => handleDeleteSavedExpression(item)}
                      disabled={deletingSavedExpressionIds[item.id] === true}
                    >
                      {deletingSavedExpressionIds[item.id] === true ? (
                        <ActivityIndicator color={colors.removed} size="small" />
                      ) : (
                        <SymbolView
                          name={{ ios: "trash", android: "delete", web: "delete" }}
                          size={16}
                          weight="semibold"
                          tintColor={colors.removed}
                          type="hierarchical"
                        />
                      )}
                    </Pressable>
                  </View>
                </View>

                {item.meaningKo ? (
                  <Text style={styles.savedExpressionMeaning}>{item.meaningKo}</Text>
                ) : null}
                {practicedBadge ? (
                  <View style={styles.savedExpressionPracticedRow}>
                    <View style={styles.savedExpressionPracticedBadge}>
                      <Text style={styles.savedExpressionPracticedBadgeText}>{practicedBadge}</Text>
                    </View>
                    {practicedContext ? (
                      <Text style={styles.savedExpressionPracticedContext}>{practicedContext}</Text>
                    ) : null}
                  </View>
                ) : null}
                {renderSavedExpressionExample(item.exampleEn, item.expression)}
                {practiceTarget ? (
                  <Pressable
                    accessibilityRole="button"
                    style={[
                      styles.savedExpressionPracticeButton,
                      promptText && styles.savedExpressionPracticeButtonHidden
                    ]}
                    onPress={() => handlePracticeSavedExpression(item)}
                  >
                    <Text style={styles.savedExpressionPracticeButtonText}>
                      이 표현으로 한 문장 써보기
                    </Text>
                  </Pressable>
                ) : null}
                {promptText ? (
                  <>
                    <View style={styles.savedExpressionActionRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isPromptOpen }}
                      style={styles.savedExpressionPromptLink}
                      onPress={() => toggleSavedExpressionPrompt(item.id)}
                    >
                      <Text style={styles.savedExpressionPromptLinkText}>
                        {isPromptOpen
                          ? "질문 숨기기"
                          : "어떤 질문에서 저장했는지 보기"}
                      </Text>
                    </Pressable>
                      {practiceTarget ? (
                        <Pressable
                          accessibilityRole="button"
                          style={styles.savedExpressionPracticeButtonInline}
                          onPress={() => handlePracticeSavedExpression(item)}
                        >
                          <Text style={styles.savedExpressionPracticeButtonText}>
                            이 표현으로 한 문장 써보기
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                    {isPromptOpen ? (
                      <>
                        <Text style={styles.savedExpressionPrompt}>{promptText}</Text>
                        <Pressable
                          accessibilityRole="button"
                          style={[
                            styles.savedExpressionHistoryButton,
                            !hasLinkedHistory && styles.savedExpressionHistoryButtonDisabled
                          ]}
                          onPress={() => handleOpenSavedExpressionHistory(item)}
                          disabled={!hasLinkedHistory}
                        >
                          <Text
                            style={[
                              styles.savedExpressionHistoryButtonText,
                              !hasLinkedHistory && styles.savedExpressionHistoryButtonTextDisabled
                            ]}
                          >
                            질문 히스토리로 가기
                          </Text>
                        </Pressable>
                      </>
                    ) : null}
                  </>
                ) : null}

              </View>
            ) };
        });

  const tail: ReactElement[] = [];
  if (hasMoreSavedExpressions && !isSavedExpressionsLoading) {
    if (normalizedSavedExpressionSearch || selectedSavedExpressionTag) {
      tail.push(
        <Text key="load-more-notice" style={styles.loadMoreNotice}>
          지금까지 불러온 표현에서만 찾아요. 더 불러오면 함께 찾아요.
        </Text>
      );
    }
    tail.push(
      <LoadMoreButton
        key="load-more"
        isLoading={isLoadingMoreSavedExpressions}
        label="더 불러오기"
        onPress={loadMoreSavedExpressions}
      />
    );
  }

  return { head, rows, tail };
}

// 탭마다 오류 문구
export function RecordsErrorMessages({
  activeTab,
  diaryError,
  historyError,
  nowEnglishError,
  savedExpressionError
}: RecordsErrorMessagesProps) {
  const message = {
    history: historyError,
    expressions: savedExpressionError,
    diary: diaryError,
    now: nowEnglishError
  }[activeTab];

  return message ? (
    <View style={styles.listErrors}>
      <Text style={styles.errorText}>{message}</Text>
    </View>
  ) : null;
}

// 월 달력 모달
export function RecordsMonthCalendarModal({
  canGoToNextCalendarMonth,
  canGoToPreviousCalendarMonth,
  handleCloseCalendar,
  handleSelectCalendarDate,
  isCalendarOpen,
  monthCalendar,
  setCalendarMonthCursor
}: RecordsMonthCalendarModalProps) {
  return (
    <Modal visible={isCalendarOpen} transparent animationType="fade" onRequestClose={handleCloseCalendar}>
      <View style={styles.calendarModalOverlay}>
        <Pressable style={styles.calendarModalBackdrop} onPress={handleCloseCalendar} />
        <ModalSafeAreaView style={styles.calendarModalFrame}>
          <View style={styles.calendarModalCard}>
            <View style={styles.calendarModalHeader}>
              <View style={styles.calendarMonthNavRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="이전 달"
                  style={[
                    styles.calendarMonthNavButton,
                    !canGoToPreviousCalendarMonth && styles.calendarMonthNavButtonDisabled
                  ]}
                  disabled={!canGoToPreviousCalendarMonth}
                  onPress={() =>
                    setCalendarMonthCursor(
                      (current) => new Date(current.getFullYear(), current.getMonth() - 1, 1, 12)
                    )
                  }
                >
                  <ChevronIcon
                    direction="left"
                    size={18}
                    color={canGoToPreviousCalendarMonth ? colors.inkSoft : colors.inkMute}
                  />
                </Pressable>
                <Text style={styles.calendarModalTitle}>{monthCalendar.monthLabel}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="다음 달"
                  style={[
                    styles.calendarMonthNavButton,
                    !canGoToNextCalendarMonth && styles.calendarMonthNavButtonDisabled
                  ]}
                  disabled={!canGoToNextCalendarMonth}
                  onPress={() =>
                    setCalendarMonthCursor(
                      (current) => new Date(current.getFullYear(), current.getMonth() + 1, 1, 12)
                    )
                  }
                >
                  <ChevronIcon
                    direction="right"
                    size={18}
                    color={canGoToNextCalendarMonth ? colors.inkSoft : colors.inkMute}
                  />
                </Pressable>
              </View>
              <Pressable
                accessibilityRole="button"
                style={styles.calendarModalCloseButton}
                onPress={handleCloseCalendar}
              >
                <Text style={styles.calendarModalCloseText}>닫기</Text>
              </Pressable>
            </View>

            <View style={styles.calendarWeekHeader}>
              {CALENDAR_WEEKDAY_LABELS.map((label) => (
                <Text key={label} style={styles.calendarWeekLabel}>
                  {label}
                </Text>
              ))}
            </View>

            <View style={styles.calendarGrid}>
              {monthCalendar.cells.map((cell) => (
                <View key={cell.key} style={styles.calendarCellWrap}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${cell.dayNumber}일${cell.hasRecords ? ", 기록 있음" : ""}`}
                    accessibilityState={{ disabled: !cell.hasRecords, selected: cell.isSelected }}
                    hitSlop={4}
                    style={[
                      styles.calendarCell,
                      !cell.hasRecords && styles.calendarCellEmpty,
                      cell.hasRecords && styles.calendarCellHasRecords,
                      cell.isSelected && styles.calendarCellSelected,
                      !cell.isCurrentMonth && styles.calendarCellOutside
                    ]}
                    disabled={!cell.hasRecords}
                    onPress={() => handleSelectCalendarDate(cell.key)}
                  >
                    <Text
                      style={[
                        styles.calendarCellText,
                        !cell.hasRecords && styles.calendarCellTextEmpty,
                        cell.hasRecords && styles.calendarCellTextHasRecords,
                        cell.isSelected && styles.calendarCellTextSelected,
                        !cell.isCurrentMonth && styles.calendarCellTextOutside
                      ]}
                    >
                      {cell.dayNumber}
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        </ModalSafeAreaView>
      </View>
    </Modal>
  );
}
