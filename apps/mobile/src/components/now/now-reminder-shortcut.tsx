import { router, type Href } from "expo-router";
import { Pressable, Text } from "react-native";
import { useNotificationSettings } from "@/lib/use-notification-settings";
import { styles } from "./now-styles";

// '지금 생각나는 대로' 알림의 상태 한 줄. 설정은 [알림 설정] 화면에서만 바꾼다.
export function NowReminderShortcut() {
  const { settings, isEnabled } = useNotificationSettings();
  const on = isEnabled && settings?.now.enabled === true;
  const summary = !settings ? "알림 설정" : on ? `${settings.now.intervalHours}시간마다 알림` : "알림 꺼짐 · 설정하기";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="알림 설정 열기"
      accessibilityValue={{ text: on ? `${summary}, 켜짐` : summary }}
      style={styles.reminderShortcut}
      onPress={() => router.push("/notification-settings" as Href)}
    >
      <Text style={[styles.reminderShortcutText, styles.reminderShortcutSummary]}>{summary}</Text>
      {on ? <Text style={styles.reminderShortcutText}>켜짐</Text> : null}
      <Text style={styles.reminderShortcutText}>{">"}</Text>
    </Pressable>
  );
}
