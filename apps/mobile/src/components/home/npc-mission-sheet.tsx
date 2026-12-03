import { router } from "expo-router";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppTextInput from "@/components/app-text-input";
import { KeyboardFrame } from "@/components/keyboard-frame";
import { useKeyboardOpen } from "@/components/loop-card/card-motion";
import { LoopCoinFlight, useLoopRewardMotion } from "@/components/loop-card/loop-coin-flight";
import { BalancePill } from "@/components/loop-card/top-pill-bar";
import PillButton from "@/components/loop-card/pill-button";
import { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import { NpcMissionConversation, NpcMissionRewardBadge, NpcMissionTargets } from "@/components/npc-mission-conversation";
import { useNpcSavedExpressions } from "./use-npc-saved-expressions";
import { ApiError, getTodayNpcMission, replyNpcMission } from "@/lib/api";
import type { NeighborId, NeighborReaction } from "@/lib/lobby3d/neighbor-house";
import { buildLoginHref } from "@/lib/login-redirect";
import type { NpcMissionReplyResponse, NpcMissionSession } from "@/lib/types";
import { colors, inputFrame, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

type Props = {
  npcId: NeighborId | null;
  userId: number | null;
  onClose: () => void;
  onBalance: (balance: number) => void;
  onReaction: (clip: NeighborReaction["clip"]) => void;
};

const MAX_LENGTH = 400;
const neighborTitles = { oliver: "올리버 · 구름 우체부", hazel: "헤이즐 · 버섯 온실 원예가" };

function appendPhrase(draft: string, phrase: string) {
  const text = draft.trimEnd();
  const words = text.toLowerCase().replace(/\s+/g, " ");
  if (` ${words} `.includes(` ${phrase.toLowerCase().replace(/\s+/g, " ")} `)) return draft;
  const merged = text ? `${text} ${phrase}` : phrase;
  return merged.length <= MAX_LENGTH ? merged : draft;
}

export default function NpcMissionSheet({ npcId, userId, onClose, onBalance, onReaction }: Props) {
  // 시트를 닫아도 이미 보낸 답장은 적립될 수 있다. 같은 계정의 홈에만 그 잔액을 전달한다.
  const account = useRef(0);
  useLayoutEffect(() => () => { account.current += 1; }, [userId]);
  if (!npcId) return null;

  async function reply(id: NeighborId, message: string) {
    const generation = account.current;
    const response = await replyNpcMission(id, message);
    // 동시 달성 시 두 보상 모두 최종 잔액이다. 실전 활용 보너스 잔액이 있으면 그것을 쓴다.
    const reward = [response.bonusReward, response.loopReward].find((item) => item && item.earned > 0);
    if (generation === account.current && reward) onBalance(reward.balance);
    return response;
  }

  return <MissionSheetContent key={`${userId}:${npcId}`} npcId={npcId} userId={userId}
    onClose={onClose} reply={reply} onReaction={onReaction} />;
}

type ContentProps = Pick<Props, "userId" | "onClose" | "onReaction"> & {
  npcId: NeighborId;
  reply: (id: NeighborId, message: string) => Promise<NpcMissionReplyResponse>;
};

function MissionSheetContent({ npcId, userId, onClose, reply, onReaction }: ContentProps) {
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
  const scroll = useRef<ScrollView>(null);
  const scrollAfterTurn = useRef(false);
  const sheetRef = useRef<View>(null);
  const balanceRef = useRef<View>(null);
  const request = useRef(0);
  const sending = useRef(false);
  const [session, setSession] = useState<NpcMissionSession | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [limited, setLimited] = useState(false);
  // 이번 답장에서 새로 적립한 룹. 기본(20)과 실전 활용 보너스(10)를 합치고 잔액은 최종 값이다.
  const [reward, setReward] = useState<{ earned: number; balance: number } | null>(null);
  const [celebration, setCelebration] = useState<{ title: string; detail: string | null } | null>(null);
  const saves = useNpcSavedExpressions(userId);
  const earned = reward?.earned ?? 0;
  const { shownBalance, flight, clearFlight, chipStyle } = useLoopRewardMotion({
    balance: reward?.balance ?? null, earned, toRef: balanceRef, rootRef: sheetRef
  });
  const atLimit = limited || (session?.turns.filter((turn) => turn.speaker === "USER").length ?? 0) >= 10;
  const title = session ? `${session.npcName} · ${session.npcRoleKo}` : neighborTitles[npcId];
  // 타깃 표현은 위쪽 카드에서 보여 주므로 "써 볼 표현" 칩에서는 겹치는 것을 뺀다.
  const targetKeys = new Set((session?.targetExpressions ?? []).map(normalizeExpressionKey));
  const phrases = [...new Set((session?.suggestedPhrases ?? []).map((phrase) => phrase.trim()).filter(Boolean))]
    .filter((phrase) => !targetKeys.has(normalizeExpressionKey(phrase)));

  const load = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    setError("");
    try {
      const latest = await getTodayNpcMission(npcId);
      if (id === request.current) setSession(latest);
    } catch {
      if (id !== request.current) return;
      setSession(null);
      setError("대화를 불러오지 못했어요.");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [npcId]);

  useLayoutEffect(() => {
    if (userId !== null) void load();
    return () => { request.current += 1; };
  }, [load, userId]);

  async function send() {
    const message = draft.trim();
    if (!session || !message || loading || atLimit || sending.current) return;
    const id = request.current;
    sending.current = true;
    Keyboard.dismiss();
    scrollAfterTurn.current = true;
    setPending(message);
    setError("");
    setNotice("");
    setCelebration(null);
    setReward(null);
    try {
      const { session: latest, loopReward, bonusReward } = await reply(npcId, message);
      if (id !== request.current) return;
      scrollAfterTurn.current = true;
      setPending("");
      setSession(latest);
      setDraft("");
      const baseEarned = loopReward?.earned ?? 0;
      const bonusEarned = bonusReward?.earned === 10;
      const total = baseEarned + (bonusReward && bonusReward.earned > 0 ? bonusReward.earned : 0);
      const finalReward = bonusReward && bonusReward.earned > 0 ? bonusReward : loopReward;
      if (finalReward && total > 0) setReward({ earned: total, balance: finalReward.balance });
      // 축하 배너는 이번 답장에서 새로 적립한 때만 한 번 보인다. 다음 전송 때 비운다.
      if (bonusEarned) {
        setCelebration({
          title: baseEarned > 0 ? `+${baseEarned}룹 + 실전 활용 보너스 +10룹!` : "실전 활용 성공! +10룹 보너스!",
          detail: latest.clearReasonKo && baseEarned > 0 ? latest.clearReasonKo : null
        });
      } else if (baseEarned > 0) {
        setCelebration({ title: `+${baseEarned}룹 적립!`, detail: latest.clearReasonKo });
      }
      onReaction(bonusEarned || (loopReward && latest.status === "CLEARED") ? "Surprised" : "Talk");
    } catch (cause) {
      if (id !== request.current) return;
      setPending("");
      if (cause instanceof ApiError && cause.status === 409 && cause.code !== "ACCOUNT_CHANGED") {
        setNotice("이미 처리 중인 답장이 있어요. 최신 대화를 확인해 주세요.");
        await load();
      } else if (cause instanceof ApiError && cause.status === 429) {
        setLimited(true);
      } else {
        setError("답장을 받지 못했어요. 다시 보내 주세요.");
      }
    } finally {
      sending.current = false;
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardFrame style={[styles.root, { paddingTop: insets.top }]} tuckBottomInset>
        <Pressable accessibilityRole="button" accessibilityLabel="대화 닫기" onPress={onClose} style={styles.backdrop} />
        <View ref={sheetRef} collapsable={false} accessibilityViewIsModal
          style={[styles.sheet, keyboardOpen && styles.expanded, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
          <View style={sheetHeaderRow}>
            <SheetCloseButton onPress={onClose} />
            <Text style={styles.title} accessibilityRole="header">{title}</Text>
            {reward && shownBalance !== null ? (
              <Animated.View style={chipStyle}>
                <BalancePill balance={shownBalance} title={title} pillRef={balanceRef} />
              </Animated.View>
            ) : null}
          </View>
          <ScrollView ref={scroll} testID="npc-mission-history" keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}
            onContentSizeChange={() => {
              if (scrollAfterTurn.current) {
                scrollAfterTurn.current = false;
                scroll.current?.scrollToEnd({ animated: false });
              }
            }}>
            {userId === null ? (
              <View style={styles.group}>
                <Text style={styles.title}>로그인하고 이웃과 대화해요</Text>
                <Text style={styles.body}>영어로 답장하고 오늘의 미션을 마치면 20룹을 받아요.</Text>
                <PillButton label="로그인하기" variant="primary" onPress={() => router.push(buildLoginHref("/"))} />
              </View>
            ) : (
              <>
                {notice ? <Text accessibilityLiveRegion="polite" style={styles.detail}>{notice}</Text> : null}
                {loading ? <ActivityIndicator accessibilityLabel="오늘의 미션 불러오는 중" color={colors.ink} /> : null}
                {session ? (
                  <>
                    <Text accessibilityRole="header" style={styles.mission}>{session.missionTitleKo}</Text>
                    <Text style={styles.body}>{session.missionGuideKo}</Text>
                    <NpcMissionRewardBadge session={session} />
                    <NpcMissionTargets session={session} disabled={!!pending || loading || atLimit}
                      onPick={(target) => setDraft((current) => appendPhrase(current, target))} />
                    <NpcMissionConversation session={session} saves={saves} pending={pending} />
                    {celebration ? (
                      <View accessibilityLiveRegion="polite" style={styles.group}>
                        <Text style={styles.title}>{celebration.title}</Text>
                        {celebration.detail ? <Text style={styles.body}>{celebration.detail}</Text> : null}
                      </View>
                    ) : null}
                    {atLimit ? <Text style={styles.title}>오늘 대화를 마쳤어요. 내일 다시 만나요!</Text> : null}
                    {!pending && !atLimit && phrases.length > 0 ? (
                      <>
                        <Text style={styles.detail}>써 볼 표현</Text>
                        <View style={styles.chips}>
                          {phrases.map((phrase) => {
                            const disabled = loading || appendPhrase(draft, phrase) === draft;
                            return (
                              <Pressable key={phrase} accessibilityRole="button" disabled={disabled}
                                accessibilityState={{ disabled }} style={[styles.chip, disabled && styles.chipDisabled]}
                                onPress={() => setDraft((current) => appendPhrase(current, phrase))}>
                                <Text style={styles.detail}>{phrase}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </>
                    ) : null}
                  </>
                ) : null}
                {!session && error ? (
                  <>
                    <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
                    <PillButton label="다시 불러오기" onPress={load} />
                  </>
                ) : null}
              </>
            )}
          </ScrollView>
          {session ? (
            <View style={styles.composer}>
              {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
              <AppTextInput accessibilityLabel="영어 답장" placeholder="영어로 답장해 보세요" multiline
                editable={!atLimit && !pending && !loading} maxLength={MAX_LENGTH} value={pending ? "" : draft}
                onChangeText={(value) => setDraft(value.slice(0, MAX_LENGTH))} style={styles.input} />
              <Text style={styles.count}>{pending ? 0 : draft.length} / {MAX_LENGTH}자</Text>
              <PillButton label={error ? "다시 보내기" : "답장 보내기"} variant="primary" size="large"
                disabled={!!pending || !draft.trim() || atLimit || loading} onPress={() => void send()} />
            </View>
          ) : null}
          {earned > 0 && flight ? <LoopCoinFlight {...flight} earned={earned} onDone={clearFlight} /> : null}
        </View>
      </KeyboardFrame>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.scrim },
  sheet: { maxHeight: "80%", backgroundColor: colors.panel, borderColor: colors.line, borderWidth: lineWidth,
    borderTopLeftRadius: radius.panel, borderTopRightRadius: radius.panel, padding: space.lg, gap: space.md },
  content: { gap: space.md, paddingBottom: space.sm },
  expanded: { maxHeight: "100%" },
  title: { ...type.guide, color: colors.ink, flexShrink: 1 },
  mission: { ...type.mission, color: colors.ink },
  body: { ...type.body, color: colors.ink },
  detail: { ...type.label, color: colors.inkSoft },
  group: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.md, gap: space.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  chip: { borderColor: colors.stampEmpty, borderWidth: lineWidth, borderRadius: radius.chip, minHeight: minTouch, minWidth: minTouch,
    justifyContent: "center", paddingHorizontal: space.md, maxWidth: "100%" },
  chipDisabled: { backgroundColor: colors.sunken, borderColor: colors.disabled },
  composer: { gap: space.xs, paddingTop: space.sm, borderTopWidth: 1, borderColor: colors.sunken },
  input: { ...inputFrame, ...type.body, color: colors.ink, padding: space.sm, minHeight: minTouch, maxHeight: 80, textAlignVertical: "top" },
  count: { ...type.caption, color: colors.inkMute, textAlign: "right" },
  error: { ...type.label, color: colors.removed }
});
