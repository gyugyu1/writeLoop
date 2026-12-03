import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useReduceMotion } from "@/components/loop-card/card-motion";
import type { NpcMissionSession } from "@/lib/types";
import { colors, radius, space, type } from "@/theme/loop-card";

export function NpcMissionRewardBadge({ session, historical = false }: { session: NpcMissionSession; historical?: boolean }) {
  const completed = historical ? "미션 완료" : "오늘 미션 완료";
  const label = session.rewardEarned
    ? `${completed} · +${session.rewardPoints}룹 적립됨`
    : session.status === "CLEARED" ? completed : historical ? "미완료" : "클리어 시 +20룹 (일 1회)";
  return <Text style={styles.badge}>{label}</Text>;
}

export function NpcMissionConversation({ session, pending = "" }: { session: NpcMissionSession; pending?: string }) {
  const reduceMotion = useReduceMotion(Boolean(pending));
  return (
    <View style={styles.conversation}>
      {session.turns.map((turn) => {
        const mine = turn.speaker === "USER";
        return (
          <View key={turn.turnNo} style={[styles.bubble, mine && styles.mine]}>
            <Text style={styles.label}>{mine ? "나" : session.npcName}</Text>
            <Text style={styles.english}>{turn.messageEn}</Text>
            {!mine && turn.translationKo?.trim() ? <Text style={styles.detail}>{turn.translationKo}</Text> : null}
            {mine && turn.tipKo?.trim() ? <Text style={styles.detail}>표현 팁 · {turn.tipKo}</Text> : null}
          </View>
        );
      })}
      {pending ? (
        <>
          <View style={[styles.bubble, styles.mine]}>
            <Text style={styles.label}>나</Text>
            <Text style={styles.english}>{pending}</Text>
          </View>
          <View accessible accessibilityLabel={`${session.npcName} 답장 기다리는 중`}
            accessibilityLiveRegion="polite" style={styles.bubble}>
            <Text style={styles.label}>{session.npcName}</Text>
            <View style={styles.waiting}>
              <Text style={styles.english}>…</Text>
              {reduceMotion === false ? <ActivityIndicator size="small" color={colors.inkSoft} /> : null}
            </View>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { ...type.label, color: colors.ink, alignSelf: "flex-start", backgroundColor: colors.sunken,
    borderRadius: space.sm, overflow: "hidden", paddingHorizontal: space.sm, paddingVertical: space.xs },
  conversation: { gap: space.sm },
  waiting: { flexDirection: "row", alignItems: "center", gap: space.sm },
  bubble: { alignSelf: "flex-start", maxWidth: "92%", borderRadius: radius.field, borderTopLeftRadius: space.xs,
    gap: space.xs, padding: space.md, backgroundColor: colors.paper },
  mine: { alignSelf: "flex-end", borderTopLeftRadius: radius.field, borderTopRightRadius: space.xs, backgroundColor: colors.sunken },
  label: { ...type.caption, color: colors.inkSoft },
  english: { ...type.body, color: colors.ink },
  detail: { ...type.label, color: colors.inkSoft }
});
