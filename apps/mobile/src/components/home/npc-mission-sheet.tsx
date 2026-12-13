import { router } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Pressable, View, useWindowDimensions } from "react-native";
import SheetModal from "@/components/sheet-modal";
import { ToastHost, clearToast, showToast } from "@/components/toast";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardFrame } from "@/components/keyboard-frame";
import { useKeyboardOpen, useReduceMotion } from "@/components/loop-card/card-motion";
import { DialogueChoiceBubble, type DialogueChoice } from "@/components/dialogue/dialogue-choice-bubble";
import { useDialoguePages } from "@/components/dialogue/use-dialogue-pages";
import { NpcDialogueBox } from "@/components/npc-dialogue-box";
import { NpcLaroopPanel } from "./npc-laroop-panel";
import { NpcWordLookupCard, useNpcWordLookup } from "./npc-word-lookup-card";
import { ExpressionHintToggle } from "@/components/expression-hint-toggle";
import { NpcExpressionHintRail, npcExpressionHints, npcExpressionMeanings } from "@/components/npc-mission-conversation";
import { createReviewEvidence } from "@/lib/expression-review";
import { useNpcSavedExpressions } from "./use-npc-saved-expressions";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import { ApiError, getTodayNpcMission, replyNpcMission, submitNpcGift, type NpcReplyAttempt } from "@/lib/api";
import {
  isNpcMoodNegative, isNpcRepairOnly, newNpcRequestId, npcApologyHints, npcReconciliationOpening, readRelationshipTone
} from "@/lib/npc-mood";
import type { LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import type { GiftHandoffDirection } from "@/lib/lobby3d/gift-handoff";
import { buildLoginHref } from "@/lib/login-redirect";
import { cancelNpcVoice, isEmphasizedChar, playNpcCharBlip, preloadNpcVoice } from "@/lib/audio/npc-voice";
import { NPC_DIALOGUE_TITLES, type DialogueNpcId, type NpcReaction } from "@/lib/npc-dialogue";
import type { NpcVisitContext } from "@/lib/npc-visit-context";
import { pickNpcReunionLine, pickNpcRevisitLine } from "@/lib/npc-revisit-lines";
import {
  buildNpcCelebration, isNpcCelebrationReaction, npcCelebrationToast, npcCelebrationToastDuration, npcReplyBalance, type NpcCelebration
} from "@/lib/npc-friendship";
import type {
  ReviewContext, NpcRevisitGreeting, NpcNeighborGift, NpcGiftCandidate, NpcGiftReplyResponse, NpcMissionReplyResponse, NpcMissionSession, Wardrobe
} from "@/lib/types";
import { space } from "@/theme/loop-card";
import { TALK_SCROLL_RATIO, tallDockMaxHeight } from "./npc-mission/layout";
import { canOfferGift, isNpcConversationFinished, npcServerMessage, userTurnsOf } from "./npc-mission/session-rules";
import { sheetStyles as styles } from "./npc-mission/styles";
import { NpcTalkView, type NpcSpokenLine } from "./npc-mission/talk-view";
import { NpcComposeView, type ComposeHintSlot } from "./npc-mission/compose-view";
import { NpcGiftView } from "./npc-mission/gift-view";
import { NpcHistoryView } from "./npc-mission/history-view";
import { useNpcGiftFlow, type NpcGiftReply } from "./npc-mission/use-npc-gift-flow";
import { useNpcLaroopChance } from "./npc-mission/use-npc-laroop-chance";

// 화면 크기 규칙과 대화 종료 판별은 서브 모듈에 두고, 바깥(홈·테스트)에는 예전 이름 그대로 내보낸다
export {
  COMPOSE_QUOTE_CHIP_ROW, TALK_DOCK_MAX, TALK_SCROLL_RATIO, TALL_DOCK_RATIO, composeQuoteMaxHeight, composeScrollMaxHeight, historyScrollMaxHeight,
  tallDockMaxHeight
} from "./npc-mission/layout";
export { DEFAULT_MAX_USER_TURNS, isNpcConversationFinished, npcServerMessage } from "./npc-mission/session-rules";

type Props = {
  npcId: DialogueNpcId | null;
  userId: number | null;
  onClose: () => void;
  onBalance: (balance: number) => void;
  onGiftHandoff?: (direction: GiftHandoffDirection) => void;
  onReaction: (clip: NpcReaction["clip"]) => void;
  /** 오늘의 이웃 미션이 클리어 상태로 확인됐다(불러오기·답장 응답). 가게 이웃의 응원 말에 쓴다 */
  onCleared?: () => void;
  onSession?: (session: NpcMissionSession) => void;
  /** 옷을 선물했을 때 갱신된 옷장(가진 옷·입은 옷). 홈이 로비 옷장 상태를 바로 맞춘다 */
  onWardrobeChange?: (wardrobe: Wardrobe) => void;
  /** 가구를 선물했을 때 갱신된 방 배치(보관함). 홈이 방 배치와 가구점 진열을 바로 맞춘다 */
  onLayoutChange?: (layout: LobbyLayout) => void;
  /** 말을 건 때의 상황(날씨·시간대·장소·활동). 없으면 서버가 기본값으로 본다. 오늘 대화를 처음 불러올 때만 쓰인다 */
  visit?: NpcVisitContext | null;
};

export default function NpcMissionSheet(props: Props) {
  return <AccountMissionSheet key={props.userId ?? "guest"} {...props} />;
}

function AccountMissionSheet({ npcId, userId, onClose, onBalance, onReaction, onGiftHandoff, onCleared, onSession, onWardrobeChange, onLayoutChange, visit }: Props) {
  // 시트를 닫아도 이미 보낸 답장은 적립될 수 있다. 같은 계정의 홈에만 그 잔액을 전달한다.
  const account = useRef(0);
  // 이웃별 작성값은 시트가 닫혀도 유지되고 계정이 바뀌면 함께 초기화된다.
  const [drafts, setDrafts] = useState<Partial<Record<DialogueNpcId, string>>>({});
  useLayoutEffect(() => () => { account.current += 1; }, []);
  if (!npcId) return null;

  async function reply(id: DialogueNpcId, message: string, attempt: NpcReplyAttempt) {
    const generation = account.current;
    const response = await replyNpcMission(id, message, attempt);
    // 한 답장의 모든 보상에는 적립을 마친 같은 최종 잔액이 들어 있다. 한 번만 갱신하고 보상액을 다시 더하지 않는다.
    const balance = npcReplyBalance(response);
    if (generation === account.current) {
      // 전송을 기다리는 사이 작성창을 다시 열고 고친 초안은 남긴다.
      setDrafts((current) => current[id] === drafts[id] ? { ...current, [id]: "" } : current);
      onSession?.(response.session);
      if (balance !== null) onBalance(balance);
      // 이웃이 먼저 건넨 실제 아이템은 서버가 이미 옷장·보관함에 넣었다. 선물 건네기와 같은 길로 홈의 옷장·방 배치·가구점 진열을 바로 맞춘다
      if (response.wardrobe) onWardrobeChange?.(response.wardrobe);
      if (response.layout) onLayoutChange?.(response.layout);
    }
    return response;
  }

  // 선물은 서버에서 보관함의 옷·가구를 이미 소모했다. 같은 계정의 홈에만 잔액·옷장·방 배치를 조용히 맞춘다(시트를 닫은 뒤에 끝나도 마찬가지).
  async function gift(id: DialogueNpcId, item: NpcGiftCandidate): Promise<NpcGiftReplyResponse> {
    const generation = account.current;
    const response = await submitNpcGift(id, { kind: item.kind, itemId: item.itemId });
    if (generation === account.current) {
      onSession?.(response.session);
      if (typeof response.balance === "number") onBalance(response.balance);
      if (response.wardrobe) onWardrobeChange?.(response.wardrobe);
      if (response.layout) onLayoutChange?.(response.layout);
    }
    return response;
  }

  return (
    <SheetModal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <MissionSheetContent key={npcId} npcId={npcId} userId={userId}
        draft={drafts[npcId] ?? ""} setDraft={(value) => setDrafts((current) => ({ ...current, [npcId]: value }))}
        onClose={onClose} onGiftHandoff={onGiftHandoff} reply={reply} gift={gift} onReaction={onReaction} onCleared={onCleared} onSession={onSession} visit={visit} />
    </SheetModal>
  );
}

type ContentProps = Pick<Props, "userId" | "onClose" | "onReaction" | "onCleared" | "onSession" | "onGiftHandoff" | "visit"> & {
  npcId: DialogueNpcId;
  draft: string;
  setDraft: (value: string) => void;
  reply: (id: DialogueNpcId, message: string, attempt: NpcReplyAttempt) => Promise<NpcMissionReplyResponse>;
  gift: (id: DialogueNpcId, item: NpcGiftCandidate) => Promise<NpcGiftReplyResponse>;
};

/** 대화(최신 대사와 선택지) · 답장 쓰기 · 대화 내역 · 선물 건네기(보관 중인 옷·가구 고르기) */
type Mode = "talk" | "compose" | "history" | "gift";

/** 재방문 인사. after: 인사 뒤 선물로 이웃이 한 마지막 말(있으면 대화·답장 쓰기는 옛 인사로 되감지 않고 이 말을 보인다) */
type Revisit = NpcRevisitGreeting & { after?: NpcSpokenLine };

/**
 * 한 이웃과의 오늘 대화. 화면(대화·답장 쓰기·내역·선물)은 npc-mission/의 서브컴포넌트가 그리고,
 * 여기서는 오늘의 세션 불러오기·재방문 인사·답장 보내기와 화면 전환·선택지·대화창 틀을 맡는다.
 */
function MissionSheetContent({ npcId, userId, draft, setDraft, onClose, reply, gift, onReaction, onGiftHandoff, onCleared, onSession, visit }: ContentProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const keyboardOpen = useKeyboardOpen();
  const reduceMotion = useReduceMotion();
  // 말을 건 때의 상황은 대화를 처음 불러올 때만 쓴다(값이 바뀌어도 다시 불러오지 않는다)
  const visitRef = useRef(visit);
  visitRef.current = visit;
  const request = useRef(0);
  const sending = useRef(false);
  // 오늘 처음 불러온 대화인지: 이미 나눈 대화가 있는 채로 열었을 때만 재방문 인사를 한다(다시 불러오기·409 새로고침은 해당 없음).
  // 대화창을 연 채 날짜가 바뀌어(자정) 다른 세션을 불러오면 그 세션의 처음으로 다시 센다
  const greeted = useRef(false);
  const loadedSession = useRef<number | null>(null);
  // 재방문 인사를 띄울 때의 내 답장 수와 기분. 같은 세션을 다시 불러와도 둘 다 그대로면 인사를 지킨다(되감기·사라짐 방지)
  const revisitTurns = useRef<number | null>(null);
  const revisitTone = useRef<string | null>(null);
  const [mode, setMode] = useState<Mode>("talk");
  const [session, setSession] = useState<NpcMissionSession | null>(null);
  // 대화창의 번역은 펼친 그 페이지에만 남는다(키가 다르면 닫힘)
  const [koKey, setKoKey] = useState<string | null>(null);
  // 답장 쓰기 질문 칸의 번역도 펼친 그 질문에만 남는다
  const [quoteKoKey, setQuoteKoKey] = useState<string | null>(null);
  // 대화창 본문 안 번역·카드의 자리: 방금 펼친 번역은 보이게 내리고, 카드가 몇 픽셀만 걸리지 않게 한다
  const [layouts, setLayouts] = useState<{
    speech?: { koKey: string; top: number };
    ko?: { koKey: string; top: number; bottom: number };
    gift?: number;
    suggestion?: number;
  }>({});
  const measureCard = (key: "gift" | "suggestion", value: number) =>
    setLayouts((current) => (current[key] === value ? current : { ...current, [key]: value }));
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [limited, setLimited] = useState(false);
  // 사과 전용 재방문: 불러온 오늘의 대화가 일반 대화를 닫고 사과 입력만 여는 방문이다. 답장을 한 번 받으면 이 방문은 끝난다(한 입력·한 응답)
  const [repairVisit, setRepairVisit] = useState(false);
  // 같은 답장을 다시 보낼 때 sessionId·requestId(UUID)를 그대로 쓰기 위한 시도 기록. 성공하거나 입력·세션·방식이 달라지면 새 키를 만든다
  const attempt = useRef<{ message: string; sessionId: number; mode?: "repair"; requestId: string; reviewContext: ReviewContext } | null>(null);
  // 오늘 이미 대화한 뒤 대화창을 다시 열었을 때의 첫 인사(3턴을 다 나눴으면 재회 한마디). 새 답장이 오면 거두고 그 답장을 말한다.
  // 서버에는 인사(en·ko)만 맥락으로 보낸다(서버는 아는 인사만 쓴다)
  const [revisit, setRevisit] = useState<Revisit | null>(null);
  const followRevisit = (key: string, en: string, ko: string | null) =>
    setRevisit((current) => current && { en: current.en, ko: current.ko, after: { key, en, ko } });
  // 이번 답장에서 받은 답례·가까워진 여운은 대화창 말풍선이 아니라 토스트로만 알린다(숫자 없음). 시트는 별도 창이라 시트 안의 호스트가 그린다.
  const announce = (celebration: NpcCelebration | null) => {
    const message = npcCelebrationToast(celebration);
    if (message) showToast(message, "success", npcCelebrationToastDuration(celebration));
  };
  // 이번 답장에서 이웃이 먼저 건넨 실제 아이템의 수령 안내 한 줄(이웃의 대사 아래). 다음 전송 때 비운다.
  const [receivedGift, setReceivedGift] = useState<NpcNeighborGift | null>(null);
  const [readingGift, setReadingGift] = useState(false);
  const handoffPlayed = useRef(false);
  const [activeHint, setActiveHint] = useState<string | null>(null);
  // 대화창·대화 내역의 추천 표현 저장은 토스트로도 알린다(시트 안의 ToastHost가 그린다)
  const saves = useNpcSavedExpressions(userId, "NPC_MISSION", { notify: true });
  const repairOnly = repairVisit && isNpcRepairOnly(session);
  // 사과 전용 재방문은 일반 대화가 끝났어도(작별·하루 한도) 입력을 연다
  const atLimit = !repairOnly && (limited || isNpcConversationFinished(session));
  const moodNegative = isNpcMoodNegative(session);
  const apologyHints = moodNegative ? npcApologyHints(session) : [];
  const repairOpening = repairOnly ? npcReconciliationOpening(session) : null;
  const turnIndex = session?.userTurnCount ?? session?.turns.filter(turn => turn.speaker === "USER").length;
  const shownPhrases = useMemo(() => new Set<string>(), [session?.sessionId, turnIndex]);
  function rememberPhrases(phrases: readonly string[]) {
    for (const phrase of phrases) shownPhrases.add(normalizeExpressionKey(phrase));
  }
  // 턴이 바뀌면 열어 둔 표현 힌트 뜻 말풍선을 닫는다(라룹이 찬스의 펼침·입력은 useNpcLaroopChance가 함께 접는다)
  useLayoutEffect(() => {
    setActiveHint(null);
  }, [session?.sessionId, turnIndex]);

  // 선물을 건넨 직후에는 평소 대화로 돌아와 이웃의 감사 대사를 말한다(다른 화면으로 가면 사라진다)
  const giftFlow = useNpcGiftFlow({
    npcId, userId, request, gift, setSession, onCleared, onGiftHandoff, onReaction,
    onSpoke: (line: NpcGiftReply) => {
      followRevisit(`gift-reply:${line.seq}`, line.en, line.ko);
      setNotice("");
      setMode("talk");
    }
  });
  const { giftReply, clearReply: clearGiftReply } = giftFlow;

  const title = session ? session.npcName : NPC_DIALOGUE_TITLES[npcId];
  const turns = session?.turns ?? [];
  const latestIndex = turns.map((turn) => turn.speaker).lastIndexOf("NPC");
  const latestNpc = latestIndex >= 0 ? turns[latestIndex] : null;
  const lastMine = latestIndex > 0 && turns[latestIndex - 1].speaker === "USER" ? turns[latestIndex - 1] : null;
  // 한 글자씩 치는 대사는 NPC의 최신 대사뿐이다. 다른 때(손님·불러오기·오류·답장 기다림)는 바로 선택지를 보인다
  const talking = mode === "talk";
  const gifted = mode === "talk" && giftReply !== null;
  const giftPage = mode === "talk" && readingGift && receivedGift ? receivedGift : null;
  const special = gifted || Boolean(giftPage);
  const spoken: NpcSpokenLine | null = gifted && giftReply ? { key: `gift-reply:${giftReply.seq}`, en: giftReply.en, ko: giftReply.ko }
    : giftPage ? { key: "received-gift:" + latestNpc?.turnNo, en: giftPage.messageEn || "For you.", ko: giftPage.messageKo || null }
    : repairOpening ? { key: `repair:${session?.sessionId}`, en: repairOpening.en, ko: repairOpening.ko }
    : revisit ? revisit.after ?? { key: "revisit", en: revisit.en, ko: revisit.ko }
    : latestNpc ? { key: `npc:${latestNpc.turnNo}`, en: latestNpc.messageEn, ko: latestNpc.translationKo } : null;
  const typing = userId !== null && talking && !pending && spoken !== null;
  // 긴 대사는 한 화면에 잘리지 않는 페이지로 나눠 한 페이지씩 친다(다 나오면 누를 때마다 다음 페이지). 선택지는 마지막 페이지가 다 나온 뒤 뜬다
  const pager = useDialoguePages(typing ? spoken.key : "static", spoken?.en ?? "", spoken?.ko);
  const revealed = !typing || pager.allDone;
  const offerHandoff = mode === "talk" && !!receivedGift && !readingGift && revealed;
  function openGiftPage() {
    if (handoffPlayed.current) return;
    handoffPlayed.current = true;
    setReadingGift(true);
    onGiftHandoff?.("npc-to-player");
    onReaction("Surprised");
  }
  const talkKoKey = `${pager.pageKey}:${spoken?.key ?? ""}`;
  const talkKo = userId !== null && talking && !pending && session && spoken ? pager.page.ko?.trim() || null : null;
  const talkKoOpen = talkKo !== null && koKey === talkKoKey;
  // 화면(대화·답장 쓰기·내역)을 바꾸면 번역은 다시 닫힌다
  useEffect(() => {
    setKoKey(null);
    setQuoteKoKey(null);
    setActiveHint(null);
  }, [mode]);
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
  // 타깃·추천 표현은 답장 칸 위 가로 줄 하나로 모은다(겹치는 것은 한 번만).
  // 직전 NPC 턴의 추천 표현을 맨 앞에 두고, 이미 쓴 표현은 추천·저장 표현 모두에서 뺀다.
  // 매 렌더에서 session으로 새로 계산하므로 턴이 바뀌면 힌트도 바로 바뀐다
  const practicedKeys = new Set(turns.map((turn) => turn.practicedExpression?.trim()).filter((value): value is string => Boolean(value))
    .map(normalizeExpressionKey));
  const latestSuggested = latestNpc?.suggestedExpression?.expression ?? "";
  // 재방문 인사에 답할 때는 지난 대사의 추천 표현을 거두고 세션 목표 표현만 남긴다
  const phraseHints = revisit ? [] : [latestSuggested, ...(session?.suggestedPhrases ?? [])];
  // 서버는 일반 방문의 마이너스 기분에서도 사과 힌트를 suggestedPhrases에 함께 싣는다. 사과 힌트는 접힌 토글로만 보이도록 일반 레일에서 뺀다
  const apologyKeys = new Set(apologyHints.map((hint) => normalizeExpressionKey(hint.phraseEn)));
  const hints = session ? npcExpressionHints({ ...session, suggestedPhrases: phraseHints }, true).filter((hint) => {
    const key = normalizeExpressionKey(hint);
    return !practicedKeys.has(key) && !apologyKeys.has(key);
  }) : [];
  const showHints = !pending && !atLimit && hints.length > 0;

  const load = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    setError("");
    try {
      const latest = await getTodayNpcMission(npcId, visitRef.current);
      if (id === request.current) {
        // 연 채로 날짜가 바뀌어 다른 세션이 왔다: 어제 대화의 한도·선물 대사·재시도 키를 내려놓고 새 세션의 처음처럼 본다
        if (loadedSession.current !== null && loadedSession.current !== latest.sessionId) {
          greeted.current = false;
          attempt.current = null;
          setLimited(false);
          clearGiftReply();
          setReceivedGift(null);
          setReadingGift(false);
        }
        loadedSession.current = latest.sessionId;
        setSession(latest);
        // 처음 불러온 대화에 내 답장이 이미 있으면(오늘 이야기를 나눈 뒤 다시 말을 건 것) 지난 말풍선·답장을 되풀이하지 않고 새 인사로 시작한다.
        // 3턴을 다 나눈 날에는 묻지 않는 재회 한마디, 아니면 재방문 인사다. 3번째 답장을 방금 받은 때는 다시 불러오지 않아 작별 답장이 그대로 보인다
        // 서운하거나 냉랭할 때는 로컬의 다정한 인사 대신 서버가 현재 기분에 맞춰 준 오프닝을 쓴다(없으면 마지막 대사 그대로).
        // 사과 전용 재방문은 인사 없이 그 오프닝(repairOpening)으로 시작한다
        const repair = isNpcRepairOnly(latest);
        const finished = isNpcConversationFinished(latest);
        const spoke = latest.turns.some((turn) => turn.speaker === "USER");
        // 같은 세션을 다시 불러온 때(409·귀띔 새로고침)는 내 답장 수가 그대로면 띄운 인사를 지키고, 그사이 답장이 늘었으면 거둔다.
        // 답장 수는 그대로인데 기분(relationshipTone)만 바뀌었으면 옛 기분의 인사를 남기지 않고 지금 기분으로 다시 인사한다
        const tone = readRelationshipTone(latest.relationshipTone) ?? null;
        let greeting: { en: string; ko: string | null } | null = null;
        if (repair) setRevisit(null);
        else if (greeted.current && userTurnsOf(latest) !== revisitTurns.current) setRevisit(null);
        else if (!greeted.current || tone !== revisitTone.current) {
          if (!finished && !spoke) greeting = null;
          else if (isNpcMoodNegative(latest)) greeting = npcReconciliationOpening(latest);
          else if (finished) greeting = pickNpcReunionLine(npcId, visitRef.current?.timeOfDay, latest.friendship?.level);
          else greeting = pickNpcRevisitLine(npcId, latest.friendship?.level, undefined, visitRef.current?.location);
          // 다시 인사할 때는 인사 뒤 선물로 남은 마지막 말(after)도 옛 기분의 것이라 함께 거둔다
          setRevisit(greeting);
          revisitTurns.current = userTurnsOf(latest);
          revisitTone.current = tone;
        }
        setRepairVisit(repair);
        greeted.current = true;
        onSession?.(latest);
        if (latest.status === "CLEARED") onCleared?.();
      }
    } catch {
      if (id !== request.current) return;
      setSession(null);
      setMode("talk");
      clearGiftReply();
      setError("대화를 불러오지 못했어요.");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [npcId, clearGiftReply]);

  const laroop = useNpcLaroopChance({ npcId, session, setSession, turnIndex, revisit, atLimit, reload: load });
  const { chance, chanceOpen, setChanceOpen } = laroop;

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
    if (next !== "compose") {
      Keyboard.dismiss();
      setChanceOpen(false);
    }
    // 선물 고르기를 떠나면 늦게 오는 후보 응답은 버리고, 건넨 뒤의 감사 대사는 평소 대화 밖으로 나가면 내려놓는다
    if (next !== "gift") giftFlow.abandonLoad();
    if (next !== "talk") clearGiftReply();
    setMode(next);
  }

  // '선물 건네기': 보관 중인 옷·가구 후보를 불러와 하나 고르고, 한 번 더 확인한 뒤 건넨다
  function startGift() {
    if (giftFlow.isSending()) return;
    clearToast();
    setReceivedGift(null);
    setReadingGift(false);
    clearGiftReply();
    changeMode("gift");
    void giftFlow.loadGift();
  }

  async function send() {
    const message = draft.trim();
    if (!session || !message || loading || atLimit || sending.current) return;
    const id = request.current;
    const repair = repairOnly;
    // 같은 입력을 다시 보낼 때는 같은 sessionId·requestId를 쓴다(서버가 이미 처리한 시도를 다시 처리하지 않는다). 입력·세션·방식이 달라지면 새 키다
    const evidence = createReviewEvidence();
    for (const phrase of shownPhrases) {
      const id = saves.savedIds.get(phrase);
      if (id) evidence.revealExpressions([id]);
    }
    const previous = attempt.current;
    const tryAgain = previous && previous.message === message && previous.sessionId === session.sessionId && previous.mode === (repair ? "repair" : undefined)
      ? previous : { message, reviewContext: evidence.context(), sessionId: session.sessionId, ...(repair && { mode: "repair" as const }), requestId: newNpcRequestId() };
    attempt.current = tryAgain;
    const quietBefore = moodNegative || repair;
    sending.current = true;
    Keyboard.dismiss();
    // 보내면 대화로 돌아가 내 답장과 NPC가 답을 고르는 모습을 보인다
    setMode("talk");
    setPending(message);
    setError("");
    setNotice("");
    clearToast();
    setReceivedGift(null);
    setReadingGift(false);
    try {
      const response = await reply(npcId, message, {
        sessionId: tryAgain.sessionId, requestId: tryAgain.requestId, reviewContext: tryAgain.reviewContext,
        ...(tryAgain.mode && { mode: tryAgain.mode }),
        ...(revisit && !repair && { revisit: { en: revisit.en, ko: revisit.ko } })
      });
      if (id !== request.current) return;
      attempt.current = null;
      setPending("");
      setSession(response.session);
      setRevisit(null);
      // 사과 전용 방문은 한 입력·한 응답으로 끝난다. 이웃의 대답을 읽은 뒤에는 작별(대화 내역·잘 가!)로 닫고, 다시 말을 걸면 새 방문이 열린다
      if (repair) setRepairVisit(false);
      if (response.session.status === "CLEARED") onCleared?.();
      // 서운함·냉랭함이나 화해 턴에는 기본·실전·연작 보상이 없다. 낙관적 보상 연출 없이 짧은 Talk만 한다.
      // 답례·가까워진 여운은 이번 답장에서 새로 있었을 때만 한 줄로 비춘다. 다음 전송 때 비운다.
      const quiet = quietBefore || isNpcMoodNegative(response.session);
      if (!quiet) announce(buildNpcCelebration(response));
      setReceivedGift(response.neighborGift ?? null);
      handoffPlayed.current = false;
      onReaction(!quiet && !response.neighborGift && isNpcCelebrationReaction(response) ? "Surprised" : "Talk");
    } catch (cause) {
      if (id !== request.current) return;
      setPending("");
      if (cause instanceof ApiError && cause.status === 409 && cause.code !== "ACCOUNT_CHANGED") {
        // 날짜가 넘어감·기분 변화·다른 기기 답장 등 사유가 여럿이라 서버의 안내를 먼저 보인다
        setNotice(npcServerMessage(cause, "대화가 바뀌었어요. 최신 대화를 확인해 주세요."));
        await load();
      } else if (cause instanceof ApiError && cause.status === 429 && !repair) {
        // 서버가 오늘 대화를 다 나눴다고 알리면 오류 대신 대화 마무리(대화 내역 · 잘 가!)로 부드럽게 넘어간다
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
  // 오늘 대화를 다 나눈 뒤의 작별 선택지(답장 쓰기 없이 대화 내역과 인사로 닫기만)
  const farewell: DialogueChoice = { label: "잘 가!", onPress: onClose, primary: true, accessibilityHint: "대화를 닫아요" };
  let choices: DialogueChoice[] = [];
  if (userId === null) {
    choices = [{ label: "로그인하기", onPress: login, primary: true }, { label: "닫기", onPress: onClose }];
  } else if (mode === "history") {
    choices = atLimit || !session ? [{ label: "돌아가기", onPress: () => changeMode("talk"), primary: true }]
      : [write, { label: "돌아가기", onPress: () => changeMode("talk") }];
  } else if (talking && !pending) {
    if (session) {
      // 우정 Lv.2 전에는 선물 선택지를 아예 숨긴다(잠금 표시·안내 없음). 오늘 이미 건넸어도 권하지 않는다
      // 사과 전용 재방문은 사과 입력과 힌트가 먼저라 선물을 권하지 않는다
      const giftChoice: DialogueChoice[] = !repairOnly && canOfferGift(session) ? [{ label: "선물 건네기", onPress: startGift }] : [];
      // 3턴을 다 나눠 작별한 뒤에는 답장 쓰기를 숨긴다. 오늘 아직 건네지 않은 선물은 계속 건넬 수 있다(2026-12-11 M3-a-B)
      choices = atLimit
        ? [...giftChoice, { label: "대화 내역", onPress: () => changeMode("history") }, farewell]
        : [write, ...giftChoice, { label: "대화 내역", onPress: () => changeMode("history") }, stop];
    } else if (error) {
      choices = [{ label: "다시 불러오기", onPress: () => void load(), primary: true }, { label: "닫기", onPress: onClose }];
    }
  }
  const showChoices = choices.length > 0 && revealed && !offerHandoff && !(mode === "compose");

  const dockBottom = keyboardOpen ? space.sm : insets.bottom + space.sm;
  const tallDock = { maxHeight: tallDockMaxHeight(windowHeight) };
  const dockStyle = mode === "compose" ? (keyboardOpen ? styles.dockExpanded : tallDock)
    : mode === "history" || mode === "gift" ? tallDock : styles.dock;
  const speechPress = offerHandoff ? openGiftPage : typing ? pager.onPress : undefined;
  // 다 보인 뒤에는 대사 칸을 버튼 하나로 묶지 않는다(단어를 따로 누르고, '다음 대사'는 ▼가 읽는다)
  const speechPressLabel = typing && !pager.reveal.done ? pager.pressLabel : undefined;

  // '표현 힌트': 접어 두고 열어서 참고만 한다. 눌러도 입력칸에 들어가거나 전송되지 않는다(영어는 직접 쓴다).
  // 사과 힌트와 일반 표현이 함께 있으면 한 토글·한 레일에 사과 힌트부터 둔다(apologyKeys로 겹침은 이미 뺐다). 접으면 열어 둔 뜻 말풍선도 닫는다
  const apologyPhrases = apologyHints.map((hint) => hint.phraseEn);
  const hintSlot = (testID: string, phrases: string[], savedTargets?: string[]): ComposeHintSlot | null => phrases.length > 0 ? {
    testID,
    onExpand: () => rememberPhrases(phrases),
    onCollapse: () => setActiveHint(null),
    rail: (
      <NpcExpressionHintRail hints={phrases} savedTargets={savedTargets} activeHint={activeHint} onActiveHintChange={setActiveHint} meanings={{
        ...(session ? npcExpressionMeanings(session) : {}),
        ...Object.fromEntries(apologyHints.filter((hint) => hint.meaningKo).map((hint) => [normalizeExpressionKey(hint.phraseEn), hint.meaningKo]))
      }} />
    )
  } : null;
  const apologySlot = !pending ? hintSlot("npc-apology-hints", apologyPhrases) : null;
  // 대화 화면에서는 머리 칩과 레일을 한 덩어리 토글로, 답장 쓰기에서는 칩은 툴바에·레일은 입력 칸 위에 나눠 둔다
  const apologyHintToggle = apologySlot ? (
    <ExpressionHintToggle testID={apologySlot.testID} onExpand={apologySlot.onExpand} onCollapse={apologySlot.onCollapse}>
      {apologySlot.rail}
    </ExpressionHintToggle>
  ) : null;
  const composeHints = showHints && !repairOnly ? hints : [];
  const composeHintSlot = composeHints.length > 0
    ? hintSlot("npc-compose-hints", [...apologyPhrases, ...composeHints],
      session?.targetExpressions?.filter((target) => !apologyKeys.has(normalizeExpressionKey(target))))
    : !atLimit ? apologySlot : null;

  // 답장 쓰기에서 참고로 보이는 이웃의 말: 대화창에서 방금 한 말(재방문 중이면 재방문 인사, 아니면 가장 최근 NPC 대사)
  const quote: NpcSpokenLine | null = repairOpening ? { key: `repair:${session?.sessionId}`, en: repairOpening.en, ko: repairOpening.ko }
    : revisit ? revisit.after ?? { key: "revisit", en: revisit.en, ko: revisit.ko }
    : latestNpc ? { key: String(latestNpc.turnNo), en: latestNpc.messageEn, ko: latestNpc.translationKo } : null;
  // 단어 풀이 카드: 페이지를 넘기거나 화면이 바뀌거나 새 대사가 오면 닫힌다. 라룹이 귀띔 카드와는 하나만 연다
  const wordLookup = useNpcWordLookup(JSON.stringify([mode, session?.sessionId ?? null,
    mode === "talk" ? [pager.pageKey, spoken?.en] : quote?.en]));
  const wordOpen = wordLookup.lookup !== null;
  const selectedWord = wordLookup.lookup?.request.word ?? null;
  function openWord(word: string, sentenceEn: string, sentenceKo: string | null) {
    Keyboard.dismiss();
    setActiveHint(null);
    laroop.setChanceOpen(false);
    wordLookup.open({ word, sentenceEn, sentenceKo });
  }
  // 라룹이 찬스를 열 때는 영어 키보드를 내려 상단 카드 전체가 먼저 보이게 한다(한국어 칸을 누르면 다시 올라온다)
  function toggleChance() {
    setActiveHint(null);
    wordLookup.close();
    if (!chanceOpen) Keyboard.dismiss();
    setChanceOpen(!chanceOpen);
  }
  // 풀이에서 뜻을 본 표현은 다음 답장의 복습 근거에 '보았다'로 남긴다
  const lookedUp = wordLookup.lookup?.result?.expression;
  useEffect(() => {
    if (lookedUp) shownPhrases.add(normalizeExpressionKey(lookedUp));
  }, [shownPhrases, lookedUp]);

  const talkContent = (
    <NpcTalkView userId={userId} session={session} loading={loading} notice={notice} error={error} pending={pending}
      reduceMotion={reduceMotion} spoken={spoken} special={special} greeting={Boolean(revisit || repairOpening)}
      lastMine={lastMine} latestNpc={latestNpc} revealed={revealed} atLimit={atLimit} pager={pager} speechKey={talkKoKey}
      onSpeechPress={speechPress} speechPressLabel={speechPressLabel} onTypedChar={onTypedChar}
      ko={talkKo} koOpen={talkKoOpen} onToggleKo={() => setKoKey(talkKoOpen ? null : talkKoKey)}
      giftPage={giftPage} saves={saves} apologyHintToggle={apologyHintToggle} onWordPress={openWord} selectedWord={selectedWord}
      onSpeechLayout={(top) => setLayouts((current) => current.speech?.koKey === talkKoKey && current.speech.top === top
        ? current : { ...current, speech: { koKey: talkKoKey, top } })}
      onKoLayout={(top, bottom) => setLayouts((current) => current.ko?.koKey === talkKoKey && current.ko.top === top && current.ko.bottom === bottom
        ? current : { ...current, ko: { koKey: talkKoKey, top, bottom } })}
      onGiftLayout={(top) => measureCard("gift", top)} onSuggestionLayout={(top) => measureCard("suggestion", top)} />
  );

  const content = mode === "gift" ? (
    <NpcGiftView npcName={session?.npcName ?? title} step={giftFlow.giftStep} busy={giftFlow.giftBusy} error={giftFlow.giftError}
      windowHeight={windowHeight} bottomInset={insets.bottom} onBack={() => changeMode("talk")}
      onReload={() => void giftFlow.loadGift()} onPick={giftFlow.pick} onRepick={giftFlow.repick} onConfirm={() => void giftFlow.confirmGift()} />
  ) : mode === "compose" && !atLimit && session ? (
    <NpcComposeView session={session} quote={quote} quoteKoKey={quoteKoKey} onToggleQuoteKo={setQuoteKoKey}
      windowHeight={windowHeight} bottomInset={insets.bottom} keyboardOpen={keyboardOpen}
      draft={draft} onDraft={setDraft} pending={pending} loading={loading} atLimit={atLimit} error={error}
      hints={composeHintSlot} closeHint={() => setActiveHint(null)}
      chance={chance} chanceOpen={chanceOpen} onToggleChance={toggleChance}
      onWordPress={openWord} selectedWord={selectedWord} wordCardOpen={wordOpen}
      onBack={() => changeMode("talk")} onSend={() => void send()} />
  ) : mode === "history" && session ? (
    <NpcHistoryView session={session} saves={saves} pending={pending} windowHeight={windowHeight} bottomInset={insets.bottom}
      onRevealPhrases={rememberPhrases} />
  ) : talkContent;

  // 라룹이 귀띔 카드는 답장 쓰기에서 찬스를 연 동안만 대화창 위(3D 화면 자리)에 따로 띄운다
  const laroopOpen = mode === "compose" && !atLimit && !!session && chanceOpen;

  // 대화를 다 나눈 뒤에는 답장 쓰기로 들어가지 않는다(429로 막힌 때도 대화로 돌아온다)
  // 쓰던 답장이 있는 답장 쓰기에서는 빈 곳을 잘못 눌러도 닫지 않고 키보드만 내린다(닫기는 돌아가기 → 그만 말하기)
  const keepOpen = mode === "compose" && draft.trim().length > 0;
  // 지금 그려지는 카드만 첫 화면 끊는 자리로 넘긴다(감춘 카드의 지난 자리는 쓰지 않는다)
  const showCards = mode === "talk" && !pending && !special && !revisit && !repairOpening && revealed;
  useEffect(() => {
    const visible: string[] = [];
    if (showCards && latestSuggested) visible.push(latestSuggested);
    if (mode === "history") {
      for (const turn of turns) if (turn.speaker === "NPC" && turn.suggestedExpression) visible.push(turn.suggestedExpression.expression);
    }
    if (mode === "compose" && !atLimit) {
      if (chanceOpen && chance) visible.push(...chance.frames.map(chip => chip.phrase), ...chance.phrases.map(chip => chip.phrase));
    }
    for (const phrase of visible) shownPhrases.add(normalizeExpressionKey(phrase));
  }, [shownPhrases, showCards, latestSuggested, mode, turns, atLimit, chanceOpen, chance]);
  const peekGuards = [
    giftPage ? layouts.gift : undefined,
    showCards && latestNpc?.suggestedExpression ? layouts.suggestion : undefined
  ].filter((top): top is number => top !== undefined);
  const revealKo = talkKoOpen && layouts.speech?.koKey === talkKoKey && layouts.ko?.koKey === talkKoKey
    ? { top: layouts.speech.top + layouts.ko.top, bottom: layouts.speech.top + layouts.ko.bottom } : null;
  return (
    <View accessibilityViewIsModal style={styles.modal}>
      {/* 라룹이 카드는 화면 위쪽까지 올라오므로 오른쪽 위에 걸친 얼굴이 상태 표시줄에 닿지 않게 여백을 더 둔다 */}
      <KeyboardFrame style={[styles.root, { paddingTop: insets.top + (laroopOpen ? space.xs : 0) }]}>
        {/* 위쪽은 어둡게 덮지 않는다: 대화 카메라가 비추는 두 사람이 밝게 보인다. 빈 곳을 누르면 닫힌다 */}
        <Pressable accessibilityRole="button" accessibilityLabel="대화 닫기" accessible={!keepOpen}
          onPress={keepOpen ? () => Keyboard.dismiss() : onClose} style={styles.backdrop} />
        <View pointerEvents="box-none" style={styles.stack}>
          {/* 단어 풀이를 보는 동안에는 선택지가 카드를 덮지 않게 잠깐 감춘다 */}
          {showChoices && !wordOpen ? <DialogueChoiceBubble choices={choices} reduceMotion={reduceMotion} /> : null}
          {laroopOpen ? (
            <View pointerEvents="box-none" style={styles.laroopSlot}>
              <NpcLaroopPanel chance={chance} idea={laroop.idea} busy={laroop.chanceBusy} error={laroop.chanceError}
                onIdea={(value) => { setActiveHint(null); laroop.setIdea(value); }} onIdeaFocus={() => setActiveHint(null)}
                request={() => void laroop.askLaroop()} onClose={() => { setActiveHint(null); setChanceOpen(false); }} />
            </View>
          ) : null}
          {wordLookup.lookup ? (
            <View pointerEvents="box-none" style={styles.wordSlot}>
              <NpcWordLookupCard lookup={wordLookup.lookup} saves={saves} canSave={userId !== null}
                onRetry={wordLookup.retry} onClose={wordLookup.close} />
            </View>
          ) : null}
          <NpcDialogueBox testID="npc-mission-dialog" npc={npcId} title={title} modal={false}
            dockStyle={[dockStyle, { paddingBottom: dockBottom }, (laroopOpen || wordOpen) && styles.dockFixed]} reserveBottom={dockBottom}
            choiceRoom={!wordOpen}
            scrollable={talking} scrollHeightRatio={TALK_SCROLL_RATIO} scrollKey={pager.pageKey} bodyStyle={keyboardOpen ? styles.expanded : undefined}
            onPress={speechPress}
            indicator={offerHandoff || (talking && typing && pager.hasNext)}
            showMoreBelow
            peekGuards={peekGuards} reveal={revealKo}
            style={[styles.sheet, keyboardOpen && styles.expanded]}>
            {content}
          </NpcDialogueBox>
        </View>
      </KeyboardFrame>
      {/* 같은 모달 창에서 화면 읽기에 알리고, 키보드 틀의 안전 여백 밖에서 상단 위치를 잡는다 */}
      <ToastHost inModal placement="top" />
    </View>
  );
}
