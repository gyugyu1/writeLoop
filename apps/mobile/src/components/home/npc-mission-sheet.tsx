import { router } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import SheetModal from "@/components/sheet-modal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppTextInput from "@/components/app-text-input";
import { KeyboardFrame } from "@/components/keyboard-frame";
import { useKeyboardOpen, useReduceMotion } from "@/components/loop-card/card-motion";
import { LoopCoinFlight, useLoopRewardMotion } from "@/components/loop-card/loop-coin-flight";
import { BalancePill } from "@/components/loop-card/top-pill-bar";
import PillButton from "@/components/loop-card/pill-button";
import { DialogueChoiceBubble, type DialogueChoice } from "@/components/dialogue/dialogue-choice-bubble";
import { TypewriterText } from "@/components/dialogue/typewriter";
import { useDialoguePages } from "@/components/dialogue/use-dialogue-pages";
import { NpcDialogueBox } from "@/components/npc-dialogue-box";
import { TranslationToggle } from "@/components/translation-toggle";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import {
  NpcEpisodeChip, NpcEpisodeInfo, NpcFriendshipGauge, NpcMissionConversation, NpcMissionRewardBadge, NpcMissionTargets,
  NpcSuggestionCard, NpcTurnFeedback
} from "@/components/npc-mission-conversation";
import { useNpcSavedExpressions } from "./use-npc-saved-expressions";
import { ApiError, getTodayNpcMission, replyNpcMission } from "@/lib/api";
import type { NeighborId, NeighborReaction } from "@/lib/lobby3d/neighbor-house";
import { buildLoginHref } from "@/lib/login-redirect";
import { playFriendshipFanfareSfx } from "@/lib/audio/sfx";
import { cancelNpcVoice, playNpcDialogueVoice } from "@/lib/audio/npc-voice";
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
  onSession?: (session: NpcMissionSession) => void;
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

export default function NpcMissionSheet({ npcId, userId, onClose, onBalance, onReaction, onCleared, onSession }: Props) {
  // 시트를 닫아도 이미 보낸 답장은 적립될 수 있다. 같은 계정의 홈에만 그 잔액을 전달한다.
  const account = useRef(0);
  useLayoutEffect(() => () => { account.current += 1; }, [userId]);
  if (!npcId) return null;

  async function reply(id: NeighborId, message: string) {
    const generation = account.current;
    const response = await replyNpcMission(id, message);
    // 한 답장의 모든 보상에는 적립을 마친 같은 최종 잔액이 들어 있다. 한 번만 갱신하고 보상액을 다시 더하지 않는다.
    const balance = npcReplyBalance(response);
    if (generation === account.current) {
      onSession?.(response.session);
      if (balance !== null) onBalance(balance);
    }
    return response;
  }

  return (
    <SheetModal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <MissionSheetContent key={`${userId}:${npcId}`} npcId={npcId} userId={userId}
        onClose={onClose} reply={reply} onReaction={onReaction} onCleared={onCleared} onSession={onSession} />
    </SheetModal>
  );
}

type ContentProps = Pick<Props, "userId" | "onClose" | "onReaction" | "onCleared" | "onSession"> & {
  npcId: NeighborId;
  reply: (id: NeighborId, message: string) => Promise<NpcMissionReplyResponse>;
};

type Mode = "talk" | "compose" | "history";

function MissionSheetContent({ npcId, userId, onClose, reply, onReaction, onCleared, onSession }: ContentProps) {
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
  const reduceMotion = useReduceMotion();
  const historyScroll = useRef<ScrollView>(null);
  // 대화 내역을 열 때 한 번만 최신 말(끝)로 내린다. 그 뒤 번역 펼치기로 크기가 바뀌어도 읽던 자리를 지킨다
  const historyAtEnd = useRef(false);
  const sheetRef = useRef<View>(null);
  const balanceRef = useRef<View>(null);
  const request = useRef(0);
  const sending = useRef(false);
  // 대화(최신 대사와 선택지) · 답장 쓰기 · 대화 내역
  const [mode, setMode] = useState<Mode>("talk");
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
  const turns = session?.turns ?? [];
  const latestIndex = turns.map((turn) => turn.speaker).lastIndexOf("NPC");
  const latestNpc = latestIndex >= 0 ? turns[latestIndex] : null;
  const lastMine = latestIndex > 0 && turns[latestIndex - 1].speaker === "USER" ? turns[latestIndex - 1] : null;
  // 한 글자씩 치는 대사는 NPC의 최신 대사뿐이다. 다른 때(손님·불러오기·오류·답장 기다림)는 바로 선택지를 보인다
  const typing = userId !== null && mode === "talk" && !pending && latestNpc !== null;
  // 긴 대사는 한 화면에 잘리지 않는 페이지로 나눠 한 페이지씩 친다(다 나오면 누를 때마다 다음 페이지). 선택지는 마지막 페이지가 다 나온 뒤 뜬다
  const pager = useDialoguePages(typing ? `npc:${latestNpc.turnNo}` : "static", latestNpc?.messageEn ?? "", latestNpc?.translationKo);
  const revealed = !typing || pager.allDone;
  // NPC의 새 대사가 보일 때(오프닝·답장) 그 NPC의 말소리를 낸다. 같은 대사는 한 번만(대화·답장 쓰기를 오가도 다시 내지 않는다).
  // 대사가 길면 두 구절을 잇고, 답장 쓰기로 넘어가거나 시트를 닫으면 남은 구절을 거둔다. 우정 팡파르가 울리는 턴은 말소리를 건너뛴다.
  const voicedTurn = useRef<number | null>(null);
  const skipVoice = useRef(false);
  const voiceTurn = typing && latestNpc ? latestNpc.turnNo : null;
  const voiceText = latestNpc?.messageEn ?? "";
  useEffect(() => {
    if (voiceTurn === null || voicedTurn.current === voiceTurn) return;
    voicedTurn.current = voiceTurn;
    if (skipVoice.current) {
      skipVoice.current = false;
      return;
    }
    return playNpcDialogueVoice(npcId, voiceText);
  }, [voiceTurn, voiceText, npcId]);
  useEffect(() => () => cancelNpcVoice(), []);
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
        onSession?.(latest);
        if (latest.status === "CLEARED") onCleared?.();
      }
    } catch {
      if (id !== request.current) return;
      setSession(null);
      setMode("talk");
      setError("대화를 불러오지 못했어요.");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [npcId]);

  useLayoutEffect(() => {
    if (userId !== null) void load();
    return () => { request.current += 1; };
  }, [load, userId]);

  function changeMode(next: Mode) {
    if (next !== "compose") Keyboard.dismiss();
    if (next === "history") historyAtEnd.current = false;
    setMode(next);
  }

  async function send() {
    const message = draft.trim();
    if (!session || !message || loading || atLimit || sending.current) return;
    const id = request.current;
    sending.current = true;
    Keyboard.dismiss();
    // 보내면 대화로 돌아가 내 답장과 NPC가 답을 고르는 모습을 보인다
    setMode("talk");
    setPending(message);
    setError("");
    setNotice("");
    setCelebration(null);
    setReward(null);
    skipVoice.current = false;
    try {
      const response = await reply(npcId, message);
      if (id !== request.current) return;
      setPending("");
      // 팡파르가 울릴 턴은 이어서 나올 NPC 말소리를 건너뛴다(팡파르를 방해하지 않게)
      if (isNpcFanfareMoment(response)) skipVoice.current = true;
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
        // 같은 초안으로 다시 보낼 수 있게 답장 쓰기로 돌아간다
        setMode("compose");
        setError("답장을 받지 못했어요. 다시 보내 주세요.");
      }
    } finally {
      sending.current = false;
    }
  }

  // 이름표 아래 머리 줄: 우정(레벨·가는 게이지)·에피소드 Day·오늘 보상·이번 답장 룹. 키보드가 떠 있으면 대화가 보일 자리를 위해 룹 알약만 남긴다
  const rewardPill = reward && shownBalance !== null ? (
    <Animated.View style={chipStyle}>
      <BalancePill balance={shownBalance} title={title} pillRef={balanceRef} />
    </Animated.View>
  ) : null;
  const compactMeta = !keyboardOpen;
  const meta = (userId !== null && session && compactMeta) || rewardPill ? (
    <>
      {userId !== null && session?.friendship && compactMeta ? (
        <View style={styles.metaGrow}><NpcFriendshipGauge friendship={session.friendship} inline /></View>
      ) : null}
      {session && compactMeta ? <NpcEpisodeChip session={session} /> : null}
      {session && compactMeta ? <NpcMissionRewardBadge session={session} /> : null}
      {rewardPill}
    </>
  ) : null;

  const login = () => router.push(buildLoginHref("/"));
  const stop: DialogueChoice = { label: "그만 말하기", onPress: onClose, accessibilityLabel: "그만 말하기" };
  const write: DialogueChoice = { label: "답장 쓰기", onPress: () => changeMode("compose"), primary: true };
  let choices: DialogueChoice[] = [];
  if (userId === null) {
    choices = [{ label: "로그인하기", onPress: login, primary: true }, { label: "닫기", onPress: onClose }];
  } else if (mode === "history") {
    choices = atLimit || !session ? [{ label: "돌아가기", onPress: () => changeMode("talk"), primary: true }]
      : [write, { label: "돌아가기", onPress: () => changeMode("talk") }];
  } else if (mode === "talk" && !pending) {
    if (session) {
      choices = atLimit
        ? [{ label: "대화 내역", onPress: () => changeMode("history"), primary: true }, stop]
        : [write, { label: "대화 내역", onPress: () => changeMode("history") }, stop];
    } else if (error) {
      choices = [{ label: "다시 불러오기", onPress: () => void load(), primary: true }, { label: "닫기", onPress: onClose }];
    }
  }
  const showChoices = choices.length > 0 && revealed && !(mode === "compose");

  const dockStyle = mode === "compose" ? (keyboardOpen ? styles.dockExpanded : styles.dockCompose)
    : mode === "history" ? styles.dockHistory : styles.dock;

  const talkContent = (
    <ScrollView testID="npc-mission-talk" keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.content}>
      {userId === null ? (
        <View style={styles.group}>
          <Text style={styles.title}>로그인하고 이웃과 대화해요</Text>
          <Text style={styles.body}>영어로 답장하고 오늘의 미션을 마치면 20룹을 받아요.</Text>
        </View>
      ) : (
        <>
          {notice ? <Text accessibilityLiveRegion="polite" style={styles.detail}>{notice}</Text> : null}
          {loading ? <ActivityIndicator accessibilityLabel="오늘의 미션 불러오는 중" color={colors.ink} /> : null}
          {session ? (
            <>
              <Text numberOfLines={1} accessibilityLabel={`오늘의 미션 ${session.missionTitleKo}`} style={styles.compactMission}>
                {session.missionTitleKo}
              </Text>
              {celebration ? (
                <View accessibilityLiveRegion="polite" style={styles.group}>
                  <Text style={styles.title}>{celebration.title}</Text>
                  {celebration.lines.map((line) => <Text key={line} style={styles.body}>{line}</Text>)}
                  {celebration.detail ? <Text style={styles.body}>{celebration.detail}</Text> : null}
                </View>
              ) : null}
              {pending ? (
                <>
                  <View style={styles.mine}>
                    <Text style={styles.detail}>나</Text>
                    <Text style={styles.body}>{pending}</Text>
                  </View>
                  <View accessible accessibilityLabel={`${session.npcName} 답장 기다리는 중`} accessibilityLiveRegion="polite" style={styles.waiting}>
                    <Text style={styles.english}>…</Text>
                    {reduceMotion === false ? <ActivityIndicator size="small" color={colors.inkSoft} /> : null}
                  </View>
                </>
              ) : (
                <>
                  {lastMine ? (
                    <View style={styles.mine}>
                      <Text style={styles.detail}>나</Text>
                      <Text style={styles.body}>{lastMine.messageEn}</Text>
                      <NpcTurnFeedback turn={lastMine} />
                    </View>
                  ) : null}
                  {latestNpc ? (
                    <View style={styles.speech} accessibilityLiveRegion="polite">
                      {/* 두 자식의 key가 같으면 React가 중복 key 경고를 낸다: 글과 번역 칩은 서로 다른 key를 쓴다 */}
                      <TypewriterText key={`${pager.pageKey}:en`} text={pager.page.en} reduceMotion={reduceMotion}
                        skip={pager.reveal.skipped} onDone={pager.reveal.markDone} style={styles.english} />
                      <TranslationToggle key={`${latestNpc.turnNo}:ko`} translation={pager.page.ko} />
                    </View>
                  ) : null}
                  {revealed && latestNpc?.suggestedExpression ? (
                    <NpcSuggestionCard suggestion={latestNpc.suggestedExpression} saves={saves} />
                  ) : null}
                  {atLimit ? <Text style={styles.title}>오늘 대화를 마쳤어요. 내일 다시 만나요!</Text> : null}
                  {/* 에피소드 완주 배지·다음 이야기 예고(제목·Day는 이름표 아래 머리 줄에 있다) */}
                  {revealed ? <NpcEpisodeInfo session={session} details /> : null}
                </>
              )}
            </>
          ) : null}
          {!session && error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        </>
      )}
    </ScrollView>
  );

  const historyContent = session ? (
    <ScrollView ref={historyScroll} testID="npc-mission-history" keyboardShouldPersistTaps="handled" style={styles.scroll}
      contentContainerStyle={styles.content}
      onContentSizeChange={() => {
        if (historyAtEnd.current) return;
        historyAtEnd.current = true;
        historyScroll.current?.scrollToEnd({ animated: false });
      }}>
      <View style={styles.missionCard}>
        <Text accessibilityRole="header" style={styles.mission}>{session.missionTitleKo}</Text>
        <Text style={styles.guide}>{session.missionGuideKo}</Text>
      </View>
      <NpcEpisodeInfo session={session} details />
      <NpcMissionTargets session={session} />
      <NpcMissionConversation session={session} saves={saves} pending={pending} />
    </ScrollView>
  ) : null;

  const composeContent = session ? (
    <>
      <View style={styles.composeHead}>
        <PillButton label="돌아가기" onPress={() => changeMode("talk")} style={styles.back} />
        <Text accessibilityRole="header" numberOfLines={1} style={styles.composeTitle}>답장 쓰기</Text>
      </View>
      <ScrollView testID="npc-mission-compose" keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.content}>
        {keyboardOpen ? (
          // 키보드가 떠 있으면 쓸 자리를 위해 미션 제목·설명을 한 줄로 접는다
          <Text numberOfLines={1} accessibilityLabel={`오늘의 미션 ${session.missionTitleKo}`} style={styles.compactMission}>
            {session.missionTitleKo}
          </Text>
        ) : (
          <View style={styles.missionCard}>
            <Text style={styles.mission}>{session.missionTitleKo}</Text>
            <Text style={styles.guide}>{session.missionGuideKo}</Text>
          </View>
        )}
        {latestNpc ? (
          <View style={styles.quote}>
            <Text style={styles.detail}>{session.npcName}</Text>
            <Text style={styles.body}>{latestNpc.messageEn}</Text>
          </View>
        ) : null}
        <NpcMissionTargets session={session} disabled={!!pending || loading || atLimit}
          onPick={(target) => setDraft((current) => appendPhrase(current, target))} />
        {!keyboardOpen && showPhrases ? (
          <>
            <Text style={styles.detail}>{EXPRESSION_STRIP_LABEL}</Text>
            <View style={styles.chips}>{phrases.map(renderPhraseChip)}</View>
          </>
        ) : null}
      </ScrollView>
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
    </>
  ) : null;

  const content = mode === "compose" ? composeContent ?? talkContent : mode === "history" ? historyContent ?? talkContent : talkContent;
  return (
    <KeyboardFrame style={[styles.root, { paddingTop: insets.top }]}>
      {/* 위쪽은 어둡게 덮지 않는다: 대화 카메라가 비추는 두 사람이 밝게 보인다. 빈 곳을 누르면 닫힌다 */}
      <Pressable accessibilityRole="button" accessibilityLabel="대화 닫기" onPress={onClose} style={styles.backdrop} />
      {/* 선택지 말풍선과 대화창을 함께 감싸 화면 읽기에서 하나의 창으로 둔다(빈 곳 누르기는 뒤의 투명 판으로 지나간다) */}
      <View accessibilityViewIsModal pointerEvents="box-none" style={styles.stack}>
        {showChoices ? <DialogueChoiceBubble choices={choices} reduceMotion={reduceMotion} /> : null}
        <NpcDialogueBox ref={sheetRef} testID="npc-mission-dialog" npc={npcId} title={title} meta={meta} modal={false}
          dockStyle={[dockStyle, { paddingBottom: keyboardOpen ? space.sm : insets.bottom + space.sm }]}
          onPress={typing ? pager.onPress : undefined}
          pressLabel={typing ? pager.pressLabel : undefined}
          indicator={mode === "talk" && typing && pager.hasNext}
          style={[styles.sheet, keyboardOpen && styles.expanded]}>
          {content}
          {earned > 0 && flight ? <LoopCoinFlight {...flight} earned={earned} onDone={clearFlight} /> : null}
        </NpcDialogueBox>
      </View>
    </KeyboardFrame>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  // 어둡게 덮지 않는 투명한 누름 판(대화 카메라가 비추는 위쪽 3D가 그대로 보인다)
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "transparent" },
  stack: { flex: 1, justifyContent: "flex-end" },
  // 대화(최신 대사)는 화면 아래 38%까지만 차지해 위쪽 두 사람을 넓게 보인다. 답장 쓰기는 52%, 키보드가 뜨면 늘어나고, 내역은 60%까지
  dock: { maxHeight: "38%" },
  dockCompose: { maxHeight: "52%" },
  dockHistory: { maxHeight: "60%" },
  dockExpanded: { maxHeight: "100%" },
  sheet: { gap: space.sm },
  // 키보드가 떠 있으면 위 여백·간격을 줄여 쓰는 칸에 자리를 더 준다
  expanded: { gap: space.xs },
  metaGrow: { flexGrow: 1, flexShrink: 1, minWidth: 120 },
  scroll: { flexShrink: 1 },
  content: { gap: space.sm, paddingBottom: space.xs },
  speech: { gap: space.sm },
  english: { ...type.question, fontSize: 18, lineHeight: 26, color: colors.ink },
  mine: { alignSelf: "flex-end", maxWidth: "92%", gap: 2, backgroundColor: colors.sunken, borderRadius: radius.field,
    paddingHorizontal: space.md, paddingVertical: space.sm },
  waiting: { flexDirection: "row", alignItems: "center", gap: space.sm },
  quote: { gap: 2, backgroundColor: colors.paper, borderRadius: radius.field, padding: space.sm },
  composeHead: { flexDirection: "row", alignItems: "center", gap: space.sm },
  back: { paddingHorizontal: space.md },
  composeTitle: { ...type.title, color: colors.ink, flexShrink: 1 },
  title: { ...type.guide, color: colors.ink, flexShrink: 1 },
  missionCard: { gap: space.xs },
  // 대화창 안의 미션 제목은 질문 크기로 줄인다(대화가 보일 자리를 남긴다)
  mission: { ...type.question, color: colors.ink },
  guide: { ...type.label, color: colors.inkSoft },
  compactMission: { ...type.label, color: colors.inkSoft },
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
