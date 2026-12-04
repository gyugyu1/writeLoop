import { Pressable, StyleSheet, Text, View } from "react-native";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import type { NpcSuggestedExpression } from "@/lib/types";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import type { NpcExpressionSaveState } from "./use-npc-saved-expressions";

/** 엽서의 추천 표현 칸: 표현·뜻·예문과 원탭 저장(저장 중 중복 탭 막기, 저장됨 복원, 실패 안내). 오늘의 엽서 창과 이웃 수첩 보관함이 함께 쓴다. */
export function PostcardExpression({ suggestion, saves }: { suggestion: NpcSuggestedExpression; saves: NpcExpressionSaveState }) {
  const key = normalizeExpressionKey(suggestion.expression);
  const saved = saves.savedKeys.has(key);
  const saving = saves.savingKeys.has(key);
  const saveError = saves.errors[key];
  return (
    <View style={styles.suggestion}>
      <Text style={styles.caption}>오늘의 표현</Text>
      <Text style={styles.expression}>{suggestion.expression}</Text>
      {suggestion.meaningKo ? <Text style={styles.detail}>{suggestion.meaningKo}</Text> : null}
      {suggestion.exampleEn ? <Text style={styles.example}>{suggestion.exampleEn}</Text> : null}
      {saved ? (
        <Text accessibilityRole="text" style={styles.savedLabel}>✓ 저장됨</Text>
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel={`${suggestion.expression} 표현 저장`}
          accessibilityState={{ disabled: saving, busy: saving }} disabled={saving}
          style={[styles.saveButton, saving && styles.saveButtonBusy]} onPress={() => saves.onSave(suggestion)}>
          <Text style={styles.saveButtonText}>{saving ? "저장 중…" : "표현 저장"}</Text>
        </Pressable>
      )}
      {saveError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{saveError}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  suggestion: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.md, gap: space.xs },
  caption: { ...type.caption, color: colors.inkSoft },
  expression: { ...type.title, color: colors.ink },
  detail: { ...type.label, color: colors.inkSoft },
  example: { ...type.body, color: colors.ink },
  saveButton: { alignSelf: "flex-start", minHeight: minTouch, justifyContent: "center", borderColor: colors.ink,
    borderWidth: lineWidth, borderRadius: radius.chip, paddingHorizontal: space.md },
  saveButtonBusy: { opacity: 0.5 },
  saveButtonText: { ...type.label, color: colors.ink },
  savedLabel: { ...type.label, color: colors.ink, alignSelf: "flex-start", minHeight: minTouch, textAlignVertical: "center" },
  error: { ...type.label, color: colors.removed }
});
