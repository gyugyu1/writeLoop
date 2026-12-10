import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { currentHomeReadOwner } from "@/lib/api/home-read-cache";
import { cachedExpressions, subscribeExpressions } from "@/lib/saved-expression-cache";
import { toDateKey } from "@/lib/now-in-english/time";
import { practiceContext, practiceNotice, practiceSuggestions } from "@/lib/saved-expression-practice";
import type { SavedExpression, SavedExpressionPractice } from "@/lib/types";
import { colors, minTouch, radius, space, type } from "@/theme/loop-card";

/** 그 사용자의 저장 표현 가운데 덜 써 본 것(최대 2개). 저장 목록이 바뀌면 따라 바뀐다 */
export function useSavedExpressionSuggestions(userId?: number) {
  const owner = currentHomeReadOwner();
  const rows = useSyncExternalStore(subscribeExpressions, () => cachedExpressions(owner?.userId === userId ? owner : null));
  const today = toDateKey(new Date());
  return useMemo(() => practiceSuggestions(rows, today), [rows, today]);
}

/** 저장 표현의 영어·뜻·마을 출처. 읽기만 한다 */
export function SavedExpressionList({ items }: { items: readonly SavedExpression[] }) {
  return items.map(item => (
    <View key={item.id} style={styles.hint}>
      <Text style={styles.label}>{item.expression}</Text>
      {item.meaningKo ? <Text style={styles.caption}>{item.meaningKo}</Text> : null}
      {item.sourceType === "NPC_MISSION" ? <Text style={styles.caption}>이웃과의 대화에서</Text> : null}
      {item.sourceType === "VILLAGE_POSTCARD" ? <Text style={styles.caption}>아침 엽서에서</Text> : null}
      {item.sourceType === "WEEKLY_LETTER" ? <Text style={styles.caption}>주간 편지에서</Text> : null}
    </View>
  ));
}

export function SavedExpressionHints({ userId, onReveal }: { userId?: number; onReveal?: (ids: number[]) => void }) {
  const suggestions = useSavedExpressionSuggestions(userId);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (expanded && suggestions.length) onReveal?.(suggestions.map(item => item.id));
  }, [expanded, suggestions, onReveal]);
  if (!suggestions.length) return null;
  return (
    <View style={styles.group}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} style={styles.toggle}
        onPress={() => setExpanded(value => !value)}>
        <Text style={styles.label}>모아둔 표현</Text>
        <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.caption}>{expanded ? "접기" : "보기"}</Text>
      </Pressable>
      {expanded && <SavedExpressionList items={suggestions} />}
    </View>
  );
}

export function PracticeReceipt({ practice }: { practice?: SavedExpressionPractice }) {
  const message = practiceNotice(practice);
  return message ? <Text accessibilityLiveRegion="polite" style={styles.caption}>{message}</Text> : null;
}

export function PracticeStamp({ item }: { item: SavedExpression }) {
  if (!item.practiceCount || item.practiceCount <= 0) return null;
  const context = practiceContext(item);
  return <View style={styles.row}>
    <Text style={styles.stamp}>직접 써봄</Text>
    {context ? <Text style={styles.caption}>{context}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: space.xs },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  toggle: { minHeight: minTouch, alignSelf: "flex-start", flexDirection: "row", alignItems: "center",
    gap: space.sm, paddingHorizontal: space.md, borderRadius: radius.chip, borderWidth: 1,
    borderColor: colors.stampEmpty, backgroundColor: colors.panel },
  label: { ...type.label, color: colors.ink },
  caption: { ...type.caption, color: colors.inkSoft },
  hint: { backgroundColor: colors.sunken, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.chip },
  stamp: { ...type.caption, color: colors.stamp, borderColor: colors.stamp, borderWidth: 1, borderRadius: radius.pill,
    paddingHorizontal: space.sm, paddingVertical: space.xs }
});
