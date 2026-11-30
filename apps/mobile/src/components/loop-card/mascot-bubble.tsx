import { Children, type ReactNode } from "react";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { colors, lineWidth, radius, space } from "@/theme/loop-card";

const LAROOP_FACE = require("@/assets/images/streak-mascot/streak-default.png");

type MascotBubbleProps = {
  children: ReactNode;
  testID?: string;
};

/**
 * 라룹이 말풍선. 얼굴을 말풍선 왼쪽 위 모서리에 반쯤 걸쳐 두고, 첫 줄(보통 제목)만 얼굴 옆에서 시작한다.
 * 그 아래 내용(설명, 문장 틀 등)은 말풍선 폭을 다 쓴다.
 * 제목이 children 안에 섞여 오므로 따로 받지 않고, 첫 번째 자식을 얼굴 자리만큼 비켜 놓는다.
 */
export default function MascotBubble({ children, testID }: MascotBubbleProps) {
  const [lead, ...rest] = Children.toArray(children);
  return (
    <View style={styles.root} testID={testID}>
      <View style={styles.bubble}>
        {lead !== undefined ? <View style={styles.lead}>{lead}</View> : null}
        {rest}
      </View>
      {/* 말풍선보다 뒤에 그려 테두리 위에 얼굴이 올라오게 한다 */}
      <View
        style={styles.face}
        pointerEvents="none"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Image source={LAROOP_FACE} style={styles.faceImage} contentFit="contain" />
      </View>
    </View>
  );
}

const FACE = 44;
/** 얼굴이 말풍선 바깥(왼쪽·위)으로 나가는 길이. 잘리지 않게 이만큼은 자리를 잡는다 */
const OVERHANG = 10;
const BUBBLE_PADDING_TOP = space.md + 2;
const BUBBLE_PADDING_X = space.lg;
/** 말풍선 안쪽으로 들어온 얼굴 부분(테두리 바깥선 기준) */
const FACE_INSIDE = FACE - OVERHANG;
/** 첫 줄을 얼굴 오른쪽 끝에서 이만큼 띄운다 */
const LEAD_GAP = space.sm;

const styles = StyleSheet.create({
  root: {
    paddingLeft: OVERHANG,
    paddingTop: OVERHANG
  },
  bubble: {
    backgroundColor: colors.paper,
    borderWidth: lineWidth,
    borderColor: colors.line,
    borderRadius: radius.field,
    paddingTop: BUBBLE_PADDING_TOP,
    paddingBottom: space.md + 2,
    paddingHorizontal: BUBBLE_PADDING_X,
    gap: space.sm
  },
  // 첫 줄은 얼굴 옆에서 시작한다. 첫 줄이 짧아도 다음 내용이 얼굴 아래로 내려가게 최소 높이를 둔다
  lead: {
    marginLeft: FACE_INSIDE + LEAD_GAP - lineWidth - BUBBLE_PADDING_X,
    minHeight: FACE_INSIDE - lineWidth - BUBBLE_PADDING_TOP + space.xs
  },
  face: {
    position: "absolute",
    left: 0,
    top: 0,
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
  faceImage: { width: FACE - 8, height: FACE - 8 }
});
