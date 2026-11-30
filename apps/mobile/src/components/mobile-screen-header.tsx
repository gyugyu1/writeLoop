import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

type MobileScreenHeaderProps = {
  title: string;
  leftAccessory?: ReactNode;
  rightAccessory?: ReactNode;
};

/**
 * 탭 화면(기록, 내정보 등)의 머리. 도장 카드 화면 위 알약 줄(TopPillBar)과 같은 모양으로,
 * 화면 이름을 크림 알약에 담는다. 큰 제목은 화면 안의 한 곳에만 두므로 머리 글자는 크게 키우지 않는다.
 */
export default function MobileScreenHeader({
  title,
  leftAccessory,
  rightAccessory
}: MobileScreenHeaderProps) {
  return (
    <View style={styles.container}>
      {leftAccessory ? <View style={styles.accessory}>{leftAccessory}</View> : null}
      <View style={styles.pill}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
      </View>
      {rightAccessory ? <View style={[styles.accessory, styles.trailing]}>{rightAccessory}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm + 2
  },
  accessory: {
    flexShrink: 0
  },
  trailing: {
    marginLeft: "auto"
  },
  pill: {
    minHeight: minTouch,
    paddingHorizontal: space.lg + 2,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    justifyContent: "center",
    flexShrink: 1
  },
  title: { ...type.title, fontSize: 18, lineHeight: 24, fontFamily: fontFamilyFor("800"), color: colors.ink }
});
