import { useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Keyboard } from "react-native";
import { ApiError, requestNpcLaroopChance } from "@/lib/api";
import type { DialogueNpcId } from "@/lib/npc-dialogue";
import type { NpcMissionSession, NpcRevisitGreeting } from "@/lib/types";
import { npcServerMessage } from "./session-rules";

type Options = {
  npcId: DialogueNpcId;
  session: NpcMissionSession | null;
  setSession: Dispatch<SetStateAction<NpcMissionSession | null>>;
  /** 오늘 내가 보낸 답장 수(귀띔은 이 턴에만 맞는다) */
  turnIndex: number | undefined;
  /** 재방문 인사에 답하는 중이면 그 인사(지난 대사로 받은 귀띔은 보이지 않고 새로 받는다) */
  revisit: NpcRevisitGreeting | null;
  atLimit: boolean;
  /** 대화가 바뀌었을 때 최신 대화를 다시 불러온다 */
  reload: () => Promise<void>;
};

/**
 * 답장 쓰기의 '라룹이 찬스': 하고 싶은 말(idea)을 한국어로 적으면 라룹이가 영어 문장 틀·표현을 귀띔한다.
 * 받은 귀띔은 세션(laroopChance)에 남아 같은 턴에서 다시 열면 그대로 보이고, 턴이 바뀌면 펼침·입력·오류를 모두 접는다.
 */
export function useNpcLaroopChance({ npcId, session, setSession, turnIndex, revisit, atLimit, reload }: Options) {
  const [chanceOpen, setChanceOpen] = useState(false);
  const [idea, setIdea] = useState("");
  const [chanceBusy, setChanceBusy] = useState(false);
  const [chanceError, setChanceError] = useState("");
  const chanceRequest = useRef(0);
  const chanceSending = useRef(false);
  // 재방문 인사에 답하는 동안에는 지난 대사로 받아 둔 귀띔을 보이지 않고 새로 받는다
  const saved = session?.laroopChance;
  const chance = saved && saved.turnIndex === turnIndex && (!revisit || saved.revisit) ? saved : null;
  useLayoutEffect(() => {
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
        await reload();
        return;
      }
      setSession(current => current && { ...current, laroopChance: hint });
      Keyboard.dismiss();
    } catch (cause) {
      if (generation !== chanceRequest.current) return;
      if (cause instanceof ApiError && cause.status === 409 && cause.code !== "ACCOUNT_CHANGED") {
        // 대화가 바뀌었다(날짜가 넘어감·다른 기기 답장 등): 서버의 안내를 보이고 최신 대화를 다시 불러온다
        setChanceError(npcServerMessage(cause, "대화가 바뀌었어. 최신 대화를 확인해 봐!"));
        void reload();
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

  return { chance, chanceOpen, setChanceOpen, idea, setIdea, chanceBusy, chanceError, askLaroop };
}
