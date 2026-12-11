import { useRef, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import SendIconButton from "@/components/loop-card/send-icon-button";
import { TranslationChip, TranslationText } from "@/components/translation-toggle";
import { NpcComposeHead } from "../npc-compose-head";
import { NpcLaroopPanel } from "../npc-laroop-panel";
import type { NpcLaroopChance, NpcMissionSession } from "@/lib/types";
import { minTouch, space } from "@/theme/loop-card";
import {
  COMPOSE_BRIEF_QUOTE, COMPOSE_QUOTE_HEAD, COMPOSE_QUOTE_NAME, COMPOSE_SCROLL_MIN, COUNT_SHOWN_FROM, MAX_LENGTH, composeQuoteMaxHeight,
  composeScrollMaxHeight
} from "./layout";
import { sheetStyles as styles } from "./styles";
import type { NpcSpokenLine } from "./talk-view";

type Props = {
  session: NpcMissionSession;
  /** 답장 쓰기에서 참고로 보이는 이웃의 말(대화창에서 방금 한 말) */
  quote: NpcSpokenLine | null;
  quoteKoKey: string | null;
  onToggleQuoteKo: (key: string | null) => void;
  windowHeight: number;
  bottomInset: number;
  keyboardOpen: boolean;
  draft: string;
  onDraft: (value: string) => void;
  pending: string;
  loading: boolean;
  atLimit: boolean;
  error: string;
  /** 표현 힌트 레일이 보이는지(라룹이 찬스 칸을 그만큼 줄인다) */
  showHints: boolean;
  /** '표현 힌트' 토글(사과·타깃·추천 표현). 없으면 null */
  hintToggle: ReactNode;
  /** 열린 표현 힌트 뜻 말풍선을 닫는다(입력·번역·찬스를 만질 때) */
  closeHint: () => void;
  chance: NpcLaroopChance | null;
  chanceOpen: boolean;
  onToggleChance: () => void;
  idea: string;
  onIdea: (value: string) => void;
  chanceBusy: boolean;
  chanceError: string;
  onAskLaroop: () => void;
  onBack: () => void;
  onSend: () => void;
};

/** 답장 쓰기: 이웃의 말(또는 라룹이 찬스)을 위에 두고, 표현 힌트와 한 줄 전송 바로 영어 답장을 쓴다 */
export function NpcComposeView(props: Props) {
  const { session, quote, quoteKoKey, windowHeight, bottomInset, keyboardOpen, draft, pending, loading, atLimit, error, showHints,
    hintToggle, closeHint, chance, chanceOpen, idea, chanceBusy, chanceError } = props;
  const quoteScroll = useRef<ScrollView>(null);
  const quoteKo = quote?.ko?.trim() || null;
  const quoteKoOpen = quoteKo !== null && quoteKoKey === quote?.key;
  const quoteMax = composeQuoteMaxHeight(windowHeight, bottomInset, keyboardOpen);
  return (
    <>
      <NpcComposeHead title="답장 쓰기" onBack={props.onBack}
        helper={{ label: chance ? "라룹이 힌트" : "라룹이 찬스", open: chanceOpen, onPress: props.onToggleChance }} />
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
              maxHeight: Math.max(COMPOSE_SCROLL_MIN, composeScrollMaxHeight(windowHeight, bottomInset) - (showHints ? minTouch + space.xs : 0)
                - (quote ? COMPOSE_BRIEF_QUOTE : 0))
            }]}>
              <NpcLaroopPanel chance={chance} idea={idea} onIdea={(value) => { closeHint(); props.onIdea(value); }}
                onIdeaFocus={closeHint}
                busy={chanceBusy} error={chanceError} request={props.onAskLaroop} />
            </ScrollView>
          </>
        ) : quote ? (
          // 긴 질문은 이 칸 안에서 스크롤한다(픽셀 maxHeight). 번역 보기 칩은 스크롤 밖 이름 줄 오른쪽에 고정해 대사 자리를 넓힌다
          <View style={styles.quoteBox}>
            <View style={styles.quoteHead}>
              <Text numberOfLines={1} style={[styles.detail, styles.quoteName]}>{session.npcName}</Text>
              {quoteKo ? (
                <TranslationChip visible={quoteKoOpen} onPress={() => {
                  closeHint();
                  props.onToggleQuoteKo(quoteKoOpen ? null : quote.key);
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
              {quoteKoOpen && quoteKo ? (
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
        {hintToggle}
        {/* 입력 칸 옆에 보내기 버튼을 붙인 한 줄 전송 바. 같은 자리의 입력 칸이 다시 만들어지면 키보드가 닫히므로 키보드와 상관없이 배치는 같다 */}
        <View style={styles.reply}>
          <AppTextInput accessibilityLabel="영어 답장" placeholder="영어로 답장해 보세요" multiline
            editable={!atLimit && !pending && !loading} maxLength={MAX_LENGTH} value={pending ? "" : draft}
            onFocus={closeHint}
            onChangeText={(value) => { closeHint(); props.onDraft(value.slice(0, MAX_LENGTH)); }} style={styles.input} />
          <SendIconButton label={keyboardOpen ? (error ? "다시 보내기" : "보내기") : (error ? "다시 보내기" : "답장 보내기")}
            accessibilityHint={keyboardOpen ? "영어 답장 보내기" : undefined}
            loading={!!pending} disabled={!draft.trim() || atLimit || loading} onPress={props.onSend} />
        </View>
        {/* 글자 수는 키보드가 닫혀 있으면 늘, 떠 있으면 한도에 가까워졌을 때만 보인다 */}
        {!keyboardOpen || (!pending && draft.length >= COUNT_SHOWN_FROM) ? (
          <Text style={styles.count}>{pending ? 0 : draft.length} / {MAX_LENGTH}자</Text>
        ) : null}
      </View>
    </>
  );
}
