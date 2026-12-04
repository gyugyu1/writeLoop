import { router } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import SheetModal from "@/components/sheet-modal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppTextInput from "@/components/app-text-input";
import { KeyboardFrame } from "@/components/keyboard-frame";
import { useKeyboardOpen } from "@/components/loop-card/card-motion";
import { LoopCoinFlight, useLoopRewardMotion } from "@/components/loop-card/loop-coin-flight";
import { BalancePill } from "@/components/loop-card/top-pill-bar";
import PillButton from "@/components/loop-card/pill-button";
import { NpcDialogueBox } from "@/components/npc-dialogue-box";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import {
  NpcEpisodeChip, NpcEpisodeInfo, NpcFriendshipGauge, NpcMissionConversation, NpcMissionRewardBadge, NpcMissionTargets
} from "@/components/npc-mission-conversation";
import { useNpcSavedExpressions } from "./use-npc-saved-expressions";
import { ApiError, getTodayNpcMission, replyNpcMission } from "@/lib/api";
import type { NeighborId, NeighborReaction } from "@/lib/lobby3d/neighbor-house";
import { buildLoginHref } from "@/lib/login-redirect";
import { playFriendshipFanfareSfx } from "@/lib/audio/sfx";
import { buildNpcCelebration, isNpcCelebrationReaction, isNpcFanfareMoment, npcReplyBalance, npcReplyEarned, type NpcCelebration } from "@/lib/npc-friendship";
import type { NpcMissionReplyResponse, NpcMissionSession } from "@/lib/types";
import { colors, inputFrame, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

type Props = {
  npcId: NeighborId | null;
  userId: number | null;
  onClose: () => void;
  onBalance: (balance: number) => void;
  onReaction: (clip: NeighborReaction["clip"]) => void;
  /** 오늘의 이웃 미션이 클리어 상태로 확인됐다(불러오기·답장 응답). 가게 이웃의 응원 말에 쓴다 */
  onCleared?: () => void;
};

const MAX_LENGTH = 400;
/** 키보드가 떠 있을 땐 글자 수 줄을 아끼고, 한도에 가까워졌을 때만 보인다 */
const COUNT_SHOWN_FROM = 300;
const EXPRESSION_STRIP_LABEL = "써 볼 표현";
const neighborTitles = { oliver: "올리버 · 구름 우체부", hazel: "헤이즐 · 버섯 온실 원예가" };

function appendPhrase(draft: string, phrase: string) {
  const text = draft.trimEnd();
  const words = text.toLowerCase().replace(/\s+/g, " ");
  if (` ${words} `.includes(` ${phrase.toLowerCase().replace(/\s+/g, " ")} `)) return draft;
  const merged = text ? `${text} ${phrase}` : phrase;
  return merged.length <= MAX_LENGTH ? merged : draft;
}

export default function NpcMissionSheet({ npcId, userId, onClose, onBalance, onReaction, onCleared }: Props) {
  // 시트를 닫아도 이미 보낸 답장은 적립될 수 있다. 같은 계정의 홈에만 그 잔액을 전달한다.
  const account = useRef(0);
  useLayoutEffect(() => () => { account.current += 1; }, [userId]);
  if (!npcId) return null;

  async function reply(id: NeighborId, message: string) {
    const generation = account.current;
    const response = await replyNpcMission(id, message);
    // 한 답장의 모든 보상에는 적립을 마친 같은 최종 잔액이 들어 있다. 한 번만 갱신하고 보상액을 다시 더하지 않는다.
    const balance = npcReplyBalance(response);
    if (generation === account.current && balance !== null) onBalance(balance);
    return response;
  }

  return (
    <SheetModal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <MissionSheetContent key={`${userId}:${npcId}`} npcId={npcId} userId={userId}
        onClose={onClose} reply={reply} onReaction={onReaction} onCleared={onCleared} />
    </SheetModal>
  );
}

type ContentProps = Pick<Props, "userId" | "onClose" | "onReaction" | "onCleared"> & {
  npcId: NeighborId;
  reply: (id: NeighborId, message: string) => Promise<NpcMissionReplyResponse>;
};

function MissionSheetContent({ npcId, userId, onClose, reply, onReaction, onCleared }: ContentProps) {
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
  // 이번 답장에서 새로 적립한 룹. 기본·실전·완주·우정 마일스톤을 모두 합치고 잔액은 최종 값이다.
  const [reward, setReward] = useState<{ earned: number; balance: number } | null>(null);
  const [celebration, setCelebration] = useState<NpcCelebration | null>(null);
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

  const showPhrases = !pending && !atLimit && phrases.length > 0;
  const renderPhraseChip = (phrase: string) => {
    const disabled = loading || appendPhrase(draft, phrase) === draft;
    return (
      <Pressable key={phrase} accessibilityRole="button" disabled={disabled}
        accessibilityState={{ disabled }} style={[styles.chip, disabled && styles.chipDisabled]}
        onPress={() => setDraft((current) => appendPhrase(current, phrase))}>
        <Text style={styles.detail}>{phrase}</Text>
      </Pressable>
    );
  };

  const load = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    setError("");
    try {
      const latest = await getTodayNpcMission(npcId);
      if (id === request.current) {
        setSession(latest);
        if (latest.status === "CLEARED") onCleared?.();
      }
    } catch {
      if (id !== request.current) return;
      setSession(null);
      setError("대화를 불러오지 못했어요.");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [npcId]);

  // 키보드가 올라오면 위 미션·진척 묶음이 접히고 시트가 늘어난다. 그 뒤 가장 최근 대사(NPC의 마지막 말)가 보이게 끝까지 내린다.
  // 시트가 늘어나는 레이아웃 변경은 이 효과보다 늦게 끝나므로 대화 칸의 크기·내용이 바뀔 때도 다시 내린다(아래 onLayout·onContentSizeChange)
  useEffect(() => {
    if (!keyboardOpen) return;
    const timer = setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 0);
    return () => clearTimeout(timer);
  }, [keyboardOpen]);
  const keepLatestInView = () => {
    if (keyboardOpen) scroll.current?.scrollToEnd({ animated: false });
  };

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
      const response = await reply(npcId, message);
      if (id !== request.current) return;
      scrollAfterTurn.current = true;
      setPending("");
      setSession(response.session);
      if (response.session.status === "CLEARED") onCleared?.();
      setDraft("");
      const total = npcReplyEarned(response);
      const balance = npcReplyBalance(response);
      if (balance !== null && total > 0) setReward({ earned: total, balance });
      // 축하 배너는 이번 답장에서 새로 적립한 때만 한 번 보인다. 다음 전송 때 비운다.
      setCelebration(buildNpcCelebration(response));
      if (isNpcFanfareMoment(response)) playFriendshipFanfareSfx();
      onReaction(isNpcCelebrationReaction(response) ? "Surprised" : "Talk");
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

  // 대화창 머리 1~2줄: 우정(레벨·가는 게이지)·이번 답장 룹 / 에피소드 Day·오늘 보상. 키보드가 떠 있으면 대화가 보일 자리를 위해 룹 알약만 남긴다
  const rewardPill = reward && shownBalance !== null ? (
    <Animated.View style={chipStyle}>
      <BalancePill balance={shownBalance} title={title} pillRef={balanceRef} />
    </Animated.View>
  ) : null;
  const friendship = userId !== null && session?.friendship && !keyboardOpen ? <NpcFriendshipGauge friendship={session.friendship} inline /> : null;
  const meta = friendship || rewardPill || (session && !keyboardOpen) ? (
    <>
      {friendship || rewardPill ? (
        <View style={styles.metaRow}>
          <View style={styles.metaGrow}>{friendship}</View>
          {rewardPill}
        </View>
      ) : null}
      {session && !keyboardOpen ? (
        <View style={styles.metaRow}>
          <NpcEpisodeChip session={session} />
          <NpcMissionRewardBadge session={session} />
        </View>
      ) : null}
    </>
  ) : null;

  return (
    <KeyboardFrame style={[styles.root, { paddingTop: insets.top }]}>
      {/* 위쪽은 어둡게 덮지 않는다: 대화 카메라가 비추는 두 사람이 밝게 보인다. 빈 곳을 누르면 닫힌다 */}
      <Pressable accessibilityRole="button" accessibilityLabel="대화 닫기" onPress={onClose} style={styles.backdrop} />
      <NpcDialogueBox ref={sheetRef} testID="npc-mission-dialog" npc={npcId} title={title} onClose={onClose} meta={meta}
        dockStyle={keyboardOpen ? styles.dockExpanded : styles.dock}
        style={[styles.sheet, keyboardOpen && styles.expanded, { paddingBottom: keyboardOpen ? space.md : insets.bottom + space.md }]}>
        <ScrollView ref={scroll} testID="npc-mission-history" keyboardShouldPersistTaps="handled" style={styles.history}
          contentContainerStyle={styles.content}
          onLayout={keepLatestInView}
          onContentSizeChange={() => {
            if (scrollAfterTurn.current) {
              scrollAfterTurn.current = false;
              scroll.current?.scrollToEnd({ animated: false });
            } else keepLatestInView();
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
                  {keyboardOpen ? (
                    // 키보드가 떠 있으면 대화가 보일 자리를 위해 미션 제목·설명을 한 줄로 접는다
                    <Text numberOfLines={1} accessibilityLabel={`오늘의 미션 ${session.missionTitleKo}`} style={styles.compactMission}>
                      {session.missionTitleKo}
                    </Text>
                  ) : (
                    <View style={styles.missionCard}>
                      <Text accessibilityRole="header" style={styles.mission}>{session.missionTitleKo}</Text>
                      <Text style={styles.guide}>{session.missionGuideKo}</Text>
                    </View>
                  )}
                  {keyboardOpen ? null : <NpcEpisodeInfo session={session} details />}
                  <NpcMissionTargets session={session} disabled={!!pending || loading || atLimit}
                    onPick={(target) => setDraft((current) => appendPhrase(current, target))} />
                  <NpcMissionConversation session={session} saves={saves} pending={pending} />
                  {celebration ? (
                    <View accessibilityLiveRegion="polite" style={styles.group}>
                      <Text style={styles.title}>{celebration.title}</Text>
                      {celebration.lines.map((line) => <Text key={line} style={styles.body}>{line}</Text>)}
                      {celebration.detail ? <Text style={styles.body}>{celebration.detail}</Text> : null}
                    </View>
                  ) : null}
                  {atLimit ? <Text style={styles.title}>오늘 대화를 마쳤어요. 내일 다시 만나요!</Text> : null}
                  {!keyboardOpen && showPhrases ? (
                    <>
                      <Text style={styles.detail}>써 볼 표현</Text>
                      <View style={styles.chips}>{phrases.map(renderPhraseChip)}</View>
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
            {keyboardOpen && showPhrases ? (
              // 키보드가 떠 있으면 표현 칩을 여러 줄로 늘어놓지 않고 입력 칸 위 가로 한 줄로 둔다(질문 작성 화면 표현 칩과 같은 방식)
              <ScrollView horizontal testID="npc-phrase-strip" accessibilityLabel={EXPRESSION_STRIP_LABEL} keyboardShouldPersistTaps="handled"
                showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipStrip} style={styles.chipStripScroll}>
                {phrases.map(renderPhraseChip)}
              </ScrollView>
            ) : null}
            {/* 입력 칸 옆에 보내기 버튼을 붙인 한 줄 전송 바. 같은 자리의 입력 칸이 다시 만들어지면 키보드가 닫히므로 키보드와 상관없이 배치는 같다 */}
            <View style={styles.reply}>
              <AppTextInput accessibilityLabel="영어 답장" placeholder="영어로 답장해 보세요" multiline
                editable={!atLimit && !pending && !loading} maxLength={MAX_LENGTH} value={pending ? "" : draft}
                onChangeText={(value) => setDraft(value.slice(0, MAX_LENGTH))} style={styles.input} />
              <PillButton label={keyboardOpen ? (error ? "다시 보내기" : "보내기") : (error ? "다시 보내기" : "답장 보내기")}
                accessibilityHint={keyboardOpen ? "영어 답장 보내기" : undefined}
                variant="primary" style={styles.send}
                disabled={!!pending || !draft.trim() || atLimit || loading} onPress={() => void send()} />
            </View>
            {/* 글자 수는 키보드가 닫혀 있으면 늘, 떠 있으면 한도에 가까워졌을 때만 보인다 */}
            {!keyboardOpen || (!pending && draft.length >= COUNT_SHOWN_FROM) ? (
              <Text style={styles.count}>{pending ? 0 : draft.length} / {MAX_LENGTH}자</Text>
            ) : null}
          </View>
        ) : null}
        {earned > 0 && flight ? <LoopCoinFlight {...flight} earned={earned} onDone={clearFlight} /> : null}
      </NpcDialogueBox>
    </KeyboardFrame>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  // 어둡게 덮지 않는 투명한 누름 판(대화 카메라가 비추는 위쪽 3D가 그대로 보인다)
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "transparent" },
  // 키보드가 닫혀 있으면 대화창(이름표 포함)은 화면 높이의 47%를 넘지 않는다(위쪽의 두 사람을 가리지 않게)
  dock: { maxHeight: "47%" },
  dockExpanded: { maxHeight: "100%" },
  sheet: { gap: space.sm },
  // 키보드가 떠 있으면 위 여백·간격을 줄여 대화 칸에 자리를 더 준다
  expanded: { gap: space.xs },
  metaRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm, flexWrap: "wrap" },
  metaGrow: { flexGrow: 1, flexShrink: 1 },
  history: { flexShrink: 1 },
  content: { gap: space.md, paddingBottom: space.xs },
  title: { ...type.guide, color: colors.ink, flexShrink: 1 },
  missionCard: { gap: space.xs },
  // 대화창 안의 미션 제목은 질문 크기로 줄인다(대화가 보일 자리를 남긴다)
  mission: { ...type.question, color: colors.ink },
  guide: { ...type.label, color: colors.inkSoft },
  compactMission: { ...type.title, color: colors.inkSoft },
  body: { ...type.body, color: colors.ink },
  detail: { ...type.label, color: colors.inkSoft },
  group: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.md, gap: space.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  chip: { borderColor: colors.stampEmpty, borderWidth: lineWidth, borderRadius: radius.chip, minHeight: minTouch, minWidth: minTouch,
    justifyContent: "center", paddingHorizontal: space.md, maxWidth: "100%" },
  chipStripScroll: { flexGrow: 0 },
  chipStrip: { gap: space.sm },
  chipDisabled: { backgroundColor: colors.sunken, borderColor: colors.disabled },
  composer: { gap: space.xs, paddingTop: space.sm, borderTopWidth: 1, borderColor: colors.sunken },
  reply: { flexDirection: "row", alignItems: "flex-end", gap: space.sm },
  send: { paddingHorizontal: space.lg },
  input: { ...inputFrame, ...type.body, color: colors.ink, flex: 1, paddingHorizontal: space.md, paddingVertical: space.sm,
    minHeight: minTouch, maxHeight: 96, textAlignVertical: "top" },
  count: { ...type.caption, color: colors.inkMute, textAlign: "right" },
  error: { ...type.label, color: colors.removed }
});
