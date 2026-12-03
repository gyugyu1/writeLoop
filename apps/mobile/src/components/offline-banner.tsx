import { useRef, useState, useSyncExternalStore } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  checkNetworkConnection,
  getNetworkOfflineDetection,
  subscribeNetworkStatus
} from "@/lib/network-status";
import { colors, lineWidth, minTouch, space, type } from "@/theme/loop-card";

export default function OfflineBanner() {
  const insets = useSafeAreaInsets();
  const offlineDetection = useSyncExternalStore(
    subscribeNetworkStatus,
    getNetworkOfflineDetection,
    getNetworkOfflineDetection
  );
  const [dismissedDetection, setDismissedDetection] = useState<number | null>(null);
  const [checking, setChecking] = useState(false);
  const checkInFlight = useRef(false);

  async function handleCheck() {
    if (checkInFlight.current) {
      return;
    }

    checkInFlight.current = true;
    setChecking(true);
    try {
      await checkNetworkConnection();
    } finally {
      checkInFlight.current = false;
      setChecking(false);
    }
  }

  if (offlineDetection === null || offlineDetection === dismissedDetection) {
    return null;
  }

  return (
    <View testID="offline-banner" pointerEvents="box-none" style={[styles.overlay, { top: insets.top, left: insets.left, right: insets.right }]}>
      <View style={styles.banner}>
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          인터넷 연결이 끊어졌어요 · 작성 내용은 기기에 보관돼요
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: checking, disabled: checking }}
          disabled={checking}
          onPress={() => void handleCheck()}
          style={styles.action}
        >
          <Text style={styles.actionText}>{checking ? "확인 중…" : "다시 확인"}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setDismissedDetection(offlineDetection)} style={styles.action}>
          <Text style={styles.actionText}>닫기</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: "absolute" },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderBottomWidth: lineWidth,
    borderBottomColor: colors.line,
    backgroundColor: colors.panel
  },
  message: {
    flex: 1,
    ...type.caption,
    color: colors.inkSoft
  },
  action: {
    minWidth: minTouch,
    minHeight: minTouch,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.sm
  },
  actionText: {
    ...type.button,
    color: colors.ink
  }
});
