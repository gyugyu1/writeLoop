import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, type } from "@/theme/loop-card";
import { fadeSlide, useOverlayTransition } from "../lobby-hud/use-overlay-transition";
import { shopHud } from "./shop-hud-style";

// 마을 시청 1단계 안내 카드. 시청 현관 앞 장소 말풍선의 '안내 보기'를 누르면 화면 아래에 뜬다(로비 화면이 연다).
// 시청은 아직 들어갈 수 없고, 앞으로 이웃들과 영어 글쓰기 기록을 나누고 이야기할 공간이 열릴 예정임을 알린다.
// 옷집 상품 칸과 같은 크림 판·진갈색 선·주황 알약 버튼이다(상시 화면 이름표나 3D 말풍선이 아니라 누른 뒤에만 뜨는 창).

export const TOWN_HALL_NOTICE = {
  eyebrow: "마을 시청 · 준비 중",
  title: "이웃들과 글을 나누는 공간을 짓고 있어요",
  body: "곧 이곳에서 이웃들과 영어로 쓴 기록을 나누고, 서로의 글에 따뜻한 한마디를 건넬 수 있어요. 문이 열리는 날까지 조금만 기다려 주세요!",
  button: "기다릴게요"
} as const;

interface TownHallNoticeCardProps {
  open: boolean;
  /** 칸 아래 여백(로비 아래 메뉴·탭바 위에 띄운다). */
  bottom?: number;
  reduceMotion: boolean;
  onClose: () => void;
}

export default function TownHallNoticeCard({ open, bottom, reduceMotion, onClose }: TownHallNoticeCardProps) {
  const insets = useSafeAreaInsets();
  const { shown, progress } = useOverlayTransition(open ? true : null, reduceMotion);
  if (!shown) return null;
  return (
    <Animated.View
      style={[styles.panel, { bottom: Math.max(insets.bottom + 12, bottom ?? 16) }, fadeSlide(progress, 12)]}
      pointerEvents={open ? "box-none" : "none"}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"}
      testID="town-hall-notice"
    >
      <View style={[shopHud.panel, styles.body]} accessibilityLiveRegion="polite">
        <Text style={styles.eyebrow}>{TOWN_HALL_NOTICE.eyebrow}</Text>
        <Text style={styles.title} accessibilityRole="header">{TOWN_HALL_NOTICE.title}</Text>
        <Text style={styles.text}>{TOWN_HALL_NOTICE.body}</Text>
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [shopHud.primary, styles.button, pressed && styles.pressed]}
          onPress={onClose}
        >
          <Text style={shopHud.primaryText}>{TOWN_HALL_NOTICE.button}</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: "absolute",
    left: 12,
    right: 12
  },
  body: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 6
  },
  eyebrow: {
    ...type.caption,
    color: colors.inkMute
  },
  title: {
    ...type.title,
    color: colors.ink
  },
  text: {
    ...type.body,
    color: colors.inkSoft
  },
  button: {
    marginTop: 6
  },
  pressed: {
    transform: [{ scale: 0.97 }]
  }
});
