import { StyleSheet, Text } from "react-native";
import { formatSavedExpressionPracticeNotice } from "@/lib/saved-expression-review";
import type { SavedExpressionPractice } from "@/lib/types";
import { colors, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

/** 저장해 둔 표현을 직접 써냈을 때의 한 줄. 써낸 것이 없으면 그리지 않는다 */
export default function SavedExpressionPracticeNotice({ practice }: { practice?: SavedExpressionPractice | null }) {
  const message = formatSavedExpressionPracticeNotice(practice);
  return message ? (
    <Text testID="saved-expression-practice-notice" accessibilityLiveRegion="polite" style={styles.notice}>
      {message}
    </Text>
  ) : null;
}

const styles = StyleSheet.create({
  notice: { ...type.bodySm, color: colors.added, fontFamily: fontFamilyFor("700"), textAlign: "center" }
});
