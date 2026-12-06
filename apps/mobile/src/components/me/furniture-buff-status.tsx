import { StyleSheet, Text, View } from "react-native";
import { summarizeFurnitureBuffs } from "@/lib/furniture-buffs";
import type { FurnitureBuff } from "@/lib/types/furniture-interactions";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, radius, space, type } from "@/theme/loop-card";

// 내정보 맨 위의 가볍고 작은 '가구 버프 적용 중' 안내. 판이 아니라 가라앉은 면 하나다(판 안에 판을 넣지 않는다).
// - 적용 중인 버프가 있으면 제목 한 줄과 버프마다 한 줄. 오늘 이미 쓴 버프는 작은 글로 곁들인다.
// - 적용 중인 것이 없으면 오늘 쓴 버프만 작게, 아무것도 없으면 짧은 안내 한 줄.
// - 상태를 모르면(불러오기 전·실패·비로그인) 아무것도 그리지 않는다.

export const FURNITURE_BUFF_ACTIVE_TITLE = "가구 버프 적용 중";
export const FURNITURE_BUFF_EMPTY_NOTICE = "적용 중인 가구 버프가 없어요 · 방 가구를 눌러 켜 보세요";

export default function FurnitureBuffStatus({ buffs }: { buffs: readonly FurnitureBuff[] | null }) {
  if (!buffs) return null;
  const { active, consumed } = summarizeFurnitureBuffs(buffs);
  const consumedText = consumed.length > 0 ? `오늘 사용한 버프 · ${consumed.join(", ")}` : null;

  if (active.length === 0) {
    return (
      <View style={styles.root} testID="me-furniture-buff-status">
        <Text style={styles.note}>{consumedText ?? FURNITURE_BUFF_EMPTY_NOTICE}</Text>
      </View>
    );
  }

  return (
    <View style={styles.root} testID="me-furniture-buff-status">
      <Text accessibilityRole="header" style={styles.title}>
        {FURNITURE_BUFF_ACTIVE_TITLE}
      </Text>
      {active.map((line) => (
        <Text key={line} style={styles.line}>
          {line}
        </Text>
      ))}
      {consumedText ? <Text style={styles.note}>{consumedText}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.sunken, borderRadius: radius.field, paddingVertical: space.md, paddingHorizontal: space.lg, gap: 2 },
  title: { ...type.label, fontFamily: fontFamilyFor("700"), color: colors.ink },
  line: { ...type.label, color: colors.ink },
  note: { ...type.caption, color: colors.inkSoft }
});
