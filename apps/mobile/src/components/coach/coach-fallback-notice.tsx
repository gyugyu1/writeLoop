import { StyleSheet, Text } from "react-native";
import type { CoachHelpResponse } from "@/lib/types";
import { colors, type } from "@/theme/loop-card";

/** AI 대신 기본 표현을 보여 줄 때만 결과 위에 한 줄로 알린다. 코치 창 세 곳이 함께 쓴다. */
export default function CoachFallbackNotice({ help }: { help: CoachHelpResponse | null }) {
  if (help?.responseSource !== "LOCAL_FALLBACK") {
    return null;
  }
  return <Text style={styles.notice}>지금은 AI 연결이 잠시 원활하지 않아 기본 표현을 보여 드려요.</Text>;
}

const styles = StyleSheet.create({
  notice: { ...type.caption, color: colors.inkMute }
});
