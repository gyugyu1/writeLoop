import { router } from "expo-router";
import type { DiaryEntry } from "@/lib/types";
import { goToLobby } from "@/lib/lobby-navigation";
import type { ComponentProps, ReactNode } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import { PracticeStamp } from "@/components/saved-expression-practice";
import { SafeAreaView } from "react-native-safe-area-context";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import { SymbolView } from "expo-symbols";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import PillButton from "@/components/loop-card/pill-button";
import { ScrollFadeEdge, useHorizontalOverflow } from "@/components/loop-card/scroll-fade-edge";
import StampRow from "@/components/loop-card/stamp-row";
import { getDifficultyLabel } from "@/lib/difficulty";
import { buildLoginHref } from "@/lib/login-redirect";
import { formatNowInEnglishTime } from "@/lib/now-in-english";
import { CONTROL_MAX_FONT_SCALE, colors, lineWidth, space, type } from "@/theme/loop-card";
import {
  INITIAL_VISIBLE_DATE_GROUPS,
  CALENDAR_WEEKDAY_LABELS,
  buildSessionStampSlots,
  getLatestAttempt,
  formatHistoryDateHeading,
  formatSavedExpressionDate,
  formatSavedExpressionTagLabel,
  getVisibleSavedExpressionTags,
  escapeRegExp,
  getSavedExpressionPromptText,
  resolveSavedExpressionPracticeTarget
} from "./records-helpers";
import type { RecordsScreenValues } from "./records-screen-values";
import type { DiaryRecordGroup } from "./use-diary-records";
import { styles } from "./records-styles";

type SymbolName = ComponentProps<typeof SymbolView>["name"];

const CHEVRON_DOWN: SymbolName = { ios: "chevron.down", android: "expand_more", web: "expand_more" };
const CHEVRON_UP: SymbolName = { ios: "chevron.up", android: "expand_less", web: "expand_less" };
const CHEVRON_LEFT: SymbolName = { ios: "chevron.left", android: "chevron_left", web: "chevron_left" };
const CHEVRON_RIGHT: SymbolName = { ios: "chevron.right", android: "chevron_right", web: "chevron_right" };
const CALENDAR_ICON: SymbolName = { ios: "calendar", android: "calendar_month", web: "calendar_month" };
const PENCIL_ICON: SymbolName = { ios: "square.and.pencil", android: "edit", web: "edit" };

type RecordsProfileCardProps = Pick<
  RecordsScreenValues,
  | "currentUser"
  | "history"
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
  | "handleDateFeedLayout"
  | "handleDateGroupLayout"
  | "handleHistoryBoardLayout"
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
  | "isSavedExpressionsLoading"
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
  | "historyError"
  | "nowEnglishError"
  | "savedExpressionError"
> & { diaryError?: string };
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

// 탭 안 머리: 칸 이름과 개수, 오른쪽 알약 버튼(있으면)
function SectionHeader({
  title,
  meta,
  actionLabel,
  actionIcon,
  onAction
}: {
  title: string;
  meta?: string;
  actionLabel?: string;
  actionIcon?: SymbolName;
  onAction?: () => void;
}) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionHeaderRow}>
        <View style={styles.sectionHeaderCopy}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {title}
          </Text>
          {meta ? <Text style={styles.sectionMeta}>{meta}</Text> : null}
        </View>
        {actionLabel && onAction ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            style={({ pressed }) => [styles.calendarOpenButton, pressed && styles.pressed]}
            onPress={onAction}
          >
            {actionIcon ? <SymbolView name={actionIcon} size={16} weight="semibold" tintColor={colors.ink} /> : null}
            <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.calendarOpenButtonText}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

// 불러오는 중 판
function LoadingPanel({ title }: { title: string }) {
  return (
    <View style={styles.emptyCard}>
      <ActivityIndicator color={colors.accent} importantForAccessibility="no" accessibilityElementsHidden />
      <View style={styles.emptyCopy}>
        <Text style={styles.emptyTitle}>{title}</Text>
        <Text style={styles.emptyBody}>잠시만 기다려 주세요.</Text>
      </View>
    </View>
  );
}

// 라룹이가 건네는 빈 화면 안내. 할 일이 있으면 그 아래 주 버튼 하나
function MascotEmpty({
  title,
  body,
  actionLabel,
  onAction,
  children
}: {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  children?: ReactNode;
}) {
  return (
    <View style={styles.mascotEmpty}>
      <MascotBubble>
        <Text style={styles.emptyTitle}>{title}</Text>
        <Text style={styles.emptyBody}>{body}</Text>
      </MascotBubble>
      {actionLabel && onAction ? (
        <PillButton label={actionLabel} variant="primary" size="large" onPress={onAction} />
      ) : null}
      {children}
    </View>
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
      </View>
    </SafeAreaView>
  );
}

// 로그인 안내: 라룹이 말풍선과 로그인 버튼
export function RecordsLoginCard({ activeTab }: Pick<RecordsScreenValues, "activeTab">) {
  // 로그인 뒤 누른 탭으로 돌아온다. 작문 기록 탭은 탭 없는 주소(기본 탭)로 돌아온다.
  const redirectTo = activeTab === "history" ? "/records" : `/records?tab=${activeTab}`;

  return (
    <MascotEmpty
      title="로그인이 필요해요"
      body="작문과 일기 기록은 로그인한 뒤 날짜별로 모아볼 수 있어요."
      actionLabel="로그인 하기"
      onAction={() => router.push(buildLoginHref(redirectTo))}
    />
  );
}

// 계정 요약 한 줄: 이름과 연속 학습·질문·문장 수. 이메일은 내정보에, 오늘 일기 쓰기는 일기 탭에 있어 여기서는 뺐다
// (2026-12-01 화면 점검: 이름·이메일·통계·버튼 판이 화면 1/3을 차지하고 내정보와 겹쳤다)
export function RecordsProfileCard({
  currentUser,
  history,
  todayStatus
}: RecordsProfileCardProps) {
  if (!currentUser) {
    return null;
  }
  return (
    <View style={styles.profileSummary} testID="records-profile-summary">
      <Text style={styles.profileSummaryText} numberOfLines={2}>
        <Text style={styles.name}>{currentUser.displayName}</Text>
        {"  "}
        <Text testID="records-metric-line">
          {`${todayStatus?.streakDays ?? 0}일 연속 학습 · 질문 ${(
            todayStatus?.totalAnswerSessions ?? history.length
          ).toLocaleString("ko-KR")}개 · 문장 ${(todayStatus?.totalWrittenSentences ?? 0).toLocaleString("ko-KR")}개`}
        </Text>
      </Text>
    </View>
  );
}

const CONTENT_TABS: { key: RecordsContentTabRowProps["activeTab"]; label: string }[] = [
  { key: "history", label: "영어 답변" },
  { key: "now", label: "지금 생각나는 대로" },
  { key: "diary", label: "일기" },
  { key: "expressions", label: "저장 표현" },
  { key: "neighbors", label: "이웃 대화" }
];

// 탭은 한 줄·48dp다. 좁은 폭이나 큰 글자에서도 옆으로 밀어 모든 탭을 볼 수 있다.
// 오른쪽에 더 있는 탭이 알약 테두리에 글자째 잘려 보이지 않게(360dp에서 '저장 표현' 잘림), 더 볼 것이 있을 때만 오른쪽 가장자리를 흐리게 한다
export function RecordsContentTabRow({
  activeTab,
  setActiveTab
}: RecordsContentTabRowProps) {
  const overflow = useHorizontalOverflow();
  return (
    <View style={styles.contentTabRow} accessibilityRole="tablist">
      {/* 탭 글자와 흐림 띠는 바깥 알약 테두리 안쪽 여백(space.xs)의 안에서만 잘려, 어떤 글자도 테두리 선에 걸치지 않는다 */}
      <View style={styles.contentTabClip} testID="records-tab-clip">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.contentTabScroll}
        testID="records-tab-scroll"
        scrollEventThrottle={16}
        onLayout={overflow.onLayout}
        onContentSizeChange={overflow.onContentSizeChange}
        onScroll={overflow.onScroll}
      >
        {CONTENT_TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: isActive }}
              style={[styles.contentTabButton, isActive && styles.contentTabButtonActive]}
              onPress={() => setActiveTab(tab.key)}
            >
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                style={[styles.contentTabButtonText, isActive && styles.contentTabButtonTextActive]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <ScrollFadeEdge visible={overflow.hasMoreRight} rgb={[255, 246, 230]} />
      </View>
    </View>
  );
}

// 더 보기 알약(전체 보기, 이전 기록 더 보기)
function MoreButton({
  label,
  onPress,
  busy
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={busy === undefined ? undefined : { disabled: busy, busy }}
      disabled={busy}
      style={({ pressed }) => [styles.showMoreButton, busy && styles.showMoreButtonBusy, pressed && styles.pressed]}
      onPress={onPress}
    >
      <Text style={styles.showMoreButtonText}>{label}</Text>
    </Pressable>
  );
}

// 작문 기록 탭: 머리와 달력 버튼, 날짜별 묶음, 모두 보기, 더 불러오기
export function RecordsHistoryTab({
  groupedHistoryEntries,
  handleDateFeedLayout,
  handleDateGroupLayout,
  handleHistoryBoardLayout,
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
}: RecordsHistoryTabProps) {
  return (
    <View style={styles.historyBoard} onLayout={handleHistoryBoardLayout}>
      <SectionHeader
        title="날짜별 기록"
        meta={`${todayStatus?.totalAnswerSessions ?? history.length}개의 질문`}
        actionLabel="달력"
        actionIcon={CALENDAR_ICON}
        onAction={handleOpenCalendar}
      />

      {isHistoryLoading ? (
        <LoadingPanel title="작문 기록을 불러오고 있어요" />
      ) : groupedHistoryEntries.length === 0 ? (
        <MascotEmpty
          title="아직 기록이 없어요"
          body="오늘의 질문으로 첫 작문을 시작해 보세요."
          actionLabel="홈으로 가기"
          onAction={() => goToLobby()}
        />
      ) : (
        <View style={styles.dateFeed} onLayout={handleDateFeedLayout}>
          {visibleGroupedHistoryEntries.map(({ dateKey, sessions }) => {
            const isOpen = openDates[dateKey] ?? false;

            return (
              <View
                key={dateKey}
                onLayout={(event) => handleDateGroupLayout(dateKey, event)}
                style={styles.dateGroup}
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
                  <SymbolView
                    name={isOpen ? CHEVRON_UP : CHEVRON_DOWN}
                    size={18}
                    weight="bold"
                    tintColor={colors.ink}
                  />
                </Pressable>

                {isOpen ? (
                  <View style={styles.questionStack}>
                    {sessions.map((session) => {
                      const latestAttempt = getLatestAttempt(session);
                      const stampSlots = buildSessionStampSlots(session);

                      return (
                        <Pressable
                          key={session.sessionId}
                          accessibilityRole={latestAttempt ? "button" : undefined}
                          accessibilityHint={latestAttempt ? "이 질문에 쓴 답과 피드백을 봐요" : undefined}
                          style={({ pressed }) => [
                            styles.questionCard,
                            pressed && latestAttempt && styles.questionCardPressed
                          ]}
                          disabled={!latestAttempt}
                          onPress={() =>
                            latestAttempt ? handleOpenSession(session) : undefined
                          }
                        >
                          <Text style={styles.questionEn}>{session.questionEn}</Text>
                          <Text style={styles.questionKo}>{session.questionKo}</Text>
                          <Text style={styles.difficultyMeta}>{`난이도 ${getDifficultyLabel(session.difficulty)}`}</Text>
                          {stampSlots.length > 0 ? (
                            <View style={styles.cardStamps}>
                              <StampRow slots={stampSlots} />
                            </View>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      {groupedHistoryEntries.length > INITIAL_VISIBLE_DATE_GROUPS ? (
        <MoreButton
          label={
            showAllDateGroups
              ? "최근 기록만 보기"
              : `전체 보기${hiddenDateGroupCount > 0 ? ` (${hiddenDateGroupCount}일 더)` : ""}`
          }
          onPress={() => setShowAllDateGroups((current) => !current)}
        />
      ) : null}
      {hasMoreHistory ? (
        <MoreButton
          label={isLoadingMoreHistory ? "불러오는 중" : "이전 기록 더 보기"}
          busy={isLoadingMoreHistory}
          onPress={() => void loadMoreHistory()}
        />
      ) : null}
    </View>
  );
}

// 영어일기 탭
export type RecordsDiaryTabProps = {
  diaryRecordGroups: DiaryRecordGroup[];
  diaryEntryCount: number;
  isDiaryLoading: boolean;
};

const CHEVRON_RIGHT_ICON: SymbolName = { ios: "chevron.right", android: "chevron_right", web: "chevron_right" };

/** 목록 카드의 미리 보기: 마지막으로 고쳐 쓴 글(없으면 처음 글) 한 줄로 */
function getDiaryPreview(entry: DiaryEntry) {
  const latestAttempt = entry.attempts?.[entry.attempts.length - 1];
  return (latestAttempt?.diaryText || entry.content || "").trim().replace(/\s+/g, " ");
}

function getDiaryFeedbackLabel(entry: DiaryEntry) {
  const count = entry.attempts?.length ?? 0;
  return count > 0 ? `피드백 ${count}번` : "피드백 전";
}

// 영어일기 탭: 다른 탭처럼 날짜별 일기 목록(누르면 그 일기). 달력은 머리 줄의 보조 버튼으로 일기 화면의 달력을 연다
export function RecordsDiaryTab({ diaryRecordGroups, diaryEntryCount, isDiaryLoading }: RecordsDiaryTabProps) {
  return (
    <View style={styles.historyBoard}>
      <SectionHeader
        title="영어일기 기록"
        meta={`모두 ${diaryEntryCount}편`}
        actionLabel="달력"
        actionIcon={CALENDAR_ICON}
        onAction={() => router.push("/diary" as never)}
      />

      {isDiaryLoading ? (
        <LoadingPanel title="영어일기 기록을 불러오고 있어요" />
      ) : diaryRecordGroups.length === 0 ? (
        <MascotEmpty
          title="아직 쓴 일기가 없어요"
          body="오늘 있었던 일을 영어로 몇 줄 남겨 보세요."
          actionLabel="오늘 일기 쓰기"
          onAction={() => router.push("/diary/write" as never)}
        />
      ) : (
        <View style={styles.dateFeed}>
          {diaryRecordGroups.map((group) => (
            <View key={group.dateKey} style={styles.dateGroup} testID="diary-date-group">
              <View style={styles.dateHeading}>
                <View style={styles.dateHeadingCopy}>
                  <Text style={styles.dateTitle}>{group.label}</Text>
                  <Text style={styles.dateMeta}>{`${group.entries.length}편`}</Text>
                </View>
              </View>

              <View style={styles.questionStack}>
                {group.entries.map((entry) => {
                  const preview = getDiaryPreview(entry);
                  const title = entry.title?.trim() || "제목 없는 일기";
                  return (
                    <Pressable
                      key={entry.entryId}
                      accessibilityRole="button"
                      accessibilityLabel={`${title} 열기`}
                      style={({ pressed }) => [styles.diaryRecordCard, pressed && styles.questionCardPressed]}
                      onPress={() =>
                        router.push({ pathname: "/diary/[entryId]", params: { entryId: entry.entryId } } as never)
                      }
                    >
                      <View style={styles.diaryRecordCopy}>
                        <Text style={styles.diaryRecordTitle}>{title}</Text>
                        {preview ? (
                          <Text style={styles.diaryRecordPreview} numberOfLines={2}>
                            {preview}
                          </Text>
                        ) : null}
                        <Text style={styles.difficultyMeta}>{getDiaryFeedbackLabel(entry)}</Text>
                      </View>
                      <SymbolView name={CHEVRON_RIGHT_ICON} size={18} weight="semibold" tintColor={colors.inkSoft} />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

// 지금 생각나는 대로(Now in English) 탭
export function RecordsNowTab({
  isNowEnglishLoading,
  nowEnglishEntries,
  nowEnglishRecordGroups
}: RecordsNowTabProps) {
  return (
    <View style={styles.historyBoard}>
      <SectionHeader
        title="지금 생각나는 대로 기록"
        meta={`모두 ${nowEnglishEntries.length}줄`}
        actionLabel="지금 쓰기"
        actionIcon={PENCIL_ICON}
        onAction={() => router.push("/now" as never)}
      />

      {isNowEnglishLoading ? (
        <LoadingPanel title="지금 생각나는 대로 기록을 불러오고 있어요" />
      ) : nowEnglishRecordGroups.length === 0 ? (
        <MascotEmpty
          title="아직 남긴 한 줄이 없어요"
          body="지금 하고 있는 일이나 떠오른 생각을 한 줄로 먼저 남겨보세요."
          actionLabel="지금 쓰기"
          onAction={() => router.push("/now" as never)}
        />
      ) : (
        <View style={styles.dateFeed}>
          {nowEnglishRecordGroups.map((group) => (
            <View key={group.dateKey} style={styles.dateGroup}>
              <View style={styles.dateHeading}>
                <View style={styles.dateHeadingCopy}>
                  <Text style={styles.dateTitle}>{group.label}</Text>
                  <Text style={styles.dateMeta}>{`${group.entries.length}줄`}</Text>
                </View>
              </View>

              <View style={styles.questionStack}>
                {group.entries.map((entry) => (
                  <View key={entry.id} style={styles.nowRecordCard}>
                    <Text style={styles.nowRecordTime}>{formatNowInEnglishTime(entry.createdAt)}</Text>
                    <Text style={styles.nowRecordText}>{entry.text}</Text>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

// 저장 표현 탭: 검색·태그·태그 연습, 표현 카드
export function RecordsSavedExpressionsTab({
  deletingSavedExpressionIds,
  findHistorySessionForSavedExpression,
  handleDeleteSavedExpression,
  handleOpenSavedExpressionHistory,
  handlePracticeSavedExpression,
  handlePracticeSelectedSavedExpressionTag,
  handleResetSavedExpressionControls,
  handleSelectSavedExpressionTag,
  isSavedExpressionsLoading,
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
}: RecordsSavedExpressionsTabProps) {
  return (
    <View style={styles.historyBoard}>
      <SectionHeader title="저장한 표현" meta={savedExpressionSectionMeta} />

      {savedExpressions.length > 0 ? (
        <View style={styles.savedExpressionControls}>
          <AppTextInput
            value={savedExpressionSearchQuery}
            onChangeText={setSavedExpressionSearchQuery}
            placeholder="표현, 뜻, 예문, 질문, 태그 검색"
            placeholderTextColor={colors.inkMute}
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
                  hitSlop={12}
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
                  style={[
                    styles.savedExpressionTagPracticeLink,
                    !selectedTagPracticeCandidate && styles.savedExpressionTagPracticeLinkDisabled
                  ]}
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

      {isSavedExpressionsLoading ? (
        <LoadingPanel title="표현 목록을 불러오고 있어요" />
      ) : savedExpressions.length === 0 ? (
        <MascotEmpty
          title="아직 저장한 표현이 없어요"
          body="피드백 화면이나 AI 코치 추천 카드에서 마음에 드는 표현을 저장해 보세요."
          actionLabel="질문 풀러 가기"
          onAction={() => goToLobby()}
        />
      ) : visibleSavedExpressions.length === 0 ? (
        <MascotEmpty
          title="검색 결과가 없어요"
          body="다른 검색어로 다시 찾아보거나 태그 정렬을 초기화해 보세요."
          actionLabel="검색 초기화"
          onAction={handleResetSavedExpressionControls}
        />
      ) : (
        <View style={styles.savedExpressionList}>
          {visibleSavedExpressions.map((item) => {
            const promptText = getSavedExpressionPromptText(item);
            const linkedHistorySession = findHistorySessionForSavedExpression(item);
            const practiceTarget = resolveSavedExpressionPracticeTarget(
              item,
              linkedHistorySession
            );
            const savedExpressionTags = getVisibleSavedExpressionTags(item);
            const isPromptOpen = Boolean(openSavedExpressionPrompts[item.id]);
            const hasLinkedHistory = Boolean(linkedHistorySession);
            const isDeleting = deletingSavedExpressionIds[item.id] === true;

            return (
              <View key={item.id} style={styles.savedExpressionCard}>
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
                              hitSlop={8}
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
                      accessibilityLabel={`${item.expression} 삭제`}
                      accessibilityState={{ disabled: isDeleting, busy: isDeleting }}
                      style={({ pressed }) => [styles.savedExpressionDeleteButton, pressed && styles.pressed]}
                      onPress={() => handleDeleteSavedExpression(item)}
                      disabled={isDeleting}
                    >
                      {isDeleting ? (
                        <ActivityIndicator color={colors.removed} size="small" />
                      ) : (
                        <SymbolView
                          name={{ ios: "trash", android: "delete", web: "delete" }}
                          size={18}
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
                <PracticeStamp item={item} />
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
                          accessibilityState={{ disabled: !hasLinkedHistory }}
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
            );
          })}
        </View>
      )}
    </View>
  );
}

// 탭마다 오류 문구
export function RecordsErrorMessages({
  activeTab,
  diaryError = "",
  historyError,
  nowEnglishError,
  savedExpressionError
}: RecordsErrorMessagesProps) {
  return (
    <>
      {activeTab === "history" && historyError ? (
        <Text style={styles.errorText} accessibilityLiveRegion="polite">{historyError}</Text>
      ) : null}
      {activeTab === "expressions" && savedExpressionError ? (
        <Text style={styles.errorText} accessibilityLiveRegion="polite">{savedExpressionError}</Text>
      ) : null}
      {activeTab === "diary" && diaryError ? (
        <Text style={styles.errorText} accessibilityLiveRegion="polite">{diaryError}</Text>
      ) : null}
      {activeTab === "now" && nowEnglishError ? (
        <Text style={styles.errorText} accessibilityLiveRegion="polite">{nowEnglishError}</Text>
      ) : null}
    </>
  );
}

// 월 달력 창. 기록이 있는 날은 도장이 찍힌 칸으로 보인다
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
        <Pressable
          style={styles.calendarModalBackdrop}
          accessibilityLabel="달력 닫기"
          onPress={handleCloseCalendar}
        />
        <ModalSafeAreaView style={styles.calendarModalFrame}>
          <View style={styles.calendarModalCard}>
            <View style={styles.calendarModalHeader}>
              <View style={styles.calendarMonthNavRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="이전 달"
                  accessibilityState={{ disabled: !canGoToPreviousCalendarMonth }}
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
                  <SymbolView
                    name={CHEVRON_LEFT}
                    size={18}
                    weight="bold"
                    tintColor={canGoToPreviousCalendarMonth ? colors.ink : colors.stampEmpty}
                  />
                </Pressable>
                <Text style={styles.calendarModalTitle} accessibilityRole="header">
                  {monthCalendar.monthLabel}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="다음 달"
                  accessibilityState={{ disabled: !canGoToNextCalendarMonth }}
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
                  <SymbolView
                    name={CHEVRON_RIGHT}
                    size={18}
                    weight="bold"
                    tintColor={canGoToNextCalendarMonth ? colors.ink : colors.stampEmpty}
                  />
                </Pressable>
              </View>
              <PillButton label="닫기" onPress={handleCloseCalendar} />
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
                    style={[
                      styles.calendarCell,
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

            <Text style={styles.calendarFooterMeta}>도장이 찍힌 날을 누르면 그날 기록으로 가요.</Text>
          </View>
        </ModalSafeAreaView>
      </View>
    </Modal>
  );
}

