import { useRef, useState, useSyncExternalStore } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  checkNetworkConnection,
  getNetworkOfflineDetection,
  subscribeNetworkStatus
} from "@/lib/network-status";
import { fontFamilyFor } from "@/theme/fonts";

export default function OfflineBanner() {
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
    <SafeAreaView edges={["top", "left", "right"]} style={styles.banner}>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#EAD8C4",
    backgroundColor: "#FFF4E3"
  },
  message: {
    flex: 1,
    fontFamily: fontFamilyFor("500"),
    fontSize: 13,
    lineHeight: 18,
    color: "#5A4633"
  },
  action: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6
  },
  actionText: {
    fontFamily: fontFamilyFor("700"),
    fontSize: 13,
    color: "#75421F"
  }
});
