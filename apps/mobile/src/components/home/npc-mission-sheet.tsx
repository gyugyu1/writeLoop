import { router } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import SheetModal from "@/components/sheet-modal";
import { ToastHost, clearToast, showToast } from "@/components/toast";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppTextInput from "@/components/app-text-input";
import { KeyboardFrame } from "@/components/keyboard-frame";
import { useKeyboardOpen, useReduceMotion } from "@/components/loop-card/card-motion";
import PillButton from "@/components/loop-card/pill-button";
import SendIconButton from "@/components/loop-card/send-icon-button";
import { DialogueChoiceBubble, type DialogueChoice } from "@/components/dialogue/dialogue-choice-bubble";
import { TypewriterText } from "@/components/dialogue/typewriter";
import { useDialoguePages } from "@/components/dialogue/use-dialogue-pages";
import { NpcDialogueBox } from "@/components/npc-dialogue-box";
import { TranslationChip, TranslationText } from "@/components/translation-toggle";
import { ExpressionHintToggle } from "@/components/expression-hint-toggle";
import { NpcExpressionHintRail, NpcExpressionHints, NpcMissionConversation, NpcSuggestionCard, NpcTurnFeedback, npcExpressionHints, npcExpressionMeanings } from "@/components/npc-mission-conversation";
import { NpcComposeHead } from "./npc-compose-head";
import { NpcLaroopPanel } from "./npc-laroop-panel";
import { createReviewEvidence } from "@/lib/expression-review";
import { useNpcSavedExpressions } from "./use-npc-saved-expressions";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import { ApiError, getNpcGiftCandidates, getTodayNpcMission, replyNpcMission, requestNpcLaroopChance, submitNpcGift, submitNpcSmalltalk, type NpcReplyAttempt } from "@/lib/api";
import {
  isNpcMoodNegative, isNpcRepairOnly, newNpcRequestId, npcApologyHints, npcReconciliationOpening, readGiftDecline, readRelationshipTone
} from "@/lib/npc-mood";
import { refreshNpcRelationships } from "@/lib/refresh-npc-relationships";
import type { LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import { NpcGiftCard } from "@/components/npc-gift-card";
import type { GiftHandoffDirection } from "@/lib/lobby3d/gift-handoff";
import { buildLoginHref } from "@/lib/login-redirect";
import { cancelNpcVoice, isEmphasizedChar, playNpcCharBlip, preloadNpcVoice } from "@/lib/audio/npc-voice";
import { NPC_DIALOGUE_TITLES, type DialogueNpcId, type NpcReaction } from "@/lib/npc-dialogue";
import type { NpcVisitContext } from "@/lib/npc-visit-context";
import { pickNpcReunionLine, pickNpcRevisitLine } from "@/lib/npc-revisit-lines";
import {
  buildNpcCelebration, buildNpcGiftCelebration, buildNpcSmalltalkCelebration, isNpcCelebrationReaction, isNpcGiftReaction, isNpcSmalltalkReaction,
  npcCelebrationToast, npcCelebrationToastDuration,
  npcReplyBalance, withParticle, type NpcCelebration
} from "@/lib/npc-friendship";
import type {
  ReviewContext, NpcRevisitGreeting, NpcNeighborGift, NpcGiftCandidate, NpcGiftReplyResponse, NpcMissionReplyResponse, NpcMissionSession, NpcSmalltalkReplyResponse, Wardrobe
} from "@/lib/types";
import { colors, inputFrame, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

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

const MAX_LENGTH = 400;
/** 키보드가 떠 있을 땐 글자 수 줄을 아끼고, 한도에 가까워졌을 때만 보인다 */
const COUNT_SHOWN_FROM = 300;
/**
 * 답장 쓰기·대화 내역 창의 높이 한도(화면 높이 비율). 대화(40%)보다 넉넉히 늘려 답장 쓰는 칸과 '표현 힌트'가 한눈에 보이게 한다.
 * 퍼센트 maxHeight는 안드로이드 Yoga가 안쪽 ScrollView를 납작하게 줄여 칩이 잘리고 스크롤도 안 돼 픽셀로 준다.
 */
export const TALL_DOCK_RATIO = 0.65;
/**
 * 대화(최신 대사) 창의 높이 한도(화면 비율)와, 그 안에서 본문 스크롤 칸이 쓰는 비율.
 * 나 답장 말풍선 + 2줄 대사 + 번역 보기 칩 + 추천 표현이 한꺼번에 붙어도 번역 보기 칩이 잘리지 않을 만큼 두되(40%→48%),
 * 스크롤 칸 비율은 항상 판 한도보다 작아야 판이 스크롤 칸을 줄여 자르지 않는다
 */
export const TALK_DOCK_MAX = "48%";
export const TALK_SCROLL_RATIO = 0.44;
/** 답장 쓰기 창에서 가운데 스크롤 칸 밖 고정 부분(이름표 걸침·판 여백·테두리·[돌아가기] 머리·입력 바·글자 수·간격)의 높이 */
const COMPOSE_CHROME = 210;
/** 선물 고르기 창에서 가운데 스크롤 칸 밖 고정 부분(이름표 걸침·판 여백·테두리·[돌아가기] 머리)의 높이 */
const GIFT_CHROME = 130;
/** 대화 내역 창에서 스크롤 칸 밖 고정 부분(바깥 칸 위 걸침·이름표 걸침·판 여백·테두리·아래 여백)의 높이 */
const HISTORY_CHROME = 100;
/** 답장 쓰기 가운데 스크롤 칸 최소 높이(대사 한 줄과 번역 보기 칩) */
const COMPOSE_SCROLL_MIN = 96;

/** 답장 쓰기·대화 내역 창의 픽셀 높이 한도 */
export function tallDockMaxHeight(windowHeight: number): number {
  return Math.round(windowHeight * TALL_DOCK_RATIO);
}

/** 답장 쓰기 가운데 스크롤 칸의 픽셀 높이 한도. 창 한도에서 고정 부분과 아래 안전 영역을 뺀다 */
export function composeScrollMaxHeight(windowHeight: number, bottomInset: number): number {
  return Math.max(COMPOSE_SCROLL_MIN, tallDockMaxHeight(windowHeight) - COMPOSE_CHROME - bottomInset);
}

/** 대화 내역 스크롤 칸의 픽셀 높이 한도. 확정 높이가 없으면 안드로이드에서 내용 높이와 같아져 스크롤이 안 된다 */
export function historyScrollMaxHeight(windowHeight: number, bottomInset: number): number {
  return Math.max(COMPOSE_SCROLL_MIN, tallDockMaxHeight(windowHeight) - HISTORY_CHROME - bottomInset);
}

/** 대화창의 '나' 말풍선이 차지하는 최대 줄 수: 이웃의 영어 답장이 첫 화면에 바로 보이게 내 말은 짧게 접어 둔다(전문은 대화 내역에 있다) */
const MINE_MAX_LINES = 2;
/** 답장 쓰기 이웃 대사 칸의 최소 높이: 이름 줄 아래로 영어 세 줄이 잘리지 않는다 */
const COMPOSE_QUOTE_MIN = 124;
/** 대사 칸 위에 고정한 이름 줄. 번역 보기 칩이 있으면 위 여백 + 칩 32, 없으면 위 여백 + 이름 글자 */
export const COMPOSE_QUOTE_HEAD = 40;
const COMPOSE_QUOTE_NAME = 28;

/**
 * 답장 쓰기에서 이웃의 질문 칸(고정한 이름·번역 칩 줄 + 질문·번역 스크롤)이 차지할 수 있는 높이. 긴 질문은 칸 안에서 스크롤해 읽고,
 * 번역 보기 칩과 그 아래 표현 힌트는 늘 스크롤 밖에서 온전히 보인다. 키보드가 떠 있으면 남는 자리가 적어 더 작게 잡는다.
 */
export function composeQuoteMaxHeight(windowHeight: number, bottomInset: number, keyboardOpen: boolean): number {
  if (keyboardOpen) return Math.max(COMPOSE_QUOTE_MIN, Math.round(windowHeight * 0.16));
  return Math.max(COMPOSE_QUOTE_MIN, Math.round(composeScrollMaxHeight(windowHeight, bottomInset) * 0.5));
}

/** 라룹이 찬스를 펼친 동안 답장 쓰기 위에 남기는 이웃 질문 두 줄(이름 줄 + 본문 두 줄 + 여백)의 높이 */
const COMPOSE_BRIEF_QUOTE = 20 + 24 * 2 + 12;

/** 409 같은 오류에서 서버가 준 안내가 있으면 그것을, 없으면 앱의 안내를 쓴다(고정 문구가 실제 사유와 어긋나지 않게) */
export function npcServerMessage(cause: unknown, fallback: string): string {
  const message = cause instanceof ApiError ? cause.body?.message : undefined;
  return typeof message === "string" && message.trim() ? message.trim() : fallback;
}

/** 오늘 내가 보낸 답장 수(서버가 준 userTurnCount, 옛 응답이면 USER 턴 수) */
function userTurnsOf(session: NpcMissionSession): number {
  return session.userTurnCount ?? session.turns.filter((turn) => turn.speaker === "USER").length;
}

/** 하루에 한 이웃과 나누는 내 답장 수(서버가 maxUserTurns를 주지 않는 옛 응답의 기본값) */
export const DEFAULT_MAX_USER_TURNS = 3;

/**
 * 서버의 작별 신호 또는 오늘의 답장 수로 대화 종료를 판별한다.
 * 서버가 준 userTurnCount·maxUserTurns를 먼저 쓰고, 옛 응답에서는 USER 턴 수와 기본 3턴으로 판단한다.
 */
export function isNpcConversationFinished(session: NpcMissionSession | null): boolean {
  if (!session) return false;
  const used = session.userTurnCount ?? session.turns.filter((turn) => turn.speaker === "USER").length;
  return session.conversationEnded === true || used >= Math.min(4, session.maxUserTurns ?? DEFAULT_MAX_USER_TURNS);
}

/** 이웃에게 선물을 건넬 수 있게 되는 우정 레벨 */
const GIFT_MIN_FRIENDSHIP_LEVEL = 2;

/** 오늘 선물을 건넬 수 있는지: 우정 Lv.2 이상(우정 정보가 없으면 아직 아님)이고 오늘 건네지 않았을 때(옛 서버 응답처럼 필드가 없으면 건넬 수 있는 것으로 본다) */
function canOfferGift(session: NpcMissionSession): boolean {
  return (session.friendship?.level ?? 0) >= GIFT_MIN_FRIENDSHIP_LEVEL && session.giftGivenToday !== true;
}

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

  // 스몰톡 반응도 같은 계정의 홈에만 잔액을 조용히 전달한다(시트를 닫은 뒤에 끝나도 적립은 서버에서 이미 됐다).
  async function smalltalk(id: DialogueNpcId, choiceKey: string) {
    const generation = account.current;
    const response = await submitNpcSmalltalk(id, choiceKey);
    if (generation === account.current) {
      onSession?.(response.session);
      if (typeof response.balance === "number") onBalance(response.balance);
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
        onClose={onClose} onGiftHandoff={onGiftHandoff} reply={reply} smalltalk={smalltalk} gift={gift} onReaction={onReaction} onCleared={onCleared} onSession={onSession} visit={visit} />
    </SheetModal>
  );
}

type ContentProps = Pick<Props, "userId" | "onClose" | "onReaction" | "onCleared" | "onSession" | "onGiftHandoff" | "visit"> & {
  npcId: DialogueNpcId;
  draft: string;
  setDraft: (value: string) => void;
  reply: (id: DialogueNpcId, message: string, attempt: NpcReplyAttempt) => Promise<NpcMissionReplyResponse>;
  smalltalk: (id: DialogueNpcId, choiceKey: string) => Promise<NpcSmalltalkReplyResponse>;
  gift: (id: DialogueNpcId, item: NpcGiftCandidate) => Promise<NpcGiftReplyResponse>;
};

/** 대화(최신 대사와 선택지) · 답장 쓰기 · 대화 내역 · 가벼운 수다(스몰톡 질문과 이웃의 반응) · 선물 건네기(보관 중인 옷·가구 고르기) */
type Mode = "talk" | "compose" | "history" | "smalltalk" | "gift";

/** 선물 고르기 단계: 불러오는 중 · 불러오지 못함 · 건넬 것이 없음 · 오늘 이미 건넴 · 목록에서 고르기 · 건넬지 한 번 더 확인 */
type GiftStep =
  | { step: "loading" }
  | { step: "error" }
  | { step: "empty" }
  | { step: "given" }
  | { step: "list"; candidates: NpcGiftCandidate[] }
  | { step: "confirm"; candidates: NpcGiftCandidate[]; pick: NpcGiftCandidate };

const GIFT_KIND_LABEL: Record<NpcGiftCandidate["kind"], string> = { wearable: "옷", furniture: "가구" };

function MissionSheetContent({ npcId, userId, draft, setDraft, onClose, reply, smalltalk, gift, onReaction, onGiftHandoff, onCleared, onSession, visit }: ContentProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const keyboardOpen = useKeyboardOpen();
  const reduceMotion = useReduceMotion();
  // 말을 건 때의 상황은 대화를 처음 불러올 때만 쓴다(값이 바뀌어도 다시 불러오지 않는다)
  const visitRef = useRef(visit);
  visitRef.current = visit;
  const historyScroll = useRef<ScrollView>(null);
  // 대화 내역을 열 때 한 번만 최신 말(끝)로 내린다. 그 뒤 번역 펼치기로 크기가 바뀌어도 읽던 자리를 지킨다
  const historyAtEnd = useRef(false);
  const request = useRef(0);
  const sending = useRef(false);
  const chatSending = useRef(false);
  const giftSending = useRef(false);
  const giftLoad = useRef(0);
  const giftSeq = useRef(0);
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
  const quoteScroll = useRef<ScrollView>(null);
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
  // 스몰톡: 고른 뒤 이웃이 돌려준 반응 대사(없으면 질문을 말하는 중), 전송 중, 오류 안내
  const [chatReply, setChatReply] = useState<{ en: string; ko: string } | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState("");
  // 선물: 고르는 단계, 건네는 중, 오류 안내, 건넨 뒤 이웃이 돌려준 감사 대사(대화로 돌아와 그 대사를 말한다)
  const [giftStep, setGiftStep] = useState<GiftStep>({ step: "loading" });
  const [giftBusy, setGiftBusy] = useState(false);
  const [giftError, setGiftError] = useState("");
  const [giftReply, setGiftReply] = useState<{ en: string; ko: string; seq: number } | null>(null);
  // 오늘 이미 대화한 뒤 대화창을 다시 열었을 때의 첫 인사(3턴을 다 나눴으면 재회 한마디). 새 답장이 오면 거두고 그 답장을 말한다.
  // after: 인사 뒤 수다·선물로 이웃이 한 마지막 말. 있으면 대화·답장 쓰기는 옛 인사로 되감지 않고 이 말을 보인다.
  // 서버에는 인사(en·ko)만 맥락으로 보낸다(서버는 아는 인사만 쓴다)
  const [revisit, setRevisit] = useState<(NpcRevisitGreeting & { after?: { key: string; en: string; ko: string | null } }) | null>(null);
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
  const saves = useNpcSavedExpressions(userId);
  const repairOnly = repairVisit && isNpcRepairOnly(session);
  // 사과 전용 재방문은 일반 대화가 끝났어도(작별·하루 한도) 입력을 연다
  const atLimit = !repairOnly && (limited || isNpcConversationFinished(session));
  const moodNegative = isNpcMoodNegative(session);
  const apologyHints = moodNegative ? npcApologyHints(session) : [];
  const repairOpening = repairOnly ? npcReconciliationOpening(session) : null;
  const [chanceOpen, setChanceOpen] = useState(false);
  const [idea, setIdea] = useState("");
  const [chanceBusy, setChanceBusy] = useState(false);
  const [chanceError, setChanceError] = useState("");
  const chanceRequest = useRef(0);
  const chanceSending = useRef(false);
  const turnIndex = session?.userTurnCount ?? session?.turns.filter(turn => turn.speaker === "USER").length;
  const shownPhrases = useMemo(() => new Set<string>(), [session?.sessionId, turnIndex]);
  function rememberPhrases(phrases: readonly string[]) {
    for (const phrase of phrases) shownPhrases.add(normalizeExpressionKey(phrase));
  }
  // 재방문 인사에 답하는 동안에는 지난 대사로 받아 둔 귀띔을 보이지 않고 새로 받는다
  const saved = session?.laroopChance;
  const chance = saved && saved.turnIndex === turnIndex && (!revisit || saved.revisit) ? saved : null;
  useLayoutEffect(() => {
    setActiveHint(null);
    setChanceOpen(false);
    setIdea("");
    setChanceError("");
    setChanceBusy(false);
    chanceSending.current = false;
    return () => { chanceRequest.current += 1; };
  }, [session?.sessionId, turnIndex]);
  async function askLaroop() {
    if (!session || atLimit || chance || chanceSending.current) return;
    const generation = ++chanceRequest.current;
    chanceSending.current = true;
    setChanceBusy(true);
    setChanceError("");
    try {
      const hint = await (revisit ? requestNpcLaroopChance(npcId, idea, { en: revisit.en, ko: revisit.ko })
        : requestNpcLaroopChance(npcId, idea));
      if (generation !== chanceRequest.current) return;
      if (hint.turnIndex !== turnIndex) {
        await load();
        return;
      }
      setSession(current => current && { ...current, laroopChance: hint });
      Keyboard.dismiss();
    } catch (cause) {
      if (generation !== chanceRequest.current) return;
      if (cause instanceof ApiError && cause.status === 409 && cause.code !== "ACCOUNT_CHANGED") {
        // 대화가 바뀌었다(날짜가 넘어감·다른 기기 답장 등): 서버의 안내를 보이고 최신 대화를 다시 불러온다
        setChanceError(npcServerMessage(cause, "대화가 바뀌었어. 최신 대화를 확인해 봐!"));
        void load();
      } else {
        setChanceError("귀띔을 받지 못했어. 다시 눌러 봐!");
      }
    } finally {
      if (generation === chanceRequest.current) {
        chanceSending.current = false;
        setChanceBusy(false);
      }
    }
  }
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
  // 선물을 건넨 직후에는 평소 대화로 돌아와 이웃의 감사 대사를 말한다(스몰톡 반응처럼 다른 화면으로 가면 사라진다)
  const gifted = mode === "talk" && giftReply !== null;
  const giftPage = mode === "talk" && readingGift && receivedGift;
  const special = chatting || gifted || Boolean(giftPage);
  const spoken: { key: string; en: string; ko: string | null } | null = chatting
    ? (chatReply ? { key: `smalltalk-reply:${chat?.key ?? "x"}`, en: chatReply.en, ko: chatReply.ko }
      : chat ? { key: `smalltalk:${chat.key}`, en: chat.promptEn, ko: chat.promptKo } : null)
    : gifted && giftReply ? { key: `gift-reply:${giftReply.seq}`, en: giftReply.en, ko: giftReply.ko }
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
  // 직전 NPC 턴의 추천 표현은 서버가 추천 목록을 새로 안 내려도 추천 표현 맨 앞에 두고, 내가 이미 쓴 표현(practicedExpression)은 추천에서 뺀다.
  // 매 렌더에서 session으로 새로 계산하므로 턴이 바뀌면 힌트도 바로 바뀐다
  const practicedKeys = new Set(turns.map((turn) => turn.practicedExpression?.trim()).filter((value): value is string => Boolean(value))
    .map(normalizeExpressionKey));
  const latestSuggested = latestNpc?.suggestedExpression?.expression ?? "";
  // 재방문 인사에 답할 때는 지난 대사의 추천 표현을 거두고 세션 목표 표현만 남긴다
  const phraseHints = (revisit ? [] : [latestSuggested, ...(session?.suggestedPhrases ?? [])])
    .filter((phrase) => phrase.trim() && !practicedKeys.has(normalizeExpressionKey(phrase.trim())));
  // 서버는 일반 방문의 마이너스 기분에서도 사과 힌트를 suggestedPhrases에 함께 싣는다. 사과 힌트는 접힌 토글로만 보이도록 일반 레일에서 뺀다
  const apologyKeys = new Set(apologyHints.map((hint) => normalizeExpressionKey(hint.phraseEn)));
  const hints = session ? npcExpressionHints({ ...session, suggestedPhrases: phraseHints }, true)
    .filter((hint) => !apologyKeys.has(normalizeExpressionKey(hint))) : [];
  const showHints = !pending && !atLimit && hints.length > 0;

  const load = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    setError("");
    try {
      const latest = await getTodayNpcMission(npcId, visitRef.current);
      if (id === request.current) {
        // 연 채로 날짜가 바뀌어 다른 세션이 왔다: 어제 대화의 한도·수다·선물 대사·재시도 키를 내려놓고 새 세션의 처음처럼 본다
        if (loadedSession.current !== null && loadedSession.current !== latest.sessionId) {
          greeted.current = false;
          attempt.current = null;
          setLimited(false);
          setChatReply(null);
          setChatError("");
          setGiftReply(null);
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
          // 다시 인사할 때는 인사 뒤 수다·선물로 남은 마지막 말(after)도 옛 기분의 것이라 함께 거둔다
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
      setChatReply(null);
      setChatError("");
      setGiftReply(null);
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
    if (next !== "compose") {
      Keyboard.dismiss();
      setChanceOpen(false);
    }
    if (next === "history") historyAtEnd.current = false;
    // 선물 고르기를 떠나면 늦게 오는 후보 응답은 버리고, 건넨 뒤의 감사 대사는 평소 대화 밖으로 나가면 내려놓는다
    if (next !== "gift") giftLoad.current += 1;
    if (next !== "talk") setGiftReply(null);
    setMode(next);
  }

  // '선물 건네기': 보관 중인 옷·가구 후보를 불러와 하나 고르고, 한 번 더 확인한 뒤 건넨다
  async function loadGift(keepError = false) {
    const id = request.current;
    const loadId = ++giftLoad.current;
    setGiftStep({ step: "loading" });
    if (!keepError) setGiftError("");
    try {
      const result = await getNpcGiftCandidates(npcId);
      if (id !== request.current || loadId !== giftLoad.current) return;
      if (result.giftGivenToday) {
        setSession((current) => (current ? { ...current, giftGivenToday: true } : current));
        setGiftStep({ step: "given" });
      } else {
        setGiftStep(result.candidates.length > 0 ? { step: "list", candidates: result.candidates } : { step: "empty" });
      }
    } catch {
      if (id !== request.current || loadId !== giftLoad.current) return;
      setGiftStep({ step: "error" });
    }
  }

  function startGift() {
    if (giftSending.current) return;
    clearToast();
    setReceivedGift(null);
    setReadingGift(false);
    setGiftReply(null);
    changeMode("gift");
    void loadGift();
  }

  async function confirmGift() {
    if (giftStep.step !== "confirm" || giftSending.current) return;
    const item = giftStep.pick;
    const id = request.current;
    giftSending.current = true;
    setGiftBusy(true);
    setGiftError("");
    try {
      const response = await gift(npcId, item);
      if (id !== request.current) return;
      // 오늘은 이미 건넸다: 평소 대화로 돌아와 이웃의 감사 대사와 은은한 여운을 비춘다
      setSession({ ...response.session, giftGivenToday: true });
      if (response.session.status === "CLEARED") onCleared?.();
      giftSeq.current += 1;
      onGiftHandoff?.("player-to-npc");
      setGiftReply({ en: response.replyEn, ko: response.replyKo, seq: giftSeq.current });
      followRevisit(`gift-reply:${giftSeq.current}`, response.replyEn, response.replyKo);
      announce(buildNpcGiftCelebration(response));
      setNotice("");
      setMode("talk");
      onReaction(isNpcGiftReaction(response) ? "Surprised" : "Talk");
    } catch (cause) {
      if (id !== request.current) return;
      const decline = readGiftDecline(cause);
      if (decline) {
        // 이웃이 선물을 사양했다: 보관함·잔액·오늘의 선물 기회는 그대로다. 전달 연출·감사 안내·반짝임 없이 이웃의 거절 대사만 대화로 보인다.
        giftSeq.current += 1;
        setGiftReply({ en: decline.replyEn, ko: decline.replyKo, seq: giftSeq.current });
        followRevisit(`gift-reply:${giftSeq.current}`, decline.replyEn, decline.replyKo);
        setNotice("");
        setMode("talk");
        onReaction("Talk");
        void refreshNpcRelationships(userId);
        return;
      }
      if (cause instanceof ApiError && cause.status === 409 && cause.code !== "ACCOUNT_CHANGED") {
        // 다른 기기에서 이미 건넸다
        setSession((current) => (current ? { ...current, giftGivenToday: true } : current));
        setGiftStep({ step: "given" });
      } else if (cause instanceof ApiError && cause.status === 400) {
        // 그사이 입었거나 방에 놓은 것: 목록을 다시 받아 고르게 한다
        setGiftError("이제 건넬 수 없는 것이에요. 다시 골라 주세요.");
        void loadGift(true);
      } else {
        // 고른 것은 그대로 두고 다시 건넬 수 있게 한다(같은 선물을 두 번 소모하지 않는다: 서버가 오늘 한 번만 받는다)
        setGiftError("선물을 건네지 못했어요. 다시 해 주세요.");
      }
    } finally {
      giftSending.current = false;
      setGiftBusy(false);
    }
  }

  // '가볍게 수다 떨기': 영작 없이 이웃의 일상 질문을 듣고 두 선택지 중 하나를 고른다
  function startChat() {
    if (chatSending.current) return;
    setChatReply(null);
    setChatError("");
    clearToast();
    setReceivedGift(null);
    setReadingGift(false);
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
      followRevisit(`smalltalk-reply:${session.smalltalk.key}`, response.replyEn, response.replyKo);
      // 답례·가까워진 여운은 이번 선택에서 새로 있었을 때만 숫자 없이 한 줄로 비춘다
      // 서운하거나 냉랭할 때는 밝은 반응·여운 토스트 없이 짧은 Talk만 한다
      const quiet = moodNegative || isNpcMoodNegative(response.session);
      if (!quiet) announce(buildNpcSmalltalkCelebration(response));
      onReaction(!quiet && isNpcSmalltalkReaction(response) ? "Surprised" : "Talk");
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
      // 사과 전용 재방문은 사과 입력과 힌트가 먼저라 수다·선물을 권하지 않는다
      const chatChoice: DialogueChoice[] = !repairOnly && chat && !chat.completed && chat.options.length > 0
        ? [{ label: "가볍게 수다 떨기", onPress: startChat }] : [];
      // 우정 Lv.2 전에는 선물 선택지를 아예 숨긴다(잠금 표시·안내 없음). 오늘 이미 건넸어도 권하지 않는다
      const giftChoice: DialogueChoice[] = !repairOnly && canOfferGift(session) ? [{ label: "선물 건네기", onPress: startGift }] : [];
      // 3턴을 다 나눠 작별한 뒤에는 답장 쓰기·가볍게 수다 떨기를 숨긴다. 오늘 아직 건네지 않은 선물은 계속 건넬 수 있다(2026-12-11 M3-a-B)
      choices = atLimit
        ? [...giftChoice, { label: "대화 내역", onPress: () => changeMode("history") }, farewell]
        : [write, ...chatChoice, ...giftChoice, { label: "대화 내역", onPress: () => changeMode("history") }, stop];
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
  const speechPressLabel = offerHandoff ? "다음 대사" : typing ? pager.pressLabel : undefined;

  // '표현 힌트': 접어 두고 열어서 참고만 한다. 눌러도 입력칸에 들어가거나 전송되지 않는다(영어는 직접 쓴다).
  // 사과 힌트와 일반 표현이 함께 있으면 한 토글·한 레일에 사과 힌트부터 둔다(apologyKeys로 겹침은 이미 뺐다). 접으면 열어 둔 뜻 말풍선도 닫는다
  const apologyPhrases = apologyHints.map((hint) => hint.phraseEn);
  const hintToggle = (testID: string, phrases: string[]) => phrases.length > 0 ? (
    <ExpressionHintToggle testID={testID} onExpand={() => rememberPhrases(phrases)} onCollapse={() => setActiveHint(null)}>
      <NpcExpressionHintRail hints={phrases} activeHint={activeHint} onActiveHintChange={setActiveHint} meanings={{
        ...(session ? npcExpressionMeanings(session) : {}),
        ...Object.fromEntries(apologyHints.filter((hint) => hint.meaningKo).map((hint) => [normalizeExpressionKey(hint.phraseEn), hint.meaningKo]))
      }} />
    </ExpressionHintToggle>
  ) : null;
  const apologyHintToggle = !pending ? hintToggle("npc-apology-hints", apologyPhrases) : null;
  const composeHints = showHints && !repairOnly ? hints : [];
  const composeHintToggle = composeHints.length > 0 ? hintToggle("npc-compose-hints", [...(!atLimit && !pending ? apologyPhrases : []), ...composeHints])
    : !atLimit ? apologyHintToggle : null;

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
              {pending ? (
                <>
                  <View style={styles.mine}>
                    <Text style={styles.detail}>나</Text>
                    <Text numberOfLines={MINE_MAX_LINES} style={styles.body}>{pending}</Text>
                  </View>
                  <View accessible accessibilityLabel={`${session.npcName} 답장 기다리는 중`} accessibilityLiveRegion="polite" style={styles.waiting}>
                    <Text style={styles.english}>…</Text>
                    {reduceMotion === false ? <ActivityIndicator size="small" color={colors.inkSoft} /> : null}
                  </View>
                </>
              ) : (
                <>
                  {!special && !revisit && !repairOpening && lastMine ? (
                    <View style={styles.mine}>
                      <Text style={styles.detail}>나</Text>
                      <Text numberOfLines={MINE_MAX_LINES} style={styles.body}>{lastMine.messageEn}</Text>
                      <NpcTurnFeedback turn={lastMine} />
                    </View>
                  ) : null}
                  {spoken ? (
                    <View key={talkKoKey} testID="npc-mission-speech" style={styles.speech} accessibilityLiveRegion="polite" onLayout={(event) => {
                      const top = event.nativeEvent.layout.y;
                      setLayouts((current) => current.speech?.koKey === talkKoKey && current.speech.top === top
                        ? current : { ...current, speech: { koKey: talkKoKey, top } });
                    }}>
                      <Pressable onPress={speechPress} accessible={Boolean(speechPressLabel)}
                        accessibilityRole={speechPressLabel ? "button" : undefined} accessibilityLabel={speechPressLabel}>
                        <TypewriterText key={`${pager.pageKey}:en`} text={pager.page.en}
                          skip={pager.reveal.skipped} onDone={pager.reveal.markDone}
                          onChar={pager.reveal.done ? undefined : onTypedChar} style={styles.english} />
                      </Pressable>
                      {talkKo ? <TranslationChip visible={talkKoOpen} onPress={() => setKoKey(talkKoOpen ? null : talkKoKey)} /> : null}
                      {talkKoOpen ? (
                        <TranslationText key={talkKoKey} text={talkKo} onLayout={(event) => {
                          const { y: top, height } = event.nativeEvent.layout;
                          const bottom = top + height;
                          setLayouts((current) => current.ko?.koKey === talkKoKey && current.ko.top === top && current.ko.bottom === bottom
                            ? current : { ...current, ko: { koKey: talkKoKey, top, bottom } });
                        }} />
                      ) : null}
                    </View>
                  ) : null}
                  {giftPage ? <NpcGiftCard npcName={session.npcName} gift={giftPage}
                    onLayout={(event) => measureCard("gift", event.nativeEvent.layout.y)} /> : null}
                  {chatting && chatBusy ? (
                    <View accessible accessibilityLabel={`${session.npcName} 이야기 듣는 중`} accessibilityLiveRegion="polite" style={styles.waiting}>
                      <Text style={styles.english}>…</Text>
                    </View>
                  ) : null}
                  {chatting && chatError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{chatError}</Text> : null}
                  {!special && !revisit && !repairOpening && revealed && latestNpc?.suggestedExpression ? (
                    <View testID="npc-suggestion-slot" onLayout={(event) => measureCard("suggestion", event.nativeEvent.layout.y)}>
                      <NpcSuggestionCard suggestion={latestNpc.suggestedExpression} saves={saves} />
                    </View>
                  ) : null}
                  {/* 강제 작별·첫 사과 직후처럼 답장 쓰기가 닫힌 뒤에도 사과 기본 힌트는 접힌 채로 읽을 수 있다 */}
                  {!special && !revisit && !repairOpening && atLimit && revealed ? apologyHintToggle : null}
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
      <NpcExpressionHints hints={npcExpressionHints(session)} onExpand={() => rememberPhrases(npcExpressionHints(session))} />
      <NpcMissionConversation session={session} saves={saves} pending={pending} />
    </ScrollView>
  ) : null;

  // 답장 쓰기에서 참고로 보이는 이웃의 말: 대화창에서 방금 한 말(재방문 중이면 재방문 인사, 아니면 가장 최근 NPC 대사)
  const quote = repairOpening ? { key: `repair:${session?.sessionId}`, en: repairOpening.en, ko: repairOpening.ko }
    : revisit ? revisit.after ?? { key: "revisit", en: revisit.en, ko: revisit.ko }
    : latestNpc ? { key: String(latestNpc.turnNo), en: latestNpc.messageEn, ko: latestNpc.translationKo } : null;
  const quoteKo = quote?.ko?.trim() || null;
  const quoteKoOpen = quoteKo !== null && quoteKoKey === quote?.key;
  const quoteMax = composeQuoteMaxHeight(windowHeight, insets.bottom, keyboardOpen);
  const composeContent = session ? (
    <>
      <NpcComposeHead title="답장 쓰기" onBack={() => changeMode("talk")}
        helper={{ label: chance ? "라룹이 힌트" : "라룹이 찬스", open: chanceOpen,
          onPress: () => { setActiveHint(null); setChanceOpen(open => !open); } }} />
      {chanceOpen || quote ? <View testID="npc-mission-compose" style={styles.composeMiddle}>
        {chanceOpen ? (
          <>
            {/* 귀띔을 보는 동안에도 이웃의 질문을 두 줄로 남겨 둔다(토글을 껐다 켜지 않고 질문을 보며 쓴다). 전문은 찬스를 닫으면 보인다 */}
            {quote ? (
              <View testID="npc-mission-compose-brief" accessible accessibilityLabel={`${session.npcName}: ${quote.en}`} style={styles.briefQuote}>
                <Text numberOfLines={1} style={styles.detail}>{session.npcName}</Text>
                <Text numberOfLines={2} style={styles.body}>{quote.en}</Text>
              </View>
            ) : null}
            <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled style={[styles.scroll, {
              maxHeight: Math.max(COMPOSE_SCROLL_MIN, composeScrollMaxHeight(windowHeight, insets.bottom) - (showHints ? minTouch + space.xs : 0)
                - (quote ? COMPOSE_BRIEF_QUOTE : 0))
            }]}>
              <NpcLaroopPanel chance={chance} idea={idea} onIdea={(value) => { setActiveHint(null); setIdea(value); }}
                onIdeaFocus={() => setActiveHint(null)}
                busy={chanceBusy} error={chanceError} request={() => void askLaroop()} />
            </ScrollView>
          </>
        ) : quote ? (
          // 긴 질문은 이 칸 안에서 스크롤한다(픽셀 maxHeight). 번역 보기 칩은 스크롤 밖 이름 줄 오른쪽에 고정해 대사 자리를 넓힌다
          <View style={styles.quoteBox}>
            <View style={styles.quoteHead}>
              <Text numberOfLines={1} style={[styles.detail, styles.quoteName]}>{session.npcName}</Text>
              {quoteKo ? (
                <TranslationChip visible={quoteKoOpen} onPress={() => {
                  setActiveHint(null);
                  setQuoteKoKey(quoteKoOpen ? null : quote.key);
                }} />
              ) : null}
            </View>
            {/* 질문이 바뀌거나 칸 크기가 바뀌면(키보드 열림·닫힘, 안드로이드 첫 배치) 이전 스크롤 자리가 남아 첫 줄이 위로 잘려 보이지 않게
                맨 위로 되돌린다. 번역을 펼친 동안에는 펼친 번역 쪽으로 내려간 자리를 지킨다 */}
            <ScrollView key={quote.key} ref={quoteScroll} testID="npc-mission-compose-quote" keyboardShouldPersistTaps="handled" nestedScrollEnabled
              showsVerticalScrollIndicator
              onLayout={() => { if (!quoteKoOpen) quoteScroll.current?.scrollTo({ y: 0, animated: false }); }}
              onContentSizeChange={() => { if (!quoteKoOpen) quoteScroll.current?.scrollTo({ y: 0, animated: false }); }}
              style={[styles.quoteScroll, { maxHeight: quoteMax - (quoteKo ? COMPOSE_QUOTE_HEAD : COMPOSE_QUOTE_NAME) }]}
              contentContainerStyle={styles.quote}>
              <Text style={styles.body}>{quote.en}</Text>
              {quoteKoOpen ? (
                <TranslationText key={quote.key} text={quoteKo}
                  onLayout={(event) => quoteScroll.current?.scrollTo({ y: event.nativeEvent.layout.y, animated: true })} />
              ) : null}
            </ScrollView>
          </View>
        ) : null}
      </View> : null}
      <View style={styles.composer}>
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        {/* 사과·타깃·추천 표현은 '표현 힌트' 토글 하나에 접어 두고 원할 때만 연다. 모든 칩을 눌러 뜻을 본다 */}
        {composeHintToggle}
        {/* 입력 칸 옆에 보내기 버튼을 붙인 한 줄 전송 바. 같은 자리의 입력 칸이 다시 만들어지면 키보드가 닫히므로 키보드와 상관없이 배치는 같다 */}
        <View style={styles.reply}>
          <AppTextInput accessibilityLabel="영어 답장" placeholder="영어로 답장해 보세요" multiline
            editable={!atLimit && !pending && !loading} maxLength={MAX_LENGTH} value={pending ? "" : draft}
            onFocus={() => setActiveHint(null)}
            onChangeText={(value) => { setActiveHint(null); setDraft(value.slice(0, MAX_LENGTH)); }} style={styles.input} />
          <SendIconButton label={keyboardOpen ? (error ? "다시 보내기" : "보내기") : (error ? "다시 보내기" : "답장 보내기")}
            accessibilityHint={keyboardOpen ? "영어 답장 보내기" : undefined}
            loading={!!pending} disabled={!draft.trim() || atLimit || loading} onPress={() => void send()} />
        </View>
        {/* 글자 수는 키보드가 닫혀 있으면 늘, 떠 있으면 한도에 가까워졌을 때만 보인다 */}
        {!keyboardOpen || (!pending && draft.length >= COUNT_SHOWN_FROM) ? (
          <Text style={styles.count}>{pending ? 0 : draft.length} / {MAX_LENGTH}자</Text>
        ) : null}
      </View>
    </>
  ) : null;

  const giftContent = mode === "gift" ? (
    <>
      <NpcComposeHead title="선물 건네기" onBack={() => changeMode("talk")} backDisabled={giftBusy} />
      <ScrollView testID="npc-mission-gift" keyboardShouldPersistTaps="handled" nestedScrollEnabled showsVerticalScrollIndicator
        style={[styles.scroll, { maxHeight: Math.max(COMPOSE_SCROLL_MIN, tallDockMaxHeight(windowHeight) - GIFT_CHROME - insets.bottom) }]}
        contentContainerStyle={styles.content}>
        {giftStep.step === "loading" ? <ActivityIndicator accessibilityLabel="건넬 수 있는 것 불러오는 중" color={colors.ink} /> : null}
        {giftStep.step === "error" ? (
          <>
            <Text accessibilityLiveRegion="polite" style={styles.error}>건넬 수 있는 것을 불러오지 못했어요.</Text>
            <PillButton label="다시 불러오기" onPress={() => void loadGift()} />
          </>
        ) : null}
        {giftStep.step === "empty" ? (
          <Text accessibilityLiveRegion="polite" style={styles.body}>지금 건넬 수 있는 보관 중인 옷이나 가구가 없어요.</Text>
        ) : null}
        {giftStep.step === "given" ? (
          <Text accessibilityLiveRegion="polite" style={styles.body}>오늘은 이미 선물을 건넸어요. 내일 또 건네 보세요.</Text>
        ) : null}
        {giftStep.step === "list" ? (
          <>
            <Text style={styles.body}>{session?.npcName ?? title}에게 건넬 보관 중인 옷이나 가구를 골라 보세요.</Text>
            {giftError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{giftError}</Text> : null}
            {giftStep.candidates.map((item) => (
              <Pressable key={`${item.kind}:${item.itemId}`} accessibilityRole="button" accessibilityLabel={item.nameKo}
                accessibilityHint={`${GIFT_KIND_LABEL[item.kind]}, 누르면 건넬지 한 번 더 물어봐요`}
                onPress={() => setGiftStep({ step: "confirm", candidates: giftStep.candidates, pick: item })}
                style={({ pressed }) => [styles.giftRow, pressed && styles.giftRowPressed]}>
                <Text style={styles.giftName} numberOfLines={2}>{item.nameKo}</Text>
                <Text style={styles.giftKind}>{GIFT_KIND_LABEL[item.kind]}</Text>
              </Pressable>
            ))}
          </>
        ) : null}
        {giftStep.step === "confirm" ? (
          <View style={styles.group}>
            <Text style={styles.title}>{withParticle(giftStep.pick.nameKo, "을", "를")} 건넬까요?</Text>
            <Text style={styles.detail}>건네면 보관함에서 사라지고, 다시 돌려받을 수 없어요.</Text>
            {giftBusy ? (
              <View accessible accessibilityLabel={`${session?.npcName ?? title}에게 건네는 중`} accessibilityLiveRegion="polite" style={styles.waiting}>
                <Text style={styles.english}>…</Text>
              </View>
            ) : null}
            {giftError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{giftError}</Text> : null}
            <View style={styles.giftActions}>
              <PillButton label="건네기" variant="primary" disabled={giftBusy} onPress={() => void confirmGift()} style={styles.giftAction} />
              <PillButton label="다시 고르기" disabled={giftBusy} style={styles.giftAction}
                onPress={() => { setGiftError(""); setGiftStep({ step: "list", candidates: giftStep.candidates }); }} />
            </View>
          </View>
        ) : null}
      </ScrollView>
    </>
  ) : null;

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
  const content = mode === "gift" ? giftContent ?? talkContent : mode === "compose" && !atLimit ? composeContent ?? talkContent : mode === "history" ? historyContent ?? talkContent : talkContent;
  return (
    <View accessibilityViewIsModal style={styles.modal}>
      <KeyboardFrame style={[styles.root, { paddingTop: insets.top }]}>
        {/* 위쪽은 어둡게 덮지 않는다: 대화 카메라가 비추는 두 사람이 밝게 보인다. 빈 곳을 누르면 닫힌다 */}
        <Pressable accessibilityRole="button" accessibilityLabel="대화 닫기" accessible={!keepOpen}
          onPress={keepOpen ? () => Keyboard.dismiss() : onClose} style={styles.backdrop} />
        <View pointerEvents="box-none" style={styles.stack}>
          {showChoices ? <DialogueChoiceBubble choices={choices} reduceMotion={reduceMotion} /> : null}
          <NpcDialogueBox testID="npc-mission-dialog" npc={npcId} title={title} modal={false}
            dockStyle={[dockStyle, { paddingBottom: dockBottom }]} reserveBottom={dockBottom}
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

const styles = StyleSheet.create({
  modal: { flex: 1 },
  root: { flex: 1, justifyContent: "flex-end" },
  // 어둡게 덮지 않는 투명한 누름 판(대화 카메라가 비추는 위쪽 3D가 그대로 보인다)
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "transparent" },
  stack: { flex: 1, justifyContent: "flex-end" },
  // 대화(최신 대사)는 화면 아래 48%까지만 차지해 위쪽 두 사람을 넓게 보인다(넘치면 판 안에서 스크롤).
  // 답장 쓰기·내역은 화면 높이의 65%(TALL_DOCK_RATIO, 픽셀)까지, 답장 쓰기는 키보드가 뜨면 늘어난다
  dock: { maxHeight: TALK_DOCK_MAX },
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
  composeMiddle: { flexShrink: 1, flexGrow: 0, gap: space.sm },
  quoteBox: { flexGrow: 0, flexShrink: 0, backgroundColor: colors.paper, borderRadius: radius.field },
  quote: { gap: space.xs, paddingHorizontal: space.sm, paddingTop: space.xs, paddingBottom: space.sm },
  quoteScroll: { flexGrow: 0, flexShrink: 0 },
  quoteHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm,
    paddingHorizontal: space.sm, paddingTop: space.sm },
  quoteName: { flexShrink: 1 },
  briefQuote: { flexGrow: 0, flexShrink: 0, gap: 2, backgroundColor: colors.paper, borderRadius: radius.field,
    paddingHorizontal: space.sm, paddingVertical: space.xs },
  title: { ...type.guide, color: colors.ink, flexShrink: 1 },
  body: { ...type.body, color: colors.ink },
  detail: { ...type.label, color: colors.inkSoft },
  group: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.md, gap: space.sm },
  composer: { zIndex: 1, gap: space.xs, paddingTop: space.sm, borderTopWidth: 1, borderColor: colors.sunken },
  reply: { flexDirection: "row", alignItems: "flex-end", gap: space.sm },
  input: { ...inputFrame, ...type.body, color: colors.ink, flex: 1, paddingHorizontal: space.md, paddingVertical: space.sm,
    minHeight: minTouch, maxHeight: 96, textAlignVertical: "top" },
  count: { ...type.caption, color: colors.inkMute, textAlign: "right" },
  error: { ...type.label, color: colors.removed },
  giftRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm, minHeight: minTouch,
    backgroundColor: colors.paper, borderColor: colors.line, borderWidth: lineWidth, borderRadius: radius.field,
    paddingHorizontal: space.md, paddingVertical: space.sm },
  giftRowPressed: { backgroundColor: colors.sunken },
  giftName: { ...type.body, color: colors.ink, flexShrink: 1 },
  giftKind: { ...type.label, color: colors.inkSoft },
  giftActions: { flexDirection: "row", gap: space.sm },
  giftAction: { flex: 1 }
});
