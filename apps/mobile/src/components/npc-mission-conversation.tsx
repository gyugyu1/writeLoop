import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import type { NpcExpressionSaveState } from "@/components/home/use-npc-saved-expressions";
import { useReduceMotion } from "@/components/loop-card/card-motion";
import { TranslationToggle } from "@/components/translation-toggle";
import { EPISODE_DAYS, npcSessionTotalPoints } from "@/lib/npc-friendship";
import type { NpcFriendship, NpcMissionSession } from "@/lib/types";
import { colors, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

export function NpcMissionRewardBadge({ session, historical = false }: { session: NpcMissionSession; historical?: boolean }) {
  const completed = historical ? "미션 완료" : "오늘 미션 완료";
  const total = npcSessionTotalPoints(session);
  const cleared = session.status === "CLEARED";
  // 클리어 전에 실전 활용 보너스만 먼저 받았으면, 아직 받을 수 있는 기본 클리어 보상 안내를 함께 둔다
  const remaining = !session.rewardEarned && !cleared && !historical ? " · 클리어 시 +20룹" : "";
  const label = session.rewardEarned
    ? `${completed} · +${total}룹 적립됨`
    : total > 0 ? `${cleared ? `${completed} · ` : ""}+${total}룹 적립됨${remaining}`
    : cleared ? completed : historical ? "미완료" : "클리어 시 +20룹 (일 1회)";
  return <Text style={styles.badge}>{label}</Text>;
}

/**
 * 우정 레벨·칭호와 다음 레벨까지의 게이지. compact면 게이지 없이 한 줄(기록 화면)로, inline이면 레벨·가는 게이지·점수를 한 줄(대화창 머리)로 보여 준다.
 * 우정 정보가 없으면(옛 응답) 그리지 않는다.
 */
export function NpcFriendshipGauge({ friendship, compact = false, inline = false }: { friendship?: NpcFriendship | null; compact?: boolean; inline?: boolean }) {
  if (!friendship) return null;
  const { level, titleKo, points, nextLevelPoints } = friendship;
  const max = nextLevelPoints === null;
  const progress = max ? "MAX" : `${points} / ${nextLevelPoints}`;
  const ratio = max || nextLevelPoints <= 0 ? 1 : Math.min(1, Math.max(0, points / nextLevelPoints));
  const label = `우정 Lv.${level} ${titleKo}, ${max ? "최고 레벨" : `다음 레벨까지 ${progress}`}`;
  if (compact) {
    return (
      <Text accessibilityLabel={`우정 Lv.${level} ${titleKo}`} style={styles.friendshipCompact}>우정 Lv.{level} {titleKo}</Text>
    );
  }
  const progressValue = max ? { min: 0, max: 1, now: 1 } : { min: 0, max: nextLevelPoints, now: points };
  if (inline) {
    return (
      <View accessible accessibilityLabel={label} testID="npc-friendship-gauge" style={styles.friendshipInline}>
        <Text numberOfLines={1} style={styles.friendshipLevelInline}>Lv.{level} {titleKo}</Text>
        <View accessibilityRole="progressbar" accessibilityValue={progressValue} style={styles.gaugeTrackInline}>
          <View testID="npc-friendship-gauge-fill" style={[styles.gaugeFill, { width: `${Math.round(ratio * 100)}%` }]} />
        </View>
        <Text style={styles.friendshipPointsInline}>{progress}</Text>
      </View>
    );
  }
  return (
    <View accessible accessibilityLabel={label} testID="npc-friendship-gauge" style={styles.friendship}>
      <View style={styles.friendshipRow}>
        <Text style={styles.friendshipLevel}>Lv.{level} {titleKo}</Text>
        <Text style={styles.friendshipPoints}>{progress}</Text>
      </View>
      <View accessibilityRole="progressbar" accessibilityValue={max ? { min: 0, max: 1, now: 1 } : { min: 0, max: nextLevelPoints, now: points }}
        style={styles.gaugeTrack}>
        <View testID="npc-friendship-gauge-fill" style={[styles.gaugeFill, { width: `${Math.round(ratio * 100)}%` }]} />
      </View>
    </View>
  );
}

/** 대화창 머리 한 줄에 두는 에피소드 표시: 📖 제목 · Day N/3. 에피소드가 아니면 그리지 않는다. */
export function NpcEpisodeChip({ session }: { session: NpcMissionSession }) {
  const episode = session.episode;
  if (!episode) return null;
  return (
    <View style={styles.episodeChip}>
      <Text numberOfLines={1} style={styles.episodeChipTitle}>📖 {episode.titleKo}</Text>
      <Text accessibilityLabel={`${EPISODE_DAYS}일 중 ${episode.day}일째`} style={styles.dayBadge}>Day {episode.day}/{EPISODE_DAYS}</Text>
    </View>
  );
}

/**
 * 3일 연작 에피소드의 제목, Day N/3 진행, 다음 이야기 예고, 완주 배지. 에피소드가 아니면 그리지 않는다.
 * details면 제목·Day 줄은 빼고(대화창 머리의 NpcEpisodeChip이 보인다) 완주 배지·예고만 보인다.
 */
export function NpcEpisodeInfo({ session, historical = false, details = false }: { session: NpcMissionSession; historical?: boolean; details?: boolean }) {
  const episode = session.episode;
  if (!episode) return null;
  const preview = episode.previewKo?.trim();
  const cleared = session.status === "CLEARED";
  if (details && !episode.completed && !preview) return null;
  return (
    <View style={styles.episode}>
      {details ? null : (
        <View style={styles.episodeRow}>
          <Text accessibilityRole="header" style={styles.episodeTitle}>📖 {episode.titleKo}</Text>
          <Text accessibilityLabel={`${EPISODE_DAYS}일 중 ${episode.day}일째`} style={styles.dayBadge}>Day {episode.day}/{EPISODE_DAYS}</Text>
        </View>
      )}
      {episode.completed ? <Text style={styles.completeBadge}>에피소드 완주!</Text> : null}
      {preview && cleared ? (
        <View accessible style={styles.preview}>
          <Text style={styles.previewLabel}>{historical ? "다음 이야기 예고" : "다음 이야기 예고 · 내일 이어져요"}</Text>
          <Text style={styles.previewText}>{preview}</Text>
        </View>
      ) : null}
      {preview && !cleared && !historical ? (
        <Text style={styles.targetHint}>오늘 미션을 마치면 다음 이야기가 이어져요.</Text>
      ) : null}
    </View>
  );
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

type NpcTurn = NpcMissionSession["turns"][number];

/** 내 답장 아래 피드백: 표현 팁과 실전 활용 성공 배지. */
export function NpcTurnFeedback({ turn }: { turn: NpcTurn }) {
  return (
    <>
      {turn.tipKo?.trim() ? <Text style={styles.detail}>표현 팁 · {turn.tipKo}</Text> : null}
      {turn.practicedExpression ? (
        <Text accessibilityLabel={`실전 활용 성공, ${turn.practicedExpression}`} style={styles.practiceBadge}>
          실전 활용 성공 · {turn.practicedExpression}
        </Text>
      ) : null}
    </>
  );
}

/** NPC 답장 아래 추천 표현 카드: 뜻·예문과 원탭 표현 저장. */
export function NpcSuggestionCard({ suggestion, saves }: {
  suggestion: NonNullable<NpcTurn["suggestedExpression"]>;
  saves?: NpcExpressionSaveState;
}) {
  const key = normalizeExpressionKey(suggestion.expression);
  const saved = saves?.savedKeys.has(key) ?? false;
  const saving = saves?.savingKeys.has(key) ?? false;
  const error = saves?.errors[key];
  return (
    <View style={styles.suggestion}>
      <Text style={styles.suggestionLabel}>추천 표현</Text>
      <Text style={styles.suggestionExpression}>{suggestion.expression}</Text>
      {suggestion.meaningKo ? <Text style={styles.detail}>{suggestion.meaningKo}</Text> : null}
      {suggestion.exampleEn ? <Text style={styles.example}>{suggestion.exampleEn}</Text> : null}
      {saves ? (
        saved ? (
          <View style={styles.savedBox}>
            <Text accessibilityRole="text" style={styles.savedLabel}>✓ 저장됨</Text>
          </View>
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
        return (
          <View key={turn.turnNo} style={[styles.bubble, mine && styles.mine]}>
            <Text style={styles.label}>{mine ? "나" : session.npcName}</Text>
            <Text style={styles.english}>{turn.messageEn}</Text>
            {!mine ? <TranslationToggle translation={turn.translationKo} /> : null}
            {mine ? <NpcTurnFeedback turn={turn} /> : null}
            {suggestion ? <NpcSuggestionCard suggestion={suggestion} saves={saves} /> : null}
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
  friendship: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.md, gap: space.xs },
  friendshipRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.sm },
  friendshipLevel: { ...type.label, color: colors.ink, flexShrink: 1 },
  friendshipPoints: { ...type.label, color: colors.inkSoft },
  friendshipCompact: { ...type.label, color: colors.inkSoft },
  friendshipInline: { flexDirection: "row", alignItems: "center", gap: space.sm, flexShrink: 1 },
  friendshipLevelInline: { ...type.label, fontSize: 13, lineHeight: 18, fontFamily: fontFamilyFor("700"), color: colors.ink, flexShrink: 1 },
  gaugeTrackInline: { flex: 1, minWidth: 48, maxWidth: 120, height: 6, borderRadius: 3, backgroundColor: colors.paper, overflow: "hidden",
    borderWidth: 1, borderColor: colors.stampEmpty },
  friendshipPointsInline: { ...type.caption, fontSize: 12, lineHeight: 16, color: colors.inkSoft },
  episodeChip: { flexDirection: "row", alignItems: "center", gap: space.xs, flexShrink: 1 },
  episodeChipTitle: { ...type.label, fontSize: 13, lineHeight: 18, fontFamily: fontFamilyFor("700"), color: colors.ink, flexShrink: 1 },
  gaugeTrack: { height: space.sm, borderRadius: space.xs, backgroundColor: colors.paper, overflow: "hidden" },
  gaugeFill: { height: "100%", borderRadius: space.xs, backgroundColor: colors.accent },
  episode: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.md, gap: space.sm },
  episodeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  episodeTitle: { ...type.title, color: colors.ink, flexShrink: 1 },
  dayBadge: { ...type.label, color: colors.ink, backgroundColor: colors.panel, borderColor: colors.ink, borderWidth: 1,
    borderRadius: space.sm, overflow: "hidden", paddingHorizontal: space.sm, paddingVertical: space.xs },
  completeBadge: { ...type.label, color: colors.onAccent, alignSelf: "flex-start", backgroundColor: colors.accentInk,
    borderRadius: space.sm, overflow: "hidden", paddingHorizontal: space.sm, paddingVertical: space.xs },
  preview: { backgroundColor: colors.paper, borderRadius: radius.field, padding: space.sm, gap: space.xs },
  previewLabel: { ...type.caption, color: colors.inkSoft },
  previewText: { ...type.body, color: colors.ink },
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
  savedBox: { alignSelf: "flex-start", minHeight: minTouch, justifyContent: "center", alignItems: "center" },
  savedLabel: { ...type.label, color: colors.ink },
  saveError: { ...type.caption, color: colors.removed }
});
