import { StyleSheet, Text, View } from "react-native";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import { ExpressionHintToggle } from "@/components/expression-hint-toggle";
import { ExpressionSaveChip } from "@/components/expression-save-chip";
import type { NpcSuggestedExpression } from "@/lib/types";
import { colors, radius, space, type } from "@/theme/loop-card";
import type { NpcExpressionSaveState } from "./use-npc-saved-expressions";

/** 엽서의 추천 표현: 기본은 접힌 '표현 힌트'이고, 열면 표현·뜻·예문과 원탭 저장(저장 중 중복 탭 막기, 저장됨 복원, 실패 안내)이 보인다. 오늘의 엽서 창과 이웃 수첩 보관함이 함께 쓴다. */
export function PostcardExpression({ suggestion, saves, expanded = false }: {
  suggestion: NpcSuggestedExpression; saves: NpcExpressionSaveState; expanded?: boolean;
}) {
  const key = normalizeExpressionKey(suggestion.expression);
  const saved = saves.savedKeys.has(key);
  const saving = Boolean(saves.restoring) || saves.savingKeys.has(key);
  const saveError = saves.errors[key];
  const expression = (
      <View style={styles.suggestion}>
        <View testID="postcard-expression-title" style={styles.titleRow}>
          <Text style={styles.expression}>{suggestion.expression}</Text>
          <ExpressionSaveChip expression={suggestion.expression} saved={saved} saving={saving}
            onSave={() => saves.onSave(suggestion)} />
        </View>
        {suggestion.meaningKo ? <Text style={styles.detail}>{suggestion.meaningKo}</Text> : null}
        {suggestion.exampleEn ? <Text style={styles.example}>{suggestion.exampleEn}</Text> : null}
        {saveError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{saveError}</Text> : null}
      </View>
  );
  return expanded ? expression : <ExpressionHintToggle testID="postcard-expression-hint">{expression}</ExpressionHintToggle>;
}

const styles = StyleSheet.create({
  suggestion: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.md, gap: space.xs },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", columnGap: space.sm },
  expression: { ...type.title, color: colors.ink, flexShrink: 1 },
  detail: { ...type.label, color: colors.inkSoft },
  example: { ...type.body, color: colors.ink },
  error: { ...type.label, color: colors.removed }
});
