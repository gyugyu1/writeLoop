import { router } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import SheetModal from "@/components/sheet-modal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppTextInput from "@/components/app-text-input";
import { KeyboardFrame } from "@/components/keyboard-frame";
import { useKeyboardOpen, useReduceMotion } from "@/components/loop-card/card-motion";
import PillButton from "@/components/loop-card/pill-button";
import { DialogueChoiceBubble, type DialogueChoice } from "@/components/dialogue/dialogue-choice-bubble";
import { TypewriterText } from "@/components/dialogue/typewriter";
import { useDialoguePages } from "@/components/dialogue/use-dialogue-pages";
import { NpcDialogueBox } from "@/components/npc-dialogue-box";
import { TranslationToggle } from "@/components/translation-toggle";
import { NpcExpressionHints, NpcMissionConversation, NpcSuggestionCard, NpcTurnFeedback, npcExpressionHints } from "@/components/npc-mission-conversation";
import { useNpcSavedExpressions } from "./use-npc-saved-expressions";
import { ApiError, getTodayNpcMission, replyNpcMission, submitNpcSmalltalk } from "@/lib/api";
import type { NeighborId, NeighborReaction } from "@/lib/lobby3d/neighbor-house";
import { buildLoginHref } from "@/lib/login-redirect";
import { cancelNpcVoice, isEmphasizedChar, playNpcCharBlip, preloadNpcVoice } from "@/lib/audio/npc-voice";
import { NPC_DIALOGUE_TITLES } from "@/lib/npc-dialogue";
import { buildNpcCelebration, buildNpcSmalltalkCelebration, isNpcCelebrationReaction, isNpcSmalltalkReaction, npcReplyBalance, type NpcCelebration } from "@/lib/npc-friendship";
import type { NpcMissionReplyResponse, NpcMissionSession, NpcSmalltalkReplyResponse } from "@/lib/types";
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
/**
 * 답장 쓰기·대화 내역 창의 높이 한도(화면 높이 비율). 대화(40%)보다 넉넉히 늘려 답장 쓰는 칸과 '표현 힌트'가 한눈에 보이게 한다.
 * 퍼센트 maxHeight는 안드로이드 Yoga가 안쪽 ScrollView를 납작하게 줄여 칩이 잘리고 스크롤도 안 돼 픽셀로 준다.
 */
export const TALL_DOCK_RATIO = 0.65;
/** 답장 쓰기 창에서 가운데 스크롤 칸 밖 고정 부분(이름표 걸침·판 여백·테두리·[돌아가기] 머리·입력 바·글자 수·간격)의 높이 */
const COMPOSE_CHROME = 210;
/** 답장 쓰기 가운데 스크롤 칸 최소 높이(대사 한 줄과 번역 보기 칩) */
const COMPOSE_SCROLL_MIN = 96;

/** 답장 쓰기·대화 내역 창의 픽셀 높이 한도 */
export function tallDockMaxHeight(windowHeight: number): number {
  return Math.round(windowHeight * TALL_DOCK_RATIO);
}

/** 답장 쓰기 가운데(대사 전문·번역·표현 힌트) 스크롤 칸의 픽셀 높이 한도. 창 한도에서 고정 부분과 아래 안전 영역을 뺀다 */
export function composeScrollMaxHeight(windowHeight: number, bottomInset: number): number {
  return Math.max(COMPOSE_SCROLL_MIN, tallDockMaxHeight(windowHeight) - COMPOSE_CHROME - bottomInset);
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

  // 스몰톡 반응도 같은 계정의 홈에만 잔액을 조용히 전달한다(시트를 닫은 뒤에 끝나도 적립은 서버에서 이미 됐다).
  async function smalltalk(id: NeighborId, choiceKey: string) {
    const generation = account.current;
    const response = await submitNpcSmalltalk(id, choiceKey);
    if (generation === account.current) {
      onSession?.(response.session);
      if (typeof response.balance === "number") onBalance(response.balance);
    }
    return response;
  }

  return (
    <SheetModal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <MissionSheetContent key={`${userId}:${npcId}`} npcId={npcId} userId={userId}
        onClose={onClose} reply={reply} smalltalk={smalltalk} onReaction={onReaction} onCleared={onCleared} onSession={onSession} />
    </SheetModal>
  );
}

type ContentProps = Pick<Props, "userId" | "onClose" | "onReaction" | "onCleared" | "onSession"> & {
  npcId: NeighborId;
  reply: (id: NeighborId, message: string) => Promise<NpcMissionReplyResponse>;
  smalltalk: (id: NeighborId, choiceKey: string) => Promise<NpcSmalltalkReplyResponse>;
};

/** 대화(최신 대사와 선택지) · 답장 쓰기 · 대화 내역 · 가벼운 수다(스몰톡 질문과 이웃의 반응) */
type Mode = "talk" | "compose" | "history" | "smalltalk";

function MissionSheetContent({ npcId, userId, onClose, reply, smalltalk, onReaction, onCleared, onSession }: ContentProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const keyboardOpen = useKeyboardOpen();
  const reduceMotion = useReduceMotion();
  const historyScroll = useRef<ScrollView>(null);
  // 대화 내역을 열 때 한 번만 최신 말(끝)로 내린다. 그 뒤 번역 펼치기로 크기가 바뀌어도 읽던 자리를 지킨다
  const historyAtEnd = useRef(false);
  const request = useRef(0);
  const sending = useRef(false);
  const chatSending = useRef(false);
  const [mode, setMode] = useState<Mode>("talk");
  const [session, setSession] = useState<NpcMissionSession | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [limited, setLimited] = useState(false);
  // 스몰톡: 고른 뒤 이웃이 돌려준 반응 대사(없으면 질문을 말하는 중), 전송 중, 오류 안내
  const [chatReply, setChatReply] = useState<{ en: string; ko: string } | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState("");
  // 이번 답장에서 받은 답례·가까워진 여운 한 줄(숫자 없음). 다음 전송 때 비운다.
  const [celebration, setCelebration] = useState<NpcCelebration | null>(null);
  // '표현 힌트' 열림 상태: 답장 쓰기 가운데 칸과 키보드 위 줄이 한 칸을 함께 쓴다. 기본은 접힘
  const [hintsOpen, setHintsOpen] = useState(false);
  const saves = useNpcSavedExpressions(userId);
  const atLimit = limited || (session?.turns.filter((turn) => turn.speaker === "USER").length ?? 0) >= 10;
  const title = session ? session.npcName : NPC_DIALOGUE_TITLES[npcId];
  const turns = session?.turns ?? [];
  const latestIndex = turns.map((turn) => turn.speaker).lastIndexOf("NPC");
  const latestNpc = latestIndex >= 0 ? turns[latestIndex] : null;
  const lastMine = latestIndex > 0 && turns[latestIndex - 1].speaker === "USER" ? turns[latestIndex - 1] : null;
  // 한 글자씩 치는 대사는 NPC의 최신 대사뿐이다. 다른 때(손님·불러오기·오류·답장 기다림)는 바로 선택지를 보인다
  // 가벼운 수다 중이면 이웃의 스몰톡 질문(또는 고른 뒤의 반응)을, 아니면 NPC의 최신 대사를 한 글자씩 친다(둘 다 같은 대화창·타자기·번역 칩)
  const chat = session?.smalltalk ?? null;
  const chatting = mode === "smalltalk" && (chatReply !== null || chat !== null);
  const talking = mode === "talk" || mode === "smalltalk";
  const spoken: { key: string; en: string; ko: string | null } | null = chatting
    ? (chatReply ? { key: `smalltalk-reply:${chat?.key ?? "x"}`, en: chatReply.en, ko: chatReply.ko }
      : chat ? { key: `smalltalk:${chat.key}`, en: chat.promptEn, ko: chat.promptKo } : null)
    : latestNpc ? { key: `npc:${latestNpc.turnNo}`, en: latestNpc.messageEn, ko: latestNpc.translationKo } : null;
  const typing = userId !== null && talking && !pending && spoken !== null;
  // 긴 대사는 한 화면에 잘리지 않는 페이지로 나눠 한 페이지씩 친다(다 나오면 누를 때마다 다음 페이지). 선택지는 마지막 페이지가 다 나온 뒤 뜬다
  const pager = useDialoguePages(typing ? spoken.key : "static", spoken?.en ?? "", spoken?.ko);
  const revealed = !typing || pager.allDone;
  // 타자기가 NPC 대사를 한 글자씩 칠 때마다 그 NPC의 '다다다다' 블립을 낸다(공백·문장부호는 소리 없음, ? ! 앞은 강조 블립).
  // 이미 다 친 대사를 대화·답장 쓰기를 오가며 다시 칠 때(reveal.done)는 소리를 내지 않는다.
  // 눌러서 한 번에 보이거나(다 보임) 페이지·화면(대화↔답장 쓰기·내역)이 바뀌거나 시트를 닫으면 켜진 소리를 바로 멈춘다.
  const onTypedChar = useCallback((char: string, index: number, text: string) => {
    playNpcCharBlip(npcId, char, isEmphasizedChar(text, index));
  }, [npcId]);
  useEffect(() => {
    if (pager.reveal.done) cancelNpcVoice();
  }, [pager.reveal.done]);
  useEffect(() => cancelNpcVoice, [pager.pageKey, mode]);
  // 대화창이 열릴 때 이 이웃의 블립 플레이어를 미리 만들어 첫 글자부터 바로 울리게 한다
  useEffect(() => {
    preloadNpcVoice(npcId);
  }, [npcId]);
  // 타깃·추천 표현은 모두 접어 둔 '표현 힌트' 하나로 모은다(겹치는 것은 한 번만)
  const hints = session ? npcExpressionHints(session, true) : [];
  const showHints = !pending && !atLimit && hints.length > 0;
  const pickHint = (hint: string) => setDraft((current) => appendPhrase(current, hint));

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
      setChatReply(null);
      setChatError("");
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

  // '가볍게 수다 떨기': 영작 없이 이웃의 일상 질문을 듣고 두 선택지 중 하나를 고른다
  function startChat() {
    if (chatSending.current) return;
    setChatReply(null);
    setChatError("");
    setCelebration(null);
    changeMode("smalltalk");
  }

  async function pickChat(choiceKey: string) {
    if (!session?.smalltalk || session.smalltalk.completed || chatSending.current) return;
    const id = request.current;
    chatSending.current = true;
    setChatBusy(true);
    setChatError("");
    try {
      const response = await smalltalk(npcId, choiceKey);
      if (id !== request.current) return;
      setSession(response.session);
      setChatReply({ en: response.replyEn, ko: response.replyKo });
      // 답례·가까워진 여운은 이번 선택에서 새로 있었을 때만 숫자 없이 한 줄로 비춘다
      setCelebration(buildNpcSmalltalkCelebration(response));
      onReaction(isNpcSmalltalkReaction(response) ? "Surprised" : "Talk");
    } catch {
      if (id !== request.current) return;
      // 질문은 그대로 두고 다시 고르게 한다(같은 날 다시 보내도 서버가 안전하게 받는다)
      setChatError("이야기를 전하지 못했어요. 다시 골라 주세요.");
    } finally {
      chatSending.current = false;
      setChatBusy(false);
    }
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
    try {
      const response = await reply(npcId, message);
      if (id !== request.current) return;
      setPending("");
      setSession(response.session);
      if (response.session.status === "CLEARED") onCleared?.();
      setDraft("");
      // 답례·가까워진 여운은 이번 답장에서 새로 있었을 때만 한 줄로 비춘다. 다음 전송 때 비운다.
      setCelebration(buildNpcCelebration(response));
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

  // 대화창에는 우정·에피소드·보상·미션 제목 같은 게임 정보를 두지 않는다(NPC와 자연스럽게 이야기하는 느낌). 잔액 갱신은 조용히 홈에 전달한다.
  const login = () => router.push(buildLoginHref("/"));
  const stop: DialogueChoice = { label: "그만 말하기", onPress: onClose, accessibilityLabel: "그만 말하기" };
  const write: DialogueChoice = { label: "답장 쓰기", onPress: () => changeMode("compose"), primary: true };
  let choices: DialogueChoice[] = [];
  if (userId === null) {
    choices = [{ label: "로그인하기", onPress: login, primary: true }, { label: "닫기", onPress: onClose }];
  } else if (mode === "history") {
    choices = atLimit || !session ? [{ label: "돌아가기", onPress: () => changeMode("talk"), primary: true }]
      : [write, { label: "돌아가기", onPress: () => changeMode("talk") }];
  } else if (chatting && chat && chatReply === null) {
    // 스몰톡 질문에 두 선택지로 답한다(보내는 동안 중복해서 누를 수 없다)
    choices = [
      ...chat.options.map((option, index): DialogueChoice => ({
        label: option.labelKo, onPress: () => void pickChat(option.key), primary: index === 0, disabled: chatBusy
      })),
      { label: "돌아가기", onPress: () => changeMode("talk"), disabled: chatBusy }
    ];
  } else if (talking && !pending) {
    if (session) {
      // 오늘 스몰톡을 아직 안 했으면 (하루 답장 한도와 상관없이) 가볍게 수다 떨기를 함께 건넨다
      const chatChoice: DialogueChoice[] = chat && !chat.completed && chat.options.length > 0
        ? [{ label: "가볍게 수다 떨기", onPress: startChat }] : [];
      choices = atLimit
        ? [{ label: "대화 내역", onPress: () => changeMode("history"), primary: true }, ...chatChoice, stop]
        : [write, ...chatChoice, { label: "대화 내역", onPress: () => changeMode("history") }, stop];
    } else if (error) {
      choices = [{ label: "다시 불러오기", onPress: () => void load(), primary: true }, { label: "닫기", onPress: onClose }];
    }
  }
  const showChoices = choices.length > 0 && revealed && !(mode === "compose");

  const tallDock = { maxHeight: tallDockMaxHeight(windowHeight) };
  const dockStyle = mode === "compose" ? (keyboardOpen ? styles.dockExpanded : tallDock)
    : mode === "history" ? tallDock : styles.dock;

  const talkContent = (
    <View testID="npc-mission-talk" style={styles.content}>
      {userId === null ? (
        <View style={styles.group}>
          <Text style={styles.title}>로그인하고 이웃과 대화해요</Text>
          <Text style={styles.body}>영어로 답장하며 이웃과 이야기를 나눠 보세요.</Text>
        </View>
      ) : (
        <>
          {notice ? <Text accessibilityLiveRegion="polite" style={styles.detail}>{notice}</Text> : null}
          {loading ? <ActivityIndicator accessibilityLabel="이웃 대화 불러오는 중" color={colors.ink} /> : null}
          {session ? (
            <>
              {celebration ? (
                <View accessibilityLiveRegion="polite" style={styles.group}>
                  <Text style={styles.body}>{celebration.line}</Text>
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
                  {!chatting && lastMine ? (
                    <View style={styles.mine}>
                      <Text style={styles.detail}>나</Text>
                      <Text style={styles.body}>{lastMine.messageEn}</Text>
                      <NpcTurnFeedback turn={lastMine} />
                    </View>
                  ) : null}
                  {spoken ? (
                    <View style={styles.speech} accessibilityLiveRegion="polite">
                      {/* 두 자식의 key가 같으면 React가 중복 key 경고를 낸다: 글과 번역 칩은 서로 다른 key를 쓴다 */}
                      <TypewriterText key={`${pager.pageKey}:en`} text={pager.page.en}
                        skip={pager.reveal.skipped} onDone={pager.reveal.markDone}
                        onChar={pager.reveal.done ? undefined : onTypedChar} style={styles.english} />
                      <TranslationToggle key={`${pager.pageKey}:${spoken.key}:ko`} translation={pager.page.ko} />
                    </View>
                  ) : null}
                  {chatting && chatBusy ? (
                    <View accessible accessibilityLabel={`${session.npcName} 이야기 듣는 중`} accessibilityLiveRegion="polite" style={styles.waiting}>
                      <Text style={styles.english}>…</Text>
                    </View>
                  ) : null}
                  {chatting && chatError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{chatError}</Text> : null}
                  {!chatting && revealed && latestNpc?.suggestedExpression ? (
                    <NpcSuggestionCard suggestion={latestNpc.suggestedExpression} saves={saves} />
                  ) : null}
                  {!chatting && atLimit ? <Text style={styles.title}>오늘 대화를 마쳤어요. 내일 다시 만나요!</Text> : null}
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
    <ScrollView ref={historyScroll} testID="npc-mission-history" keyboardShouldPersistTaps="handled" style={styles.scroll}
      contentContainerStyle={styles.content}
      onContentSizeChange={() => {
        if (historyAtEnd.current) return;
        historyAtEnd.current = true;
        historyScroll.current?.scrollToEnd({ animated: false });
      }}>
      <NpcExpressionHints hints={npcExpressionHints(session)} />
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
        {!keyboardOpen && showHints ? (
          <NpcExpressionHints hints={hints} disabled={loading} onPick={pickHint} open={hintsOpen} onOpenChange={setHintsOpen} />
        ) : null}
      </ScrollView>
      <View style={styles.composer}>
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        {keyboardOpen && showHints ? (
          // 키보드가 떠 있으면 표현 힌트를 여러 줄로 늘어놓지 않고 입력 칸 위 가로 한 줄로 펼친다(질문 작성 화면 표현 칩과 같은 방식)
          <NpcExpressionHints strip hints={hints} disabled={loading} onPick={pickHint} open={hintsOpen} onOpenChange={setHintsOpen} />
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
        <NpcDialogueBox testID="npc-mission-dialog" npc={npcId} title={title} modal={false}
          dockStyle={[dockStyle, { paddingBottom: keyboardOpen ? space.sm : insets.bottom + space.sm }]}
          scrollable={talking} scrollKey={pager.pageKey} bodyStyle={keyboardOpen ? styles.expanded : undefined}
          onPress={typing ? pager.onPress : undefined}
          pressLabel={typing ? pager.pressLabel : undefined}
          indicator={talking && typing && pager.hasNext}
          style={[styles.sheet, keyboardOpen && styles.expanded]}>
          {content}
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
  composer: { gap: space.xs, paddingTop: space.sm, borderTopWidth: 1, borderColor: colors.sunken },
  reply: { flexDirection: "row", alignItems: "flex-end", gap: space.sm },
  send: { paddingHorizontal: space.lg },
  input: { ...inputFrame, ...type.body, color: colors.ink, flex: 1, paddingHorizontal: space.md, paddingVertical: space.sm,
    minHeight: minTouch, maxHeight: 96, textAlignVertical: "top" },
  count: { ...type.caption, color: colors.inkMute, textAlign: "right" },
  error: { ...type.label, color: colors.removed }
});
