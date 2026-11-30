import type { ReactNode } from "react";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { colors, lineWidth, radius, space } from "@/theme/loop-card";

const LAROOP_FACE = require("@/assets/images/streak-mascot/streak-default.png");

type MascotBubbleProps = {
  children: ReactNode;
  testID?: string;
};

/** 라룹이 얼굴과 왼쪽 꼬리가 달린 말풍선. 지금 할 미션이나 안내를 건넨다 */
export default function MascotBubble({ children, testID }: MascotBubbleProps) {
  return (
    <View style={styles.row} testID={testID}>
      <View style={styles.face} accessible={false} importantForAccessibility="no-hide-descendants">
        <Image source={LAROOP_FACE} style={styles.faceImage} contentFit="contain" />
      </View>
      <View style={styles.bubble}>
        <View style={styles.tail} />
        {children}
      </View>
    </View>
  );
}

const FACE = 52;

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.md
  },
  face: {
    width: FACE,
    height: FACE,
    borderRadius: FACE / 2,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden"
  },
  faceImage: { width: FACE - 8, height: FACE - 8 },
  bubble: {
    flex: 1,
    backgroundColor: colors.paper,
    borderWidth: lineWidth,
    borderColor: colors.line,
    borderRadius: radius.field,
    paddingVertical: space.md + 2,
    paddingHorizontal: space.lg,
    gap: space.sm
  },
  // 얼굴 쪽으로 향한 꼬리. 테두리 두 변만 그린 정사각형을 돌려 만든다
  tail: {
    position: "absolute",
    left: -8,
    top: 18,
    width: 14,
    height: 14,
    backgroundColor: colors.paper,
    borderLeftWidth: lineWidth,
    borderBottomWidth: lineWidth,
    borderColor: colors.line,
    transform: [{ rotate: "45deg" }]
  }
});
