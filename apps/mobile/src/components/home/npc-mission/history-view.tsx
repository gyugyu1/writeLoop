import { useRef } from "react";
import { ScrollView } from "react-native";
import { NpcExpressionHints, NpcMissionConversation, npcExpressionHints } from "@/components/npc-mission-conversation";
import type { NpcExpressionSaveState } from "../use-npc-saved-expressions";
import type { NpcMissionSession } from "@/lib/types";
import { historyScrollMaxHeight } from "./layout";
import { sheetStyles as styles } from "./styles";

type Props = {
  session: NpcMissionSession;
  saves: NpcExpressionSaveState;
  pending: string;
  windowHeight: number;
  bottomInset: number;
  /** 표현 힌트를 펼쳐 본 표현(답장의 복습 근거로 남긴다) */
  onRevealPhrases: (phrases: readonly string[]) => void;
};

/** 대화 내역: 오늘 나눈 말 전부와 표현 힌트·추천 표현·표현 메모. 열 때마다 새로 그려지고 한 번만 최신 말(끝)로 내린다 */
export function NpcHistoryView({ session, saves, pending, windowHeight, bottomInset, onRevealPhrases }: Props) {
  const historyScroll = useRef<ScrollView>(null);
  // 대화 내역을 열 때 한 번만 최신 말(끝)로 내린다. 그 뒤 번역 펼치기로 크기가 바뀌어도 읽던 자리를 지킨다
  const historyAtEnd = useRef(false);
  return (
    <ScrollView ref={historyScroll} testID="npc-mission-history" keyboardShouldPersistTaps="handled" nestedScrollEnabled showsVerticalScrollIndicator
      style={[styles.historyScroll, { maxHeight: historyScrollMaxHeight(windowHeight, bottomInset) }]}
      contentContainerStyle={styles.content}
      onContentSizeChange={() => {
        if (historyAtEnd.current) return;
        historyAtEnd.current = true;
        historyScroll.current?.scrollToEnd({ animated: false });
      }}>
      <NpcExpressionHints hints={npcExpressionHints(session)} onExpand={() => onRevealPhrases(npcExpressionHints(session))} />
      <NpcMissionConversation session={session} saves={saves} pending={pending} />
    </ScrollView>
  );
}
