import { useCallback, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { showToast } from "@/components/toast";
import { ApiError, getNpcGiftCandidates } from "@/lib/api";
import { readGiftDecline } from "@/lib/npc-mood";
import { refreshNpcRelationships } from "@/lib/refresh-npc-relationships";
import { buildNpcGiftCelebration, isNpcGiftReaction, npcCelebrationToast, npcCelebrationToastDuration } from "@/lib/npc-friendship";
import type { GiftHandoffDirection } from "@/lib/lobby3d/gift-handoff";
import type { DialogueNpcId, NpcReaction } from "@/lib/npc-dialogue";
import type { NpcGiftCandidate, NpcGiftReplyResponse, NpcMissionSession } from "@/lib/types";

/** 선물 고르기 단계: 불러오는 중 · 불러오지 못함 · 건넬 것이 없음 · 오늘 이미 건넴 · 목록에서 고르기 · 건넬지 한 번 더 확인 */
export type GiftStep =
  | { step: "loading" }
  | { step: "error" }
  | { step: "empty" }
  | { step: "given" }
  | { step: "list"; candidates: NpcGiftCandidate[] }
  | { step: "confirm"; candidates: NpcGiftCandidate[]; pick: NpcGiftCandidate };

/** 선물을 건넨(또는 사양받은) 뒤 이웃이 대화로 돌아와 하는 말. seq는 같은 말을 두 번 건네도 대사 키가 바뀌게 한다 */
export type NpcGiftReply = { en: string; ko: string; seq: number };

type Options = {
  npcId: DialogueNpcId;
  userId: number | null;
  /** 시트의 불러오기 순번. 응답을 기다리는 사이 다시 불러왔으면(날짜 전환·409) 늦은 응답을 버린다 */
  request: MutableRefObject<number>;
  gift: (id: DialogueNpcId, item: NpcGiftCandidate) => Promise<NpcGiftReplyResponse>;
  setSession: Dispatch<SetStateAction<NpcMissionSession | null>>;
  onCleared?: () => void;
  onGiftHandoff?: (direction: GiftHandoffDirection) => void;
  onReaction: (clip: NpcReaction["clip"]) => void;
  /** 이웃의 감사·사양 대사가 나왔다: 평소 대화로 돌아와 그 말을 보인다(재방문 인사 뒤의 마지막 말로도 남긴다) */
  onSpoke: (reply: NpcGiftReply) => void;
};

/**
 * '선물 건네기' 흐름: 보관 중인 옷·가구 후보를 불러와 하나 고르고, 한 번 더 확인한 뒤 건넨다.
 * 건넨 뒤에는 이웃의 감사 대사(giftReply)를 평소 대화에서 말하게 하고, 사양하면 거절 대사만 보인다.
 */
export function useNpcGiftFlow({ npcId, userId, request, gift, setSession, onCleared, onGiftHandoff, onReaction, onSpoke }: Options) {
  const giftSending = useRef(false);
  const giftLoad = useRef(0);
  const giftSeq = useRef(0);
  const [giftStep, setGiftStep] = useState<GiftStep>({ step: "loading" });
  const [giftBusy, setGiftBusy] = useState(false);
  const [giftError, setGiftError] = useState("");
  const [giftReply, setGiftReply] = useState<NpcGiftReply | null>(null);

  /** 건넨 뒤의 감사 대사를 내려놓는다(평소 대화 밖으로 나가거나 날짜가 바뀌었을 때) */
  const clearReply = useCallback(() => setGiftReply(null), []);
  /** 선물 고르기를 떠났다: 늦게 오는 후보 응답은 버린다 */
  const abandonLoad = useCallback(() => { giftLoad.current += 1; }, []);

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
      const reply = { en: response.replyEn, ko: response.replyKo, seq: giftSeq.current };
      setGiftReply(reply);
      onSpoke(reply);
      // 이번 선물에서 받은 답례·가까워진 여운은 숫자 없이 토스트로만 알린다
      const celebration = buildNpcGiftCelebration(response);
      const message = npcCelebrationToast(celebration);
      if (message) showToast(message, "success", npcCelebrationToastDuration(celebration));
      onReaction(isNpcGiftReaction(response) ? "Surprised" : "Talk");
    } catch (cause) {
      if (id !== request.current) return;
      const decline = readGiftDecline(cause);
      if (decline) {
        // 이웃이 선물을 사양했다: 보관함·잔액·오늘의 선물 기회는 그대로다. 전달 연출·감사 안내·반짝임 없이 이웃의 거절 대사만 대화로 보인다.
        giftSeq.current += 1;
        const reply = { en: decline.replyEn, ko: decline.replyKo, seq: giftSeq.current };
        setGiftReply(reply);
        onSpoke(reply);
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

  return {
    giftStep, giftBusy, giftError, giftReply,
    /** 건네는 중인지(중복으로 열거나 건네지 않는다) */
    isSending: () => giftSending.current,
    loadGift, confirmGift,
    pick: (candidates: NpcGiftCandidate[], item: NpcGiftCandidate) => setGiftStep({ step: "confirm", candidates, pick: item }),
    repick: (candidates: NpcGiftCandidate[]) => {
      setGiftError("");
      setGiftStep({ step: "list", candidates });
    },
    clearReply, abandonLoad
  };
}
