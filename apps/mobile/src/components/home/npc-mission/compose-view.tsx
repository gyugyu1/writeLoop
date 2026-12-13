import { useEffect, useRef, useState, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import { TappableEnglishText } from "@/components/dialogue/tappable-english-text";
import { ExpressionHintChip } from "@/components/expression-hint-toggle";
import SendIconButton from "@/components/loop-card/send-icon-button";
import { TranslationChip, TranslationText } from "@/components/translation-toggle";
import { NpcComposeHead } from "../npc-compose-head";
import type { NpcLaroopChance, NpcMissionSession } from "@/lib/types";
import { CONTROL_MAX_FONT_SCALE } from "@/theme/loop-card";
import {
  COMPOSE_QUOTE_CHIP_ROW, COUNT_SHOWN_FROM, MAX_LENGTH, composeQuoteMaxHeight
} from "./layout";
import { NpcLaroopChip } from "./laroop-chip";
import { sheetStyles as styles } from "./styles";
import type { NpcSpokenLine } from "./talk-view";

/** 답장 쓰기 툴바의 '표현 힌트' 자리: 칩은 툴바 줄에, 펼친 레일(rail)은 툴바 아래·입력 칸 위 전체 너비에 둔다 */
export type ComposeHintSlot = {
  testID: string;
  rail: ReactNode;
  onExpand: () => void;
  onCollapse: () => void;
};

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
  /** '표현 힌트'(사과·타깃·추천 표현). 없으면 null */
  hints: ComposeHintSlot | null;
  /** 열린 표현 힌트 뜻 말풍선을 닫는다(입력·번역·찬스를 만질 때) */
  closeHint: () => void;
  chance: NpcLaroopChance | null;
  chanceOpen: boolean;
  onToggleChance: () => void;
  /** 이웃의 말에서 영어 단어를 눌렀다 */
  onWordPress: (word: string, sentenceEn: string, sentenceKo: string | null) => void;
  selectedWord: string | null;
  /** 단어 풀이 카드가 위에 떠 있다(라룹이 귀띔 카드처럼 질문 칸을 줄인다) */
  wordCardOpen: boolean;
  onBack: () => void;
  onSend: () => void;
};

/** 답장 쓰기: 이웃의 말을 위에 두고(라룹이 귀띔 카드는 시트가 대화창 위에 따로 띄운다), 한 줄 도우미 툴바(표현 힌트·라룹이 찬스·글자 수)와 한 줄 전송 바로 영어 답장을 쓴다 */
export function NpcComposeView(props: Props) {
  const { session, quote, quoteKoKey, windowHeight, bottomInset, keyboardOpen, draft, pending, loading, atLimit, error,
    hints, closeHint, chance, chanceOpen } = props;
  const quoteScroll = useRef<ScrollView>(null);
  const [hintsOpenState, setHintsOpen] = useState(false);
  const hasHints = hints !== null;
  // 힌트가 사라지면(보내는 중 등) 접은 상태로 돌아간다. 다시 생겨도 접힌 채로 시작한다
  useEffect(() => { if (!hasHints) setHintsOpen(false); }, [hasHints]);
  const hintsOpen = hasHints && hintsOpenState;
  const quoteKo = quote?.ko?.trim() || null;
  const quoteKoOpen = quoteKo !== null && quoteKoKey === quote?.key;
  const cardOpen = chanceOpen || props.wordCardOpen;
  const quoteMax = composeQuoteMaxHeight(windowHeight, bottomInset, keyboardOpen, cardOpen);
  // 키보드와 위 카드가 함께면 대사 두 줄만 남긴다. 번역 보기 칩은 키보드가 내려가면 돌아온다
  const quoteCompact = keyboardOpen && cardOpen;
  // 글자 수는 키보드가 닫혀 있으면 늘, 떠 있으면 한도에 가까워졌을 때만 보인다
  const showCount = !keyboardOpen || (!pending && draft.length >= COUNT_SHOWN_FROM);
  return (
    <>
      {/* 머리는 '‹ 돌아가기'와 가운데 제목만 둔다. 라룹이 찬스는 입력 칸 위 툴바로 옮겼다 */}
      <NpcComposeHead title="답장 쓰기" onBack={props.onBack} />
      {quote ? <View testID="npc-mission-compose" style={styles.composeMiddle}>
        {/* 긴 질문은 이 칸 안에서 스크롤한다(픽셀 maxHeight). 이름은 대화창 이름표에 있으니 대사부터 읽히게 두고,
            번역 보기 칩은 스크롤 밖 아래 오른쪽에 고정한다 */}
        <View style={styles.quoteBox}>
          {/* 질문이 바뀌거나 칸 크기가 바뀌면(키보드 열림·닫힘, 안드로이드 첫 배치) 이전 스크롤 자리가 남아 첫 줄이 위로 잘려 보이지 않게
              맨 위로 되돌린다. 번역을 펼친 동안에는 펼친 번역 쪽으로 내려간 자리를 지킨다 */}
          <ScrollView key={quote.key} ref={quoteScroll} testID="npc-mission-compose-quote" keyboardShouldPersistTaps="handled" nestedScrollEnabled
            showsVerticalScrollIndicator
            onLayout={() => { if (!quoteKoOpen) quoteScroll.current?.scrollTo({ y: 0, animated: false }); }}
            onContentSizeChange={() => { if (!quoteKoOpen) quoteScroll.current?.scrollTo({ y: 0, animated: false }); }}
            style={[styles.quoteScroll, { maxHeight: quoteMax - (quoteKo && !quoteCompact ? COMPOSE_QUOTE_CHIP_ROW : 0) }]}
            contentContainerStyle={styles.quote}>
            <TappableEnglishText text={quote.en} style={styles.body} selectedWord={props.selectedWord}
              onWordPress={(word) => props.onWordPress(word, quote.en, quote.ko)} />
            {quoteKoOpen && quoteKo ? (
              <TranslationText key={quote.key} text={quoteKo}
                onLayout={(event) => quoteScroll.current?.scrollTo({ y: event.nativeEvent.layout.y, animated: true })} />
            ) : null}
          </ScrollView>
          {quoteKo && !quoteCompact ? (
            <View style={styles.quoteFoot}>
              <TranslationChip visible={quoteKoOpen} onPress={() => {
                closeHint();
                props.onToggleQuoteKo(quoteKoOpen ? null : quote.key);
              }} />
            </View>
          ) : null}
        </View>
      </View> : null}
      <View style={styles.composer}>
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        {/* 입력 칸 바로 위 한 줄 도우미 툴바: 왼쪽 보조 칩(표현 힌트·라룹이 찬스), 오른쪽 끝 글자 수(따로 아래 줄을 쓰지 않는다) */}
        <View testID="npc-compose-toolbar" style={styles.toolbar}>
          <View style={styles.toolbarChips}>
            {/* 사과·타깃·추천 표현은 '표현 힌트' 칩 하나에 접어 두고 원할 때만 연다. 모든 칩을 눌러 뜻을 본다 */}
            {hints ? (
              <View testID={hints.testID}>
                <ExpressionHintChip open={hintsOpen} onPress={() => {
                  if (hintsOpen) hints.onCollapse();
                  else hints.onExpand();
                  setHintsOpen(!hintsOpen);
                }} />
              </View>
            ) : null}
            <NpcLaroopChip label={chance ? "라룹이 힌트" : "라룹이 찬스"} open={chanceOpen} onPress={props.onToggleChance} />
          </View>
          {showCount ? (
            <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.count}>{pending ? 0 : draft.length} / {MAX_LENGTH}자</Text>
          ) : null}
        </View>
        {/* 펼친 표현 힌트 레일은 툴바 바로 아래, 입력 칸 위에 전체 너비로 둔다 */}
        {hints && hintsOpen ? <View testID="npc-compose-hint-rail">{hints.rail}</View> : null}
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
      </View>
    </>
  );
}
