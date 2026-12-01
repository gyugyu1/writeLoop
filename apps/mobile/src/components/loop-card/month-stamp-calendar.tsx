import type { ComponentProps } from "react";
import { SymbolView } from "expo-symbols";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

type SymbolName = ComponentProps<typeof SymbolView>["name"];

const PREV_ICON: SymbolName = { ios: "chevron.left", android: "chevron_left", web: "chevron_left" };
const NEXT_ICON: SymbolName = { ios: "chevron.right", android: "chevron_right", web: "chevron_right" };
const WEEK_LABELS = ["일", "월", "화", "수", "목", "금", "토"];

/** 달력 칸 하나. 기록이 있는 날은 도장 카드의 찍힌 칸처럼 빨간 잉크 원을 기울여 찍는다 */
export type MonthStampCalendarCell = {
  /** yyyy-mm-dd */
  key: string;
  day: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  hasEntries: boolean;
  isSelected?: boolean;
  isFuture?: boolean;
};

type MonthStampCalendarProps = {
  monthLabel: string;
  cells: MonthStampCalendarCell[];
  onPressCell: (cell: MonthStampCalendarCell) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  /** 다음 달로 넘길 수 있는지(기본 넘길 수 있음). 이번 달까지만 보이는 달력은 false */
  canGoNext?: boolean;
  /** 미래 날짜 칸을 막을지(기본 막지 않음) */
  disableFuture?: boolean;
  /** 칸마다 화면 읽기 이름. 없으면 날짜 숫자를 읽는다 */
  cellAccessibilityLabel?: (cell: MonthStampCalendarCell) => string;
  isLoading?: boolean;
  error?: string | null;
  testID?: string;
};

/**
 * 한 달 달력. 판(Panel) 안이나 창 안에 그대로 넣는다(스스로 판을 두르지 않는다).
 * 칸 모양은 색만이 아니라 모양으로도 구별한다: 기록 있음은 채운 원을 기울임, 오늘은 진갈색 점선 테두리,
 * 고른 날은 진갈색 굵은 테두리, 다른 달과 미래는 흐리게.
 */
export default function MonthStampCalendar({
  monthLabel,
  cells,
  onPressCell,
  onPrevMonth,
  onNextMonth,
  canGoNext = true,
  disableFuture = false,
  cellAccessibilityLabel,
  isLoading = false,
  error,
  testID
}: MonthStampCalendarProps) {
  return (
    <View style={styles.root} testID={testID}>
      <View style={styles.monthRow}>
        <MonthButton icon={PREV_ICON} label="이전 달" onPress={onPrevMonth} disabled={false} />
        <Text style={styles.monthTitle} accessibilityRole="header">
          {monthLabel}
        </Text>
        <MonthButton icon={NEXT_ICON} label="다음 달" onPress={onNextMonth} disabled={!canGoNext} />
      </View>

      {isLoading ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.accent} accessibilityLabel="달력을 불러오는 중" />
        </View>
      ) : null}
      {error ? (
        <Text style={styles.errorText} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <View style={styles.weekRow}>
        {WEEK_LABELS.map((label) => (
          <Text key={label} style={styles.weekLabel}>
            {label}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((cell) => {
          const disabled = disableFuture && Boolean(cell.isFuture);
          return (
            <View key={cell.key} style={styles.cellWrap}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={cellAccessibilityLabel ? cellAccessibilityLabel(cell) : String(cell.day)}
                accessibilityState={{ disabled, selected: Boolean(cell.isSelected) }}
                disabled={disabled}
                onPress={() => onPressCell(cell)}
                style={[
                  styles.cell,
                  cell.hasEntries && styles.cellStamped,
                  cell.isToday && styles.cellToday,
                  cell.isSelected && styles.cellSelected,
                  !cell.isCurrentMonth && styles.cellOutside,
                  cell.isFuture && styles.cellFuture
                ]}
              >
                <Text
                  style={[
                    styles.cellText,
                    cell.isToday && styles.cellTextToday,
                    cell.hasEntries && styles.cellTextStamped,
                    !cell.isCurrentMonth && !cell.hasEntries && styles.cellTextOutside
                  ]}
                >
                  {cell.day}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function MonthButton({
  icon,
  label,
  onPress,
  disabled
}: {
  icon: SymbolName;
  label: string;
  onPress: () => void;
  disabled: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.monthButton, disabled && styles.monthButtonDisabled, pressed && styles.pressed]}
    >
      <SymbolView name={icon} size={18} weight="bold" tintColor={disabled ? colors.stampEmpty : colors.ink} />
    </Pressable>
  );
}

const CELL = 40;

const styles = StyleSheet.create({
  root: { gap: space.sm },
  monthRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm
  },
  monthTitle: { ...type.title, fontSize: 17, color: colors.ink },
  monthButton: {
    width: minTouch,
    height: minTouch,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center"
  },
  monthButtonDisabled: { borderColor: colors.disabled },
  pressed: { transform: [{ scale: 0.96 }] },
  loadingRow: { minHeight: 32, alignItems: "center", justifyContent: "center" },
  errorText: { ...type.label, color: colors.removed },
  weekRow: { flexDirection: "row" },
  weekLabel: { flex: 1, textAlign: "center", ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: space.xs },
  cellWrap: { width: "14.285%", alignItems: "center", paddingVertical: 2 },
  cell: {
    width: CELL,
    height: CELL,
    borderRadius: CELL / 2,
    borderWidth: 2,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center"
  },
  // 기록이 있는 날: 도장 카드의 찍힌 칸과 같은 잉크, 같은 기울기
  cellStamped: {
    backgroundColor: colors.stamp,
    borderColor: colors.stamp,
    transform: [{ rotate: "-12deg" }]
  },
  // 오늘: 도장 카드의 '지금 칸'과 같은 주황 점선
  // 오늘: 진갈색 점선. 주황 점선은 도장 카드의 '지금 차수' 자리에만 쓴다(2026-12-01 화면 점검). 고른 날은 진갈색 실선이라 모양으로 구별된다
  cellToday: { borderColor: colors.ink, borderStyle: "dashed", borderWidth: 2 },
  cellSelected: { borderColor: colors.line, borderStyle: "solid", borderWidth: 3 },
  cellOutside: { opacity: 0.4 },
  cellFuture: { opacity: 0.3 },
  cellText: { ...type.label, fontSize: 15, color: colors.ink },
  cellTextToday: { color: colors.ink, fontFamily: fontFamilyFor("800") },
  cellTextStamped: { color: colors.panel, fontFamily: fontFamilyFor("800") },
  cellTextOutside: { color: colors.inkMute }
});
