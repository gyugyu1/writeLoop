import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { TypewriterText } from "@/components/dialogue/typewriter";
import type { useDialoguePages } from "@/components/dialogue/use-dialogue-pages";
import { TranslationChip, TranslationText } from "@/components/translation-toggle";
import { NpcSuggestionCard, NpcTurnFeedback } from "@/components/npc-mission-conversation";
import { NpcGiftCard } from "@/components/npc-gift-card";
import type { NpcExpressionSaveState } from "../use-npc-saved-expressions";
import type { NpcMissionSession, NpcNeighborGift } from "@/lib/types";
import { colors } from "@/theme/loop-card";
import { MINE_MAX_LINES } from "./layout";
import { sheetStyles as styles } from "./styles";

type Turn = NpcMissionSession["turns"][number];
type Pager = ReturnType<typeof useDialoguePages>;

/** 대화창에서 지금 한 글자씩 치는 이웃의 말(최신 대사·재방문 인사·선물 감사·받은 선물 쪽지·사과 오프닝) */
export type NpcSpokenLine = { key: string; en: string; ko: string | null };

type Props = {
  userId: number | null;
  session: NpcMissionSession | null;
  loading: boolean;
  notice: string;
  error: string;
  /** 보내고 이웃의 답을 기다리는 내 답장 */
  pending: string;
  reduceMotion: boolean | null;
  spoken: NpcSpokenLine | null;
  /** 평소 대사가 아닌 말(선물 감사·받은 선물 쪽지)을 하는 중: 내 말풍선·추천 표현을 감춘다 */
  special: boolean;
  /** 재방문 인사·사과 오프닝처럼 지난 대사 위에 새 인사를 하는 중: 내 말풍선·추천 표현을 감춘다 */
  greeting: boolean;
  lastMine: Turn | null;
  latestNpc: Turn | null;
  /** 지금 페이지를 다 쳤는지(선택지·추천 표현은 다 나온 뒤에 보인다) */
  revealed: boolean;
  atLimit: boolean;
  pager: Pager;
  speechKey: string;
  onSpeechPress?: () => void;
  speechPressLabel?: string;
  /** 다 보인 대사의 영어 단어를 눌렀다(문장은 페이지가 아니라 대사 전체를 넘긴다) */
  onWordPress: (word: string, sentenceEn: string, sentenceKo: string | null) => void;
  selectedWord: string | null;
  onTypedChar?: (char: string, index: number, text: string) => void;
  ko: string | null;
  koOpen: boolean;
  onToggleKo: () => void;
  giftPage: NpcNeighborGift | null;
  saves: NpcExpressionSaveState;
  /** 대화를 다 나눈 뒤에도 접힌 채 읽을 수 있는 사과 기본 힌트 */
  apologyHintToggle: ReactNode;
  onSpeechLayout: (top: number) => void;
  onKoLayout: (top: number, bottom: number) => void;
  onGiftLayout: (top: number) => void;
  onSuggestionLayout: (top: number) => void;
};

/** 대화: 내 마지막 답장(접힌 표현 메모)과 이웃의 최신 말을 타자기로 치고, 다 나오면 추천 표현을 보인다 */
export function NpcTalkView(props: Props) {
  const { userId, session, loading, notice, error, pending, reduceMotion, spoken, special, greeting, lastMine, latestNpc, revealed,
    atLimit, pager, speechKey, onSpeechPress, speechPressLabel, onTypedChar, ko, koOpen, onToggleKo, giftPage, saves,
    apologyHintToggle, onWordPress, selectedWord } = props;
  return (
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
                  {!special && !greeting && lastMine ? (
                    <View style={styles.mine}>
                      <Text style={styles.detail}>나</Text>
                      <Text numberOfLines={MINE_MAX_LINES} style={styles.body}>{lastMine.messageEn}</Text>
                      <NpcTurnFeedback turn={lastMine} />
                    </View>
                  ) : null}
                  {spoken ? (
                    <View key={speechKey} testID="npc-mission-speech" style={styles.speech} accessibilityLiveRegion="polite"
                      onLayout={(event) => props.onSpeechLayout(event.nativeEvent.layout.y)}>
                      <Pressable onPress={onSpeechPress} accessible={Boolean(speechPressLabel)}
                        accessibilityRole={speechPressLabel ? "button" : undefined} accessibilityLabel={speechPressLabel}>
                        <TypewriterText key={`${pager.pageKey}:en`} text={pager.page.en}
                          skip={pager.reveal.skipped} onDone={pager.reveal.markDone}
                          onChar={pager.reveal.done ? undefined : onTypedChar} style={styles.english}
                          selectedWord={selectedWord} onWordPress={(word) => onWordPress(word, spoken.en, spoken.ko)} />
                      </Pressable>
                      {ko ? <TranslationChip visible={koOpen} onPress={onToggleKo} /> : null}
                      {koOpen && ko ? (
                        <TranslationText key={speechKey} text={ko} onLayout={(event) => {
                          const { y: top, height } = event.nativeEvent.layout;
                          props.onKoLayout(top, top + height);
                        }} />
                      ) : null}
                    </View>
                  ) : null}
                  {giftPage ? <NpcGiftCard npcName={session.npcName} gift={giftPage}
                    onLayout={(event) => props.onGiftLayout(event.nativeEvent.layout.y)} /> : null}
                  {!special && !greeting && revealed && latestNpc?.suggestedExpression ? (
                    <View testID="npc-suggestion-slot" onLayout={(event) => props.onSuggestionLayout(event.nativeEvent.layout.y)}>
                      <NpcSuggestionCard suggestion={latestNpc.suggestedExpression} saves={saves} />
                    </View>
                  ) : null}
                  {/* 강제 작별·첫 사과 직후처럼 답장 쓰기가 닫힌 뒤에도 사과 기본 힌트는 접힌 채로 읽을 수 있다 */}
                  {!special && !greeting && atLimit && revealed ? apologyHintToggle : null}
                </>
              )}
            </>
          ) : null}
          {!session && error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        </>
      )}
    </View>
  );
}
