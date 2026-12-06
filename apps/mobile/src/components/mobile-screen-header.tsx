import { fontFamilyFor } from "@/theme/fonts";
import { colors, minTouch, space } from "@/theme/loop-card";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

type MobileScreenHeaderProps = {
  title: string;
  leftAccessory?: ReactNode;
  rightAccessory?: ReactNode;
};

// 화면 머리: 빨간 도장 점 + 제목, 오른쪽에 작은 알약(홈의 구역 머리와 같은 모양)
export default function MobileScreenHeader({
  title,
  leftAccessory,
  rightAccessory
}: MobileScreenHeaderProps) {
  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <View style={styles.leadingGroup}>
          {leftAccessory ? <View style={styles.leftAccessory}>{leftAccessory}</View> : null}
          <View style={styles.titleRow}>
            <View style={styles.stamp} />
            <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
              {title}
            </Text>
          </View>
        </View>
        {rightAccessory ? <View style={styles.accessory}>{rightAccessory}</View> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%"
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md,
    minHeight: minTouch
  },
  leadingGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    flex: 1,
    flexShrink: 1
  },
  leftAccessory: {
    flexShrink: 0
  },
  titleRow: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm
  },
  stamp: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.stamp,
    transform: [{ rotate: "-12deg" }]
  },
  title: {
    flexShrink: 1,
    fontSize: 24,
    lineHeight: 32,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  accessory: {
    flexShrink: 0
  }
});
