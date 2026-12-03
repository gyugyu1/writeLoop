import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import type { NpcExpressionSaveState } from "@/components/home/use-npc-saved-expressions";
import { useReduceMotion } from "@/components/loop-card/card-motion";
import type { NpcMissionSession } from "@/lib/types";
import { colors, minTouch, radius, space, type } from "@/theme/loop-card";

export function NpcMissionRewardBadge({ session, historical = false }: { session: NpcMissionSession; historical?: boolean }) {
  const completed = historical ? "미션 완료" : "오늘 미션 완료";
  const bonus = session.practiceBonusPoints ?? 0;
  const total = session.rewardPoints + bonus;
  const label = session.rewardEarned
    ? `${completed} · +${total}룹 적립됨`
    : bonus > 0 ? `${session.status === "CLEARED" ? `${completed} · ` : ""}+${total}룹 적립됨`
    : session.status === "CLEARED" ? completed : historical ? "미완료" : "클리어 시 +20룹 (일 1회)";
  return <Text style={styles.badge}>{label}</Text>;
}

/** 이 세션에서 실전 활용한 타깃 표현의 정규화 키 모음. */
function practicedKeys(session: NpcMissionSession) {
  const keys = new Set<string>();
  for (const turn of session.turns) {
    if (turn.speaker === "USER" && turn.practicedExpression) keys.add(normalizeExpressionKey(turn.practicedExpression));
  }
  return keys;
}

/** 맞춤 미션 표시와 오늘의 타깃 표현. 이미 실전 활용한 표현은 체크 상태로 강조한다. 맞춤 미션이 아니면 그리지 않는다. */
export function NpcMissionTargets({ session, historical = false, onPick, disabled = false }: {
  session: NpcMissionSession;
  historical?: boolean;
  onPick?: (expression: string) => void;
  disabled?: boolean;
}) {
  const targets = session.targetExpressions ?? [];
  if (!session.personalized && targets.length === 0) return null;
  const done = practicedKeys(session);
  const succeeded = Boolean(session.practiceSucceeded);
  return (
    <View style={styles.targets}>
      {session.personalized ? <Text style={styles.personalized}>✨ 맞춤 미션 · 내 표현과 최근 글로 만든 대화예요</Text> : null}
      {targets.length > 0 ? (
        <>
          <Text accessibilityRole="header" style={styles.targetTitle}>{historical ? "타깃 표현" : "오늘의 타깃 표현"}</Text>
          <View style={styles.targetList}>
            {targets.map((target) => {
              const practiced = done.has(normalizeExpressionKey(target)) || (succeeded && targets.length === 1);
              const content = (
                <Text style={[styles.target, practiced && styles.targetDone]}>{practiced ? "✓ " : ""}{target}</Text>
              );
              return onPick && !historical ? (
                <Pressable key={target} accessibilityRole="button" disabled={disabled}
                  accessibilityLabel={practiced ? `${target}, 실전 활용 성공` : `타깃 표현 ${target}`}
                  accessibilityHint="누르면 답장 칸에 넣어요"
                  style={[styles.targetChip, practiced && styles.targetChipDone]} onPress={() => onPick(target)}>
                  {content}
                </Pressable>
              ) : (
                <View key={target} accessible accessibilityLabel={practiced ? `${target}, 실전 활용 성공` : target}
                  style={[styles.targetChip, practiced && styles.targetChipDone]}>
                  {content}
                </View>
              );
            })}
          </View>
          {!historical && !succeeded ? <Text style={styles.targetHint}>대화에서 자연스럽게 쓰면 +10룹 보너스!</Text> : null}
        </>
      ) : null}
      {succeeded ? <Text style={styles.practiceBadge}>실전 활용 성공</Text> : null}
    </View>
  );
}

export function NpcMissionConversation({ session, saves, pending = "" }: {
  session: NpcMissionSession;
  saves?: NpcExpressionSaveState;
  pending?: string;
}) {
  const reduceMotion = useReduceMotion(Boolean(pending));
  return (
    <View style={styles.conversation}>
      {session.turns.map((turn) => {
        const mine = turn.speaker === "USER";
        const suggestion = !mine ? turn.suggestedExpression : null;
        const key = suggestion ? normalizeExpressionKey(suggestion.expression) : "";
        const saved = saves?.savedKeys.has(key) ?? false;
        const saving = saves?.savingKeys.has(key) ?? false;
        const error = saves?.errors[key];
        return (
          <View key={turn.turnNo} style={[styles.bubble, mine && styles.mine]}>
            <Text style={styles.label}>{mine ? "나" : session.npcName}</Text>
            <Text style={styles.english}>{turn.messageEn}</Text>
            {!mine && turn.translationKo?.trim() ? <Text style={styles.detail}>{turn.translationKo}</Text> : null}
            {mine && turn.tipKo?.trim() ? <Text style={styles.detail}>표현 팁 · {turn.tipKo}</Text> : null}
            {mine && turn.practicedExpression ? (
              <Text accessibilityLabel={`실전 활용 성공, ${turn.practicedExpression}`} style={styles.practiceBadge}>
                실전 활용 성공 · {turn.practicedExpression}
              </Text>
            ) : null}
            {suggestion ? (
              <View style={styles.suggestion}>
                <Text style={styles.suggestionLabel}>추천 표현</Text>
                <Text style={styles.suggestionExpression}>{suggestion.expression}</Text>
                {suggestion.meaningKo ? <Text style={styles.detail}>{suggestion.meaningKo}</Text> : null}
                {suggestion.exampleEn ? <Text style={styles.example}>{suggestion.exampleEn}</Text> : null}
                {saves ? (
                  saved ? (
                    <Text accessibilityRole="text" style={styles.savedLabel}>✓ 저장됨</Text>
                  ) : (
                    <Pressable accessibilityRole="button" accessibilityLabel={`${suggestion.expression} 표현 저장`}
                      accessibilityState={{ disabled: saving, busy: saving }} disabled={saving}
                      style={[styles.saveButton, saving && styles.saveButtonBusy]} onPress={() => saves.onSave(suggestion)}>
                      <Text style={styles.saveButtonText}>{saving ? "저장 중…" : "표현 저장"}</Text>
                    </Pressable>
                  )
                ) : null}
                {error ? <Text accessibilityLiveRegion="polite" style={styles.saveError}>{error}</Text> : null}
              </View>
            ) : null}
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
  targets: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.md, gap: space.sm },
  personalized: { ...type.label, color: colors.inkSoft },
  targetTitle: { ...type.label, color: colors.ink },
  targetList: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  targetChip: { borderColor: colors.stampEmpty, borderWidth: 1, borderRadius: radius.chip, backgroundColor: colors.paper,
    minHeight: minTouch, justifyContent: "center", paddingHorizontal: space.md, maxWidth: "100%" },
  targetChipDone: { borderColor: colors.ink, backgroundColor: colors.panel },
  target: { ...type.body, color: colors.ink },
  targetDone: { ...type.title, color: colors.ink },
  targetHint: { ...type.caption, color: colors.inkSoft },
  practiceBadge: { ...type.label, color: colors.ink, alignSelf: "flex-start", backgroundColor: colors.panel,
    borderColor: colors.ink, borderWidth: 1, borderRadius: space.sm, overflow: "hidden",
    paddingHorizontal: space.sm, paddingVertical: space.xs },
  conversation: { gap: space.sm },
  waiting: { flexDirection: "row", alignItems: "center", gap: space.sm },
  bubble: { alignSelf: "flex-start", maxWidth: "92%", borderRadius: radius.field, borderTopLeftRadius: space.xs,
    gap: space.xs, padding: space.md, backgroundColor: colors.paper },
  mine: { alignSelf: "flex-end", borderTopLeftRadius: radius.field, borderTopRightRadius: space.xs, backgroundColor: colors.sunken },
  label: { ...type.caption, color: colors.inkSoft },
  english: { ...type.body, color: colors.ink },
  detail: { ...type.label, color: colors.inkSoft },
  suggestion: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.sm, gap: space.xs, marginTop: space.xs },
  suggestionLabel: { ...type.caption, color: colors.inkSoft },
  suggestionExpression: { ...type.title, color: colors.ink },
  example: { ...type.label, color: colors.ink },
  saveButton: { alignSelf: "flex-start", minHeight: minTouch, justifyContent: "center", borderColor: colors.ink,
    borderWidth: 1, borderRadius: radius.chip, paddingHorizontal: space.md },
  saveButtonBusy: { opacity: 0.5 },
  saveButtonText: { ...type.label, color: colors.ink },
  savedLabel: { ...type.label, color: colors.ink, alignSelf: "flex-start", minHeight: minTouch, textAlignVertical: "center" },
  saveError: { ...type.caption, color: colors.removed }
});
