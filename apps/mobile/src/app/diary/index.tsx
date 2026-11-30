import { router, useLocalSearchParams } from "expo-router";
import { goToLobby } from "@/lib/lobby-navigation";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import MonthStampCalendar from "@/components/loop-card/month-stamp-calendar";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import TopPillBar from "@/components/loop-card/top-pill-bar";
import { EmptyStatePanel } from "@/components/stamp-card/stamp-card-parts";
import { getDiaryEntries } from "@/lib/api";
import { buildLoginHref } from "@/lib/login-redirect";
import { useSession } from "@/lib/session";
import type { DiaryEntry } from "@/lib/types";
import { useVillageBgmWritingScreen } from "@/lib/audio/use-village-bgm-writing";
import { colors, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";
import SignInGate, { buildReturnPath } from "@/components/sign-in-gate";

// 영어일기 기록: 일기를 쓴 날에 도장이 찍힌 달력과 고른 날의 일기 목록, 하단 '오늘의 일기 쓰기'.

type DiaryCalendarCell = {
  key: string;
  day: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  hasEntries: boolean;
  isFuture: boolean;
};

const SEOUL_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

function formatDateKey(date: Date) {
  const parts = SEOUL_DATE_FORMATTER.formatToParts(date);
  const lookup = Object.fromEntries(
    parts
      .filter((part) => part.type === "year" || part.type === "month" || part.type === "day")
      .map((part) => [part.type, part.value])
  ) as Record<"year" | "month" | "day", string>;

  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

function todayDateKey() {
  return formatDateKey(new Date());
}

function parseDateKey(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map((value) => Number(value));
  return new Date(year, month - 1, day, 12);
}

function addDays(date: Date, days: number) {
  const nextDate = new Date(date);
  nextDate.setDate(nextDate.getDate() + days);
  return nextDate;
}

function getMonthStart(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1, 12);
}

function isSameMonth(left: Date, right: Date) {
  return left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth();
}

function formatMonthLabel(date: Date) {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long"
  }).format(date);
}

function formatDateHeading(dateKey: string) {
  const date = parseDateKey(dateKey);
  return new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    weekday: "short"
  }).format(date);
}

function getEntryDateKey(entry: DiaryEntry) {
  return entry.entryDate || formatDateKey(new Date(entry.createdAt));
}

function getPreview(entry: DiaryEntry) {
  const latestAttempt = entry.attempts?.[entry.attempts.length - 1];
  const text = latestAttempt?.diaryText || entry.content || "";
  return text.trim().replace(/\s+/g, " ").slice(0, 120);
}

function getAttemptLabel(entry: DiaryEntry) {
  const count = entry.attempts?.length ?? 0;
  if (count <= 0) {
    return "초안";
  }
  return `${count}번 피드백`;
}

function getMoodTags(entry: DiaryEntry) {
  const seen = new Set<string>();
  const values = (entry.tags?.length ? entry.tags : entry.mood ? [entry.mood] : []).map((tag) => tag.trim());
  return values.filter((tag) => {
    if (!tag || seen.has(tag)) {
      return false;
    }

    seen.add(tag);
    return true;
  });
}

function buildMonthCalendar(
  visibleMonth: Date,
  entryDateKeys: Set<string>,
  selectedDateKey: string,
  todayKey: string
): DiaryCalendarCell[] {
  const monthStart = getMonthStart(visibleMonth);
  const monthEnd = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0, 12);
  const calendarStart = addDays(monthStart, -monthStart.getDay());
  const calendarEnd = addDays(monthEnd, 6 - monthEnd.getDay());
  const cells: DiaryCalendarCell[] = [];

  for (
    let currentDate = new Date(calendarStart);
    currentDate <= calendarEnd;
    currentDate = addDays(currentDate, 1)
  ) {
    const dateKey = formatDateKey(currentDate);
    cells.push({
      key: dateKey,
      day: currentDate.getDate(),
      isCurrentMonth: isSameMonth(currentDate, visibleMonth),
      isToday: dateKey === todayKey,
      isSelected: dateKey === selectedDateKey,
      hasEntries: entryDateKeys.has(dateKey),
      isFuture: dateKey > todayKey
    });
  }

  return cells;
}

function DiaryListScreenContent() {
  // 마을에서 열었으면 마을 배경음악을 낮춰 이어 간다
  useVillageBgmWritingScreen();
  const { currentUser, isHydrating } = useSession();
  const insets = useSafeAreaInsets();
  const todayKey = useMemo(() => todayDateKey(), []);
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [visibleMonth, setVisibleMonth] = useState(() => getMonthStart(parseDateKey(todayKey)));
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState("");

  const entriesByDate = useMemo(() => {
    const grouped = new Map<string, DiaryEntry[]>();
    entries.forEach((entry) => {
      const dateKey = getEntryDateKey(entry);
      grouped.set(dateKey, [...(grouped.get(dateKey) ?? []), entry]);
    });

    grouped.forEach((items, dateKey) => {
      grouped.set(
        dateKey,
        [...items].sort(
          (left, right) =>
            new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime()
        )
      );
    });

    return grouped;
  }, [entries]);

  const entryDateKeys = useMemo(() => new Set(entriesByDate.keys()), [entriesByDate]);
  const selectedEntries = entriesByDate.get(selectedDateKey) ?? [];
  const todayEntries = entriesByDate.get(todayKey) ?? [];
  const monthCalendar = useMemo(
    () => buildMonthCalendar(visibleMonth, entryDateKeys, selectedDateKey, todayKey),
    [entryDateKeys, selectedDateKey, todayKey, visibleMonth]
  );
  const canGoToNextMonth = useMemo(
    () => !isSameMonth(visibleMonth, getMonthStart(parseDateKey(todayKey))),
    [todayKey, visibleMonth]
  );

  const loadEntries = useCallback(async () => {
    if (!currentUser) {
      setEntries([]);
      setError("");
      setIsLoading(false);
      return;
    }

    try {
      setError("");
      const nextEntries = await getDiaryEntries();
      setEntries(nextEntries);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "영어일기 기록을 불러오지 못했어요.");
    } finally {
      setIsLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    setIsLoading(true);
    void loadEntries();
  }, [loadEntries]);

  async function handleRefresh() {
    setIsRefreshing(true);
    await loadEntries();
    setIsRefreshing(false);
  }

  function handleChangeMonth(direction: -1 | 1) {
    setVisibleMonth((current) => getMonthStart(new Date(current.getFullYear(), current.getMonth() + direction, 1, 12)));
  }

  function handleSelectDate(dateKey: string) {
    if (dateKey > todayKey) {
      return;
    }

    setSelectedDateKey(dateKey);
    setVisibleMonth(getMonthStart(parseDateKey(dateKey)));
  }

  function handleOpenEntry(entry: DiaryEntry) {
    router.push({
      pathname: "/diary/[entryId]",
      params: { entryId: entry.entryId }
    });
  }

  function handleWriteToday() {
    const existingTodayEntry = todayEntries[0];
    if (existingTodayEntry) {
      handleOpenEntry(existingTodayEntry);
      return;
    }

    router.push("/diary/write");
  }

  // 위 알약 줄의 뒤로 가기: 앞 화면이 있으면 돌아가고, 없으면(완료 화면에서 바꿔 온 경우 등) 로비로
  function handleBack() {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    goToLobby();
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
      <View style={[styles.safeArea, styles.gateShell, { paddingTop: insets.top }]}>
        <EmptyStatePanel
          title="로그인이 필요해요"
          body="저장한 영어일기 기록은 로그인 후 확인할 수 있어요."
          actionLabel="로그인하기"
          onAction={() => router.push(buildLoginHref("/diary"))}
        />
      </View>
    );
  }

  const isTodaySelected = selectedDateKey === todayKey;

  return (
    <View style={styles.safeArea}>
      <TopPillBar title="영어일기" leading="back" onPressLeading={handleBack} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 96 + Math.max(insets.bottom, 0) }
        ]}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        <Panel testID="diary-list-calendar">
          <MonthStampCalendar
            monthLabel={formatMonthLabel(visibleMonth)}
            cells={monthCalendar}
            onPressCell={(cell) => handleSelectDate(cell.key)}
            onPrevMonth={() => handleChangeMonth(-1)}
            onNextMonth={() => handleChangeMonth(1)}
            canGoNext={canGoToNextMonth}
            disableFuture
            cellAccessibilityLabel={(cell) => `${cell.key} 일기 보기`}
          />
        </Panel>

        {error ? (
          <Text style={styles.errorText} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}

        <View style={styles.selectedDateSection}>
          <View style={styles.selectedDateHeader}>
            <View style={styles.selectedDateCopy}>
              <Text style={styles.selectedDateTitle}>{formatDateHeading(selectedDateKey)}</Text>
              <Text style={styles.selectedDateMeta}>
                {selectedEntries.length > 0
                  ? `${selectedEntries.length}개의 일기가 있어요`
                  : isTodaySelected
                    ? "오늘 아직 남긴 일기가 없어요"
                    : "이날 작성한 일기가 없어요"}
              </Text>
            </View>
            {isTodaySelected ? (
              <View style={styles.todayBadge}>
                <Text style={styles.todayBadgeText}>오늘</Text>
              </View>
            ) : null}
          </View>

          {selectedEntries.length > 0 ? (
            <View style={styles.entryList}>
              {selectedEntries.map((entry) => (
                <Pressable
                  key={entry.entryId}
                  style={({ pressed }) => [styles.entryCard, pressed && styles.pressed]}
                  onPress={() => handleOpenEntry(entry)}
                  accessibilityRole="button"
                  accessibilityLabel="영어일기 열기"
                >
                  <View style={styles.entryCopy}>
                    <Text style={styles.entryTitle}>{entry.title?.trim() || "Untitled diary"}</Text>
                    {getPreview(entry) ? (
                      <Text style={styles.entryPreview} numberOfLines={2}>
                        {getPreview(entry)}
                      </Text>
                    ) : null}
                    <View style={styles.entryMetaRow}>
                      <Text style={styles.entryBadge}>{getAttemptLabel(entry)}</Text>
                      {getMoodTags(entry).map((tag) => (
                        <Text key={tag} style={styles.entryBadge}>
                          {tag}
                        </Text>
                      ))}
                    </View>
                  </View>
                  <SymbolView
                    name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                    size={18}
                    weight="semibold"
                    tintColor={colors.inkSoft}
                  />
                </Pressable>
              ))}
            </View>
          ) : (
            <MascotBubble testID="diary-list-empty">
              <Text style={styles.emptyTitle}>
                {isTodaySelected ? "오늘의 일기를 기다리고 있어요" : "비어 있는 날짜예요"}
              </Text>
              <Text style={styles.emptyBody}>
                {isTodaySelected
                  ? "아래 버튼을 눌러 오늘 하루를 영어로 짧게 남겨보세요."
                  : "이 날짜에는 저장된 영어일기가 없어요."}
              </Text>
            </MascotBubble>
          )}
        </View>
      </ScrollView>

      <View style={[styles.bottomBar, { bottom: 0, paddingBottom: space.sm + insets.bottom }]}>
        <PillButton
          label={todayEntries.length > 0 ? "오늘 일기 이어보기" : "오늘의 일기 쓰기"}
          variant="primary"
          size="large"
          onPress={handleWriteToday}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.ground },
  centered: { alignItems: "center", justifyContent: "center" },
  gateShell: { paddingHorizontal: space.lg, justifyContent: "center" },
  content: { paddingHorizontal: space.lg, paddingTop: space.xs, gap: space.lg },
  errorText: { ...type.label, color: colors.removed },
  selectedDateSection: { gap: space.md },
  selectedDateHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  selectedDateCopy: { flex: 1, gap: 2 },
  selectedDateTitle: { ...type.title, fontSize: 18, lineHeight: 24, color: colors.ink },
  selectedDateMeta: { ...type.caption, color: colors.inkSoft },
  todayBadge: {
    paddingVertical: space.xs,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderStyle: "dashed",
    // 오늘 표시는 달력의 오늘 칸과 같은 진갈색 점선(주황은 지금 할 미션 자리에만)
    borderColor: colors.ink,
    backgroundColor: colors.paper
  },
  todayBadgeText: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  emptyTitle: { ...type.title, fontSize: 18, lineHeight: 24, color: colors.ink },
  emptyBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  entryList: { gap: space.md },
  entryCard: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    borderRadius: radius.panel,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingVertical: space.md + 2,
    paddingHorizontal: space.lg
  },
  pressed: { transform: [{ scale: 0.98 }] },
  entryCopy: { flex: 1, gap: space.xs },
  entryTitle: { ...type.question, color: colors.ink },
  entryPreview: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  entryMetaRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: 2 },
  entryBadge: {
    ...type.caption,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkSoft,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.paper,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stampEmpty,
    overflow: "hidden"
  },
  // 아래 탭바 바로 위에 붙는 주 버튼 줄
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.sm,
    backgroundColor: colors.ground
  }
});

// 로그인하지 않았으면 로그인 화면으로 보낸다(모바일은 게스트 쓰기가 없다. components/sign-in-gate.tsx)
export default function DiaryListScreen() {
  return (
    <SignInGate returnPath={buildReturnPath("/diary", useLocalSearchParams<Record<string, string>>())}>
      <DiaryListScreenContent />
    </SignInGate>
  );
}
