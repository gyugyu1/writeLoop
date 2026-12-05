import { router } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Keyboard, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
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
import { NpcMissionConversation, NpcMissionTargets, NpcSuggestionCard, NpcTurnFeedback } from "@/components/npc-mission-conversation";
import { useNpcSavedExpressions } from "./use-npc-saved-expressions";
import { ApiError, getTodayNpcMission, replyNpcMission } from "@/lib/api";
import type { NeighborId, NeighborReaction } from "@/lib/lobby3d/neighbor-house";
import { buildLoginHref } from "@/lib/login-redirect";
import { playFriendshipFanfareSfx } from "@/lib/audio/sfx";
import { cancelNpcVoice, isEmphasizedChar, playNpcCharBlip, preloadNpcVoice } from "@/lib/audio/npc-voice";
import { NPC_DIALOGUE_TITLES } from "@/lib/npc-dialogue";
import { buildNpcCelebration,isNpcCelebrationReaction, isNpcFanfareMoment, npcReplyBalance, npcReplyEarned, type NpcCelebration } from "@/lib/npc-friendship";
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
/**
 * 답장 쓰기·대화 내역 창의 높이 한도(화면 높이 비율). 대화(40%)보다 넉넉히 늘려 답장 쓰는 칸과 '써 볼 표현' 칩이 한눈에 보이게 한다.
 * 퍼센트 maxHeight는 안드로이드 Yoga가 안쪽 ScrollView를 납작하게 줄여 칩이 잘리고 스크롤도 안 돼 픽셀로 준다.
 */
export const TALL_DOCK_RATIO = 0.65;
/** 답장 쓰기 창에서 가운데 스크롤 칸 밖 고정 부분(이름표 걸침·판 여백·테두리·[돌아가기] 머리·입력 바·글자 수·간격)의 높이 */
const COMPOSE_CHROME = 210;
/** 대화 내역 창에서 스크롤 칸 밖 고정 부분(바깥 칸 위 걸침·이름표 걸침·판 여백·테두리·아래 여백)의 높이 */
const HISTORY_CHROME = 100;
/** 답장 쓰기 가운데 스크롤 칸 최소 높이(대사 한 줄과 번역 보기 칩) */
const COMPOSE_SCROLL_MIN = 96;

/** 답장 쓰기·대화 내역 창의 픽셀 높이 한도 */
export function tallDockMaxHeight(windowHeight: number): number {
  return Math.round(windowHeight * TALL_DOCK_RATIO);
}

/** 답장 쓰기 가운데(대사 전문·번역·써 볼 표현) 스크롤 칸의 픽셀 높이 한도. 창 한도에서 고정 부분과 아래 안전 영역을 뺀다 */
export function composeScrollMaxHeight(windowHeight: number, bottomInset: number): number {
  return Math.max(COMPOSE_SCROLL_MIN, tallDockMaxHeight(windowHeight) - COMPOSE_CHROME - bottomInset);
}

/** 대화 내역 스크롤 칸의 픽셀 높이 한도. 확정 높이가 없으면 안드로이드에서 내용 높이와 같아져 스크롤이 안 된다 */
export function historyScrollMaxHeight(windowHeight: number, bottomInset: number): number {
  return Math.max(COMPOSE_SCROLL_MIN, tallDockMaxHeight(windowHeight) - HISTORY_CHROME - bottomInset);
}

/** 하루에 한 이웃과 나누는 내 답장 수(서버가 maxUserTurns를 주지 않는 옛 응답의 기본값) */
export const DEFAULT_MAX_USER_TURNS = 3;

/**
 * 오늘 이 이웃과의 대화를 다 나눴는지. 3번째 답장 뒤 NPC가 작별 인사로 마무리하면 더 답장하지 않는다.
 * 서버가 준 userTurnCount·maxUserTurns를 먼저 쓰고, 옛 응답에서는 USER 턴 수와 기본 3턴으로 판단한다.
 */
export function isNpcConversationFinished(session: NpcMissionSession | null): boolean {
  if (!session) return false;
  const used = session.userTurnCount ?? session.turns.filter((turn) => turn.speaker === "USER").length;
  return used >= (session.maxUserTurns ?? DEFAULT_MAX_USER_TURNS);
}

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
  const { height: windowHeight } = useWindowDimensions();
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
  // 오늘 이 이웃과 3턴을 다 나눴다(또는 서버가 429로 알렸다). 한도 안내 문구 없이 NPC의 작별 대사로 자연스럽게 마무리한다
  const atLimit = limited || isNpcConversationFinished(session);
  const title = session ? session.npcName : NPC_DIALOGUE_TITLES[npcId];
  const turns = session?.turns ?? [];
  const latestIndex = turns.map((turn) => turn.speaker).lastIndexOf("NPC");
  const latestNpc = latestIndex >= 0 ? turns[latestIndex] : null;
  const lastMine = latestIndex > 0 && turns[latestIndex - 1].speaker === "USER" ? turns[latestIndex - 1] : null;
  // 한 글자씩 치는 대사는 NPC의 최신 대사뿐이다. 다른 때(손님·불러오기·오류·답장 기다림)는 바로 선택지를 보인다
  const typing = userId !== null && mode === "talk" && !pending && latestNpc !== null;
  // 긴 대사는 한 화면에 잘리지 않는 페이지로 나눠 한 페이지씩 친다(다 나오면 누를 때마다 다음 페이지). 선택지는 마지막 페이지가 다 나온 뒤 뜬다
  const pager = useDialoguePages(typing ? `npc:${latestNpc.turnNo}` : "static", latestNpc?.messageEn ?? "", latestNpc?.translationKo);
  const revealed = !typing || pager.allDone;
  // 타자기가 NPC 대사를 한 글자씩 칠 때마다 그 NPC의 '다다다다' 블립을 낸다(공백·문장부호는 소리 없음, ? ! 앞은 강조 블립).
  // 이미 다 친 대사를 대화·답장 쓰기를 오가며 다시 칠 때(reveal.done)는 소리를 내지 않는다. 우정 팡파르가 울리는 턴의 대사는 블립을 건너뛴다.
  // 눌러서 한 번에 보이거나(다 보임) 페이지·화면(대화↔답장 쓰기·내역)이 바뀌거나 시트를 닫으면 켜진 소리를 바로 멈춘다.
  const voicedTurn = useRef<number | null>(null);
  const skipVoice = useRef(false);
  const mutedTurn = useRef<number | null>(null);
  const voiceTurn = typing && latestNpc ? latestNpc.turnNo : null;
  useEffect(() => {
    if (voiceTurn === null || voicedTurn.current === voiceTurn) return;
    voicedTurn.current = voiceTurn;
    mutedTurn.current = skipVoice.current ? voiceTurn : null;
    skipVoice.current = false;
  }, [voiceTurn]);
  const onTypedChar = useCallback((char: string, index: number, text: string) => {
    if (mutedTurn.current !== null && mutedTurn.current === voiceTurn) return;
    playNpcCharBlip(npcId, char, isEmphasizedChar(text, index));
  }, [npcId, voiceTurn]);
  useEffect(() => {
    if (pager.reveal.done) cancelNpcVoice();
  }, [pager.reveal.done]);
  useEffect(() => cancelNpcVoice, [pager.pageKey, mode]);
  // 대화창이 열릴 때 이 이웃의 블립 플레이어를 미리 만들어 첫 글자부터 바로 울리게 한다
  useEffect(() => {
    preloadNpcVoice(npcId);
  }, [npcId]);
  // 타깃 표현은 위쪽 카드에서 보여 주므로 "써 볼 표현" 칩에서는 겹치는 것을 뺀다.
  const targetKeys = new Set((session?.targetExpressions ?? []).map(normalizeExpressionKey));
  // 직전 NPC 턴의 추천 표현은 서버가 칩 목록을 새로 안 내려도 맨 앞에 보이고, 내가 이미 쓴 표현(practicedExpression)은 뺀다.
  // 매 렌더에서 session으로 새로 계산하므로 턴이 바뀌면 칩도 바로 바뀐다
  const practicedKeys = new Set(turns.map((turn) => turn.practicedExpression?.trim()).filter((value): value is string => Boolean(value))
    .map(normalizeExpressionKey));
  const latestSuggested = latestNpc?.suggestedExpression?.expression ?? "";
  const phrases = [...new Set([latestSuggested, ...(session?.suggestedPhrases ?? [])].map((phrase) => phrase.trim()).filter(Boolean))]
    .filter((phrase) => !targetKeys.has(normalizeExpressionKey(phrase)) && !practicedKeys.has(normalizeExpressionKey(phrase)));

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

  // 대화를 다 나눈 뒤 답장 쓰기에 머물러 있었다면(다시 불러오기 등) 대화로 돌아가 작별 선택지를 보인다
  useEffect(() => {
    if (atLimit && mode === "compose") {
      Keyboard.dismiss();
      setMode("talk");
    }
  }, [atLimit, mode]);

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
        // 서버가 오늘 대화를 다 나눴다고 알리면 오류 대신 대화 마무리(대화 내역 · 잘 가!)로 부드럽게 넘어간다
        setLimited(true);
        setDraft("");
      } else {
        // 같은 초안으로 다시 보낼 수 있게 답장 쓰기로 돌아간다
        setMode("compose");
        setError("답장을 받지 못했어요. 다시 보내 주세요.");
      }
    } finally {
      sending.current = false;
    }
  }

  // 대화창에는 우정·에피소드·보상·미션 제목 같은 게임 정보를 두지 않는다(NPC와 자연스럽게 이야기하는 느낌).
  // 보상 처리(잔액 갱신·코인 날아가기)는 그대로라 이번 답장으로 적립했을 때만 코인이 도착할 룹 알약을 머리에 둔다
  const rewardPill = reward && shownBalance !== null ? (
    <Animated.View style={chipStyle}>
      <BalancePill balance={shownBalance} title={title} pillRef={balanceRef} />
    </Animated.View>
  ) : null;
  const meta = rewardPill;

  const login = () => router.push(buildLoginHref("/"));
  const stop: DialogueChoice = { label: "그만 말하기", onPress: onClose, accessibilityLabel: "그만 말하기" };
  const write: DialogueChoice = { label: "답장 쓰기", onPress: () => changeMode("compose"), primary: true };
  // 오늘 대화를 다 나눈 뒤의 작별 선택지(답장 쓰기 없이 대화 내역과 인사로 닫기만)
  const farewell: DialogueChoice = { label: "잘 가!", onPress: onClose, primary: true, accessibilityHint: "대화를 닫아요" };
  let choices: DialogueChoice[] = [];
  if (userId === null) {
    choices = [{ label: "로그인하기", onPress: login, primary: true }, { label: "닫기", onPress: onClose }];
  } else if (mode === "history") {
    choices = atLimit || !session ? [{ label: "돌아가기", onPress: () => changeMode("talk"), primary: true }]
      : [write, { label: "돌아가기", onPress: () => changeMode("talk") }];
  } else if (mode === "talk" && !pending) {
    if (session) {
      choices = atLimit
        ? [{ label: "대화 내역", onPress: () => changeMode("history") }, farewell]
        : [write, { label: "대화 내역", onPress: () => changeMode("history") }, stop];
    } else if (error) {
      choices = [{ label: "다시 불러오기", onPress: () => void load(), primary: true }, { label: "닫기", onPress: onClose }];
    }
  }
  const showChoices = choices.length > 0 && revealed && !(mode === "compose");

  const dockBottom = keyboardOpen ? space.sm : insets.bottom + space.sm;
  const tallDock = { maxHeight: tallDockMaxHeight(windowHeight) };
  const dockStyle = mode === "compose" ? (keyboardOpen ? styles.dockExpanded : tallDock)
    : mode === "history" ? tallDock : styles.dock;

  const talkContent = (
    <View testID="npc-mission-talk" style={styles.content}>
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
                      <TypewriterText key={`${pager.pageKey}:en`} text={pager.page.en}
                        skip={pager.reveal.skipped} onDone={pager.reveal.markDone}
                        onChar={pager.reveal.done ? undefined : onTypedChar} style={styles.english} />
                      <TranslationToggle key={`${pager.pageKey}:${latestNpc.turnNo}:ko`}translation={pager.page.ko} />
                    </View>
                  ) : null}
                  {revealed && latestNpc?.suggestedExpression ? (
                    <NpcSuggestionCard suggestion={latestNpc.suggestedExpression} saves={saves} />
                  ) : null}
                </>
              )}
            </>
          ) : null}
          {!session && error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        </>
      )}
    </View>
  );

  const historyContent = session ? (
    <ScrollView ref={historyScroll} testID="npc-mission-history" keyboardShouldPersistTaps="handled" nestedScrollEnabled showsVerticalScrollIndicator
      style={[styles.historyScroll, { maxHeight: historyScrollMaxHeight(windowHeight, insets.bottom) }]}
      contentContainerStyle={styles.content}
      onContentSizeChange={() => {
        if (historyAtEnd.current) return;
        historyAtEnd.current = true;
        historyScroll.current?.scrollToEnd({ animated: false });
      }}>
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
      {/* 머리와 입력 바 사이 가운데만 스크롤한다. 키보드가 닫혀 있으면 픽셀 maxHeight로 막아 안드로이드에서도 납작해지지 않는다 */}
      <ScrollView testID="npc-mission-compose" keyboardShouldPersistTaps="handled" nestedScrollEnabled showsVerticalScrollIndicator
        style={[styles.scroll, keyboardOpen ? null : { maxHeight: composeScrollMaxHeight(windowHeight, insets.bottom) }]}
        contentContainerStyle={styles.content}>
        {latestNpc ? (
          <View style={styles.quote}>
            <Text style={styles.detail}>{session.npcName}</Text>
            <Text style={styles.body}>{latestNpc.messageEn}</Text>
            {/* 대사가 바뀌면 다시 숨김으로 시작한다 */}
            <TranslationToggle key={`compose:${latestNpc.turnNo}:ko`} translation={latestNpc.translationKo} />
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

  // 대화를 다 나눈 뒤에는 답장 쓰기로 들어가지 않는다(429로 막힌 때도 대화로 돌아온다)
  const content = mode === "compose" && !atLimit ? composeContent ?? talkContent : mode === "history" ? historyContent ?? talkContent : talkContent;
  return (
    <KeyboardFrame style={[styles.root, { paddingTop: insets.top }]}>
      {/* 위쪽은 어둡게 덮지 않는다: 대화 카메라가 비추는 두 사람이 밝게 보인다. 빈 곳을 누르면 닫힌다 */}
      <Pressable accessibilityRole="button" accessibilityLabel="대화 닫기" onPress={onClose} style={styles.backdrop} />
      {/* 선택지 말풍선과 대화창을 함께 감싸 화면 읽기에서 하나의 창으로 둔다(빈 곳 누르기는 뒤의 투명 판으로 지나간다) */}
      <View accessibilityViewIsModal pointerEvents="box-none" style={styles.stack}>
        {showChoices ? <DialogueChoiceBubble choices={choices} reduceMotion={reduceMotion} /> : null}
        <NpcDialogueBox ref={sheetRef} testID="npc-mission-dialog" npc={npcId} title={title} meta={meta} modal={false}
          dockStyle={[dockStyle, { paddingBottom: dockBottom }]} reserveBottom={dockBottom}
          scrollable={mode === "talk"} scrollKey={pager.pageKey} bodyStyle={keyboardOpen ? styles.expanded : undefined}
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
  // 대화(최신 대사)는 화면 아래 40%까지만 차지해 위쪽 두 사람을 넓게 보인다(넘치면 판 안에서 스크롤).
  // 답장 쓰기·내역은 화면 높이의 65%(TALL_DOCK_RATIO, 픽셀)까지, 답장 쓰기는 키보드가 뜨면 늘어난다
  dock: { maxHeight: "40%" },
  dockExpanded: { maxHeight: "100%" },
  sheet: { gap: space.sm },
  // 키보드가 떠 있으면 위 여백·간격을 줄여 쓰는 칸에 자리를 더 준다
  expanded: { gap: space.xs },
  scroll: { flexShrink: 1, flexGrow: 0 },
  // 대화 내역: 픽셀 maxHeight 안에서 자라고 줄지 않는다(안드로이드 Yoga가 0으로 줄이거나 내용 높이로 늘어 스크롤이 막히는 것을 막는다)
  historyScroll: { flexShrink: 0, flexGrow: 0 },
  content: { gap: space.sm, paddingBottom: space.xs },
  speech: { gap: space.sm },
  english: { ...type.question, fontSize: 18, lineHeight: 26, color: colors.ink },
  mine: { alignSelf: "flex-end", maxWidth: "92%", gap: 2, backgroundColor: colors.sunken, borderRadius: radius.field,
    paddingHorizontal: space.md, paddingVertical: space.sm },
  waiting: { flexDirection: "row", alignItems: "center", gap: space.sm },
  quote: { gap: space.xs, backgroundColor: colors.paper, borderRadius: radius.field, padding: space.sm },
  composeHead: { flexDirection: "row", alignItems: "center", gap: space.sm },
  back: { paddingHorizontal: space.md },
  composeTitle: { ...type.title, color: colors.ink, flexShrink: 1 },
  title: { ...type.guide, color: colors.ink, flexShrink: 1 },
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
