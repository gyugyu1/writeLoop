import { useState, type ComponentProps } from "react";
import { SymbolView } from "expo-symbols";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import MonthStampCalendar, { type MonthStampCalendarCell } from "@/components/loop-card/month-stamp-calendar";
import { SheetFrame } from "@/components/stamp-card/stamp-card-sheets";
import { colors, inputLineFrame, minTouch, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

// 일기 쓰기의 날짜 칸. 'yyyy-mm-dd'를 글자로 고치게 하지 않고 '12월 1일 (화)'처럼 보이며, 누르면 달력 창에서 고른다.
// 날짜 고르기 부품을 새로 설치하지 않고 앱의 한 달 달력(MonthStampCalendar)을 쓴다(2026-12-01 화면 점검).

type SymbolName = ComponentProps<typeof SymbolView>["name"];
const CALENDAR_ICON: SymbolName = { ios: "calendar", android: "calendar_month", web: "calendar_month" };
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDateKey(key: string) {
  const matched = key.match(DATE_KEY);
  if (!matched) {
    return null;
  }
  const [, year, month, day] = matched;
  // 낮 12시로 두어 기기 시간대가 바뀌어도 날짜가 하루 밀리지 않게 한다
  return new Date(Number(year), Number(month) - 1, Number(day), 12);
}

function toDateKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** '12월 1일 (화)'. 올해가 아니면 앞에 'yyyy년'을 붙인다. 날짜 꼴이 아니면 받은 글 그대로 */
export function formatDiaryDateLabel(key: string, todayKey: string) {
  const date = parseDateKey(key);
  if (!date) {
    return key;
  }
  const label = `${date.getMonth() + 1}월 ${date.getDate()}일 (${WEEKDAYS[date.getDay()]})`;
  return todayKey.startsWith(`${date.getFullYear()}-`) ? label : `${date.getFullYear()}년 ${label}`;
}

/** 고르는 달의 칸(앞뒤 주를 채운 6주 이하). 오늘 뒤는 미래로 막는다 */
export function buildDatePickerCells(visibleMonth: Date, selectedKey: string, todayKey: string): MonthStampCalendarCell[] {
  const monthStart = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1, 12);
  const monthEnd = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0, 12);
  const cursor = new Date(monthStart);
  cursor.setDate(cursor.getDate() - monthStart.getDay());
  const end = new Date(monthEnd);
  end.setDate(end.getDate() + (6 - monthEnd.getDay()));
  const cells: MonthStampCalendarCell[] = [];
  while (cursor <= end) {
    const key = toDateKey(cursor);
    cells.push({
      key,
      day: cursor.getDate(),
      isCurrentMonth: cursor.getMonth() === visibleMonth.getMonth(),
      isToday: key === todayKey,
      isSelected: key === selectedKey,
      hasEntries: false,
      isFuture: key > todayKey
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return cells;
}

export default function DiaryDateField({
  value,
  todayKey,
  onChange
}: {
  /** yyyy-mm-dd */
  value: string;
  todayKey: string;
  onChange: (nextDate: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const selected = parseDateKey(value) ?? parseDateKey(todayKey) ?? new Date();
  const [visibleMonth, setVisibleMonth] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1, 12));
  const todayMonth = parseDateKey(todayKey) ?? new Date();
  const canGoNext =
    visibleMonth.getFullYear() < todayMonth.getFullYear() ||
    (visibleMonth.getFullYear() === todayMonth.getFullYear() && visibleMonth.getMonth() < todayMonth.getMonth());
  const label = formatDiaryDateLabel(value || todayKey, todayKey);

  function open() {
    setVisibleMonth(new Date(selected.getFullYear(), selected.getMonth(), 1, 12));
    setIsOpen(true);
  }

  function moveMonth(offset: number) {
    setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1, 12));
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`날짜 ${label}`}
        accessibilityHint="달력을 열어 일기 날짜를 골라요."
        onPress={open}
        style={styles.field}
        testID="diary-date-field"
      >
        <Text style={styles.fieldText}>{label}</Text>
        <SymbolView name={CALENDAR_ICON} size={18} weight="semibold" tintColor={colors.inkSoft} />
      </Pressable>

      <SheetFrame visible={isOpen} title="날짜 고르기" onClose={() => setIsOpen(false)}>
        <ScrollView contentContainerStyle={styles.sheetContent}>
          <MonthStampCalendar
            monthLabel={`${visibleMonth.getFullYear()}년 ${visibleMonth.getMonth() + 1}월`}
            cells={buildDatePickerCells(visibleMonth, value, todayKey)}
            onPressCell={(cell) => {
              onChange(cell.key);
              setIsOpen(false);
            }}
            onPrevMonth={() => moveMonth(-1)}
            onNextMonth={() => moveMonth(1)}
            canGoNext={canGoNext}
            disableFuture
            cellAccessibilityLabel={(cell) => formatDiaryDateLabel(cell.key, todayKey)}
            testID="diary-date-calendar"
          />
        </ScrollView>
      </SheetFrame>
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    ...inputLineFrame,
    flex: 1,
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: space.md
  },
  fieldText: { ...type.body, flex: 1, color: colors.ink, fontFamily: fontFamilyFor("700") },
  sheetContent: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xxl }
});
