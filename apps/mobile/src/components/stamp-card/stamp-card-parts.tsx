import { Fragment, useState, type ReactNode } from "react";
import { SymbolView } from "expo-symbols";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import {
  animateLayoutChange,
  useHighlighterSweep,
  type ArrivalMotion
} from "@/components/loop-card/card-motion";
import Panel from "@/components/loop-card/panel";
import { canBuildCoachMoveDiff, trimText } from "@/components/practice-feedback/feedback-helpers";
import type { IndexedLanguageCorrection } from "@/components/practice-feedback/feedback-view";
import type { LanguageFixAnswerReveal } from "@/components/practice-feedback/use-language-fix-reveal";
import { buildInlineFeedbackSegments } from "@/lib/inline-feedback";
import type { FeedbackLanguageCorrection } from "@/lib/types";
import type { AnswerAttemptView } from "./use-answer-attempt-views";
import { colors, minTouch } from "@/theme/loop-card";
import { AttemptArrow, PreviousMissionResultRow, StrengthLine } from "./stamp-card-mission";
import { FoldIcon } from "./stamp-card-panels";
import { styles } from "./stamp-card-styles";
import type { ChipPhrase } from "./stamp-card-inputs";

// 이 파일은 하위 파일로 나눈 구성 요소를 다시 내보내, 가져오는 쪽 경로(`./stamp-card-parts`)를 그대로 둔다.
// 고칠 곳 표시 글자(DiffText·markedPieces)는 글꼴 검사(tests/text-font.test.ts)가 이 파일 이름으로 예외를 두므로 여기에 둔다.
export { EmptyStatePanel, Fold } from "./stamp-card-panels";
export { PinnedQuestionBar, QuestionStampCard, StampProgressCard } from "./stamp-card-header";
export { LONG_WAIT_STAGES, LoadingBubble, PROGRESS_STEPS, progressStepFor } from "./stamp-card-loading";
export { AttemptArrow, MissionBubble, PreviousMissionResultRow, StrengthLine } from "./stamp-card-mission";
export { AnswerField, PhraseChips, PlusDivider, type ChipPhrase } from "./stamp-card-inputs";

/**
 * 쓰기 칸 아래의 '작문 취소': 하단 주 버튼과 시선이 겨루지 않게 배경·테두리 없는 글자 링크로 둔다.
 * 누르는 영역은 48dp를 지킨다(DESIGN.md The 48 Rule)
 */
export function TextLinkButton({
  label,
  onPress,
  loading = false,
  disabled = false,
  accessibilityHint,
  testID = "cancel-writing-link"
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
  testID?: string;
}) {
  const blocked = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: blocked, busy: loading }}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => [styles.textLink, blocked ? styles.textLinkBlocked : null, pressed ? styles.pressed : null]}
      testID={testID}
    >
      {loading ? <ActivityIndicator color={colors.inkMute} size="small" /> : null}
      <Text style={styles.textLinkText}>{label}</Text>
    </Pressable>
  );
}

export function LastAnswerBlock({
  attempts,
  submittedCount,
  markedLatest = null,
  showRevisedQuote = false,
  answerReveal,
  strengthElsewhere = false,
  collapsedByDefault = false,
  resultElsewhere = false,
  fixDetail = null,
  arrival = null
}: {
  /** 넘겨 볼 수 있는 차수. 차수 순이고 마지막이 지금 차수다 */
  attempts: AnswerAttemptView[];
  /** 지금까지 제출한 차수 수. 둘 이상일 때만 화살표를 둔다 */
  submittedCount: number;
  /** 지금 차수 답에 고칠 곳을 표시할 때: 지금 답(before)과 고친 답(after). 지금 차수를 볼 때만 쓴다 */
  markedLatest?: { before: string; after: string } | null;
  /** 문장 교정 미션에서는 인용 바로 아래에 고친 문장도 보인다 */
  showRevisedQuote?: boolean;
  answerReveal?: LanguageFixAnswerReveal;
  /**
   * 지금 차수의 잘한 점을 이 묶음 밖에 따로 둘 때 참.
   * 다른 차수로 넘기면 그 차수의 잘한 점은 여기 보인다
   */
  strengthElsewhere?: boolean;
  collapsedByDefault?: boolean;
  /** 지금 차수의 지난 미션 결과를 묶음 밖에 따로 둘 때 참 */
  resultElsewhere?: boolean;
  /** 지금 차수의 비교와 교정. 지금 차수를 볼 때만 보인다 */
  fixDetail?: ReactNode;
  /** 피드백이 그 자리에 도착했을 때: 고칠 곳 표시를 형광펜처럼 긋고, 지난 미션 해결 체크를 그린다(지금 차수만) */
  arrival?: { motion: ArrivalMotion | null; delay: number } | null;
}) {
  const latest = attempts[attempts.length - 1] ?? null;
  const [selectedAttemptNo, setSelectedAttemptNo] = useState<number | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const selectedIndex = attempts.findIndex((item) => item.attemptNo === selectedAttemptNo);
  const index = selectedIndex >= 0 ? selectedIndex : attempts.length - 1;
  const current = attempts[index] ?? null;
  if (!current || !latest) {
    // 넘겨 볼 차수가 없어도 세부 교정은 잃지 않는다
    return fixDetail ? <View style={styles.lastAnswer}>{fixDetail}</View> : null;
  }
  const previousAttemptNo = index > 0 ? attempts[index - 1].attemptNo : null;
  const nextAttemptNo = index < attempts.length - 1 ? attempts[index + 1].attemptNo : null;
  const label = current.attemptNo > 0 ? `${current.attemptNo}차에 쓴 답` : "지난 답";
  const latestLabel = latest.attemptNo > 0 ? `${latest.attemptNo}차에 쓴 답` : "지난 답";
  const isMarked = Boolean(markedLatest) && current.attemptNo === latest.attemptNo;
  const isLatestShown = current.attemptNo === latest.attemptNo;
  const toggleLabel =
    showRevisedQuote && Boolean(markedLatest)
      ? `${latestLabel}·형광펜 보기`
      : `${latestLabel} 보기 (해석 포함)`;
  const answerKoText = current.answerKo ? (
    <Text style={styles.lastAnswerKo} testID="last-answer-ko">
      {current.answerKo}
    </Text>
  ) : null;
  return (
    <View style={collapsedByDefault && !isExpanded ? [styles.lastAnswer, styles.lastAnswerCollapsed] : styles.lastAnswer} testID="last-answer">
      {collapsedByDefault ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: isExpanded }}
          style={styles.foldHeader}
          onPress={() => {
            animateLayoutChange();
            setIsExpanded((expanded) => !expanded);
          }}
        >
          <Text style={styles.foldTitle}>{toggleLabel}</Text>
          <FoldIcon open={isExpanded} />
        </Pressable>
      ) : null}
      {!collapsedByDefault || isExpanded ? (
        <>
          {submittedCount > 1 ? (
            <View style={collapsedByDefault ? [styles.lastAnswerHeader, styles.lastAnswerFoldHeader] : styles.lastAnswerHeader}>
              <Text style={[styles.lastAnswerLabel, styles.lastAnswerHeaderLabel]} accessibilityLiveRegion="polite">
                {label}
              </Text>
              <AttemptArrow direction="previous" targetAttemptNo={previousAttemptNo} onPress={setSelectedAttemptNo} />
              <AttemptArrow direction="next" targetAttemptNo={nextAttemptNo} onPress={setSelectedAttemptNo} />
            </View>
          ) : !collapsedByDefault ? (
            <Text style={styles.lastAnswerLabel}>{label}</Text>
          ) : null}
          {markedLatest && isMarked ? (
            <View testID="last-answer-marked">
              <DiffText
                before={markedLatest.before}
                after={markedLatest.after}
                mode="original"
                showInsertMarks={!showRevisedQuote}
                arrival={arrival}
              />
            </View>
          ) : (
            <Text style={styles.lastAnswerText}>{current.answer}</Text>
          )}
          {answerKoText}
          {showRevisedQuote && isMarked && markedLatest ? (
            answerReveal && !answerReveal.context?.fullSentenceRevealed ? (
              <RevealAnswerButton onPress={() => answerReveal.onReveal({ fullSentence: true })} />
            ) : (
              <View style={styles.quoteRevised} testID="last-answer-revised">
                <Text style={styles.swapLabel}>이번에 고친 문장</Text>
                <DiffText before={markedLatest.before} after={markedLatest.after} mode="revised" />
              </View>
            )
          ) : null}
          {fixDetail && isLatestShown ? fixDetail : null}
          {!(resultElsewhere && isLatestShown) ? (
            <PreviousMissionResultRow
              result={current.previousMissionResult}
              arrival={isLatestShown ? arrival : null}
            />
          ) : null}
          {current.strength && !(strengthElsewhere && current.attemptNo === latest.attemptNo) ? (
            <StrengthLine key={current.attemptNo} strength={current.strength} />
          ) : null}
        </>
      ) : null}
    </View>
  );
}

// ---------- 고칠 곳 ----------

/**
 * 고칠 곳 표시(original의 지운 부분)를 앞에서부터 drawn 글자까지만 칠한다. 나머지는 아직 긋지 않은 보통 글자다.
 * 형광펜 긋기 연출(useHighlighterSweep)이 drawn을 0에서 끝까지 늘린다
 */
function markedPieces(text: string, offset: number, drawn: number, key: string) {
  const reach = Math.max(0, Math.min(text.length, drawn - offset));
  if (reach >= text.length) {
    return (
      <Text key={key} style={styles.removedText}>
        {text}
      </Text>
    );
  }
  return (
    <Text key={key}>
      {reach > 0 ? <Text style={styles.removedText}>{text.slice(0, reach)}</Text> : null}
      <Text>{text.slice(reach)}</Text>
    </Text>
  );
}

/** 넣을 자리 표시. 앱 글꼴(줄인 글자 모음)에 없는 기호 대신 칠한 빈칸을 쓴다 */
const INSERT_MARK = "\u00A0\u00A0\u00A0";

/** 넣을 자리 표시 하나. 넣을 말 앞뒤 띄어쓰기를 살려 낱말이 붙어 보이지 않게 한다 */
function insertMarkPiece(addedText: string, offset: number, drawn: number, key: string) {
  const isDrawn = drawn - offset > 0;
  return (
    <Fragment key={key}>
      {/^\s/.test(addedText) ? " " : null}
      <Text testID="insert-mark" style={isDrawn ? styles.insertMark : styles.insertMarkBlank}>
        {INSERT_MARK}
      </Text>
      {/\s$/.test(addedText) ? " " : null}
    </Fragment>
  );
}

export function DiffText({
  before,
  after,
  mode,
  showInsertMarks = true,
  arrival = null
}: {
  before: string;
  after: string;
  mode: "original" | "revised";
  showInsertMarks?: boolean;
  arrival?: { motion: ArrivalMotion | null; delay: number } | null;
}) {
  const segments =
    before && after && before !== after && canBuildCoachMoveDiff(before, after)
      ? buildInlineFeedbackSegments(before, after, null)
      : null;
  const markedTotal =
    mode === "original" && segments
      ? segments.reduce(
          (sum, segment) =>
            sum +
            (segment.kind === "replace"
              ? segment.removed.length
              : segment.kind === "remove"
                ? segment.text.length
                : segment.kind === "add" && showInsertMarks
                  ? INSERT_MARK.length
                  : 0),
          0
        )
      : 0;
  const drawn = useHighlighterSweep(markedTotal, arrival?.motion ?? null, arrival?.delay ?? 0);
  if (segments) {
    let markedOffset = 0;
    if (segments.some((segment) => segment.kind !== "equal")) {
      return (
        <Text style={styles.swapText}>
          {segments.map((segment, index) => {
            const key = `${mode}-${segment.kind}-${index}`;
            if (segment.kind === "equal") {
              return <Text key={key}>{segment.text}</Text>;
            }
            if (segment.kind === "replace") {
              if (mode === "original") {
                const piece = markedPieces(segment.removed, markedOffset, drawn, key);
                markedOffset += segment.removed.length;
                return piece;
              }
              return (
                <Text key={key} style={styles.addedText}>
                  {segment.added}
                </Text>
              );
            }
            if (segment.kind === "remove") {
              if (mode !== "original") {
                return null;
              }
              const piece = markedPieces(segment.text, markedOffset, drawn, key);
              markedOffset += segment.text.length;
              return piece;
            }
            if (segment.kind === "add") {
              if (mode === "revised") {
                return (
                  <Text key={key} style={styles.addedText}>
                    {segment.text}
                  </Text>
                );
              }
              if (!showInsertMarks) {
                return null;
              }
              // 넣기만 하는 교정(of ex-girlfriend → of my ex-girlfriend)도 고칠 곳이다. 지울 글자가 없으니 넣을 자리를 빈 표시로 칠한다
              const piece = insertMarkPiece(segment.text, markedOffset, drawn, key);
              markedOffset += INSERT_MARK.length;
              return piece;
            }
            return null;
          })}
        </Text>
      );
    }
  }
  return <Text style={styles.swapText}>{mode === "original" ? before : after}</Text>;
}

export function RevealAnswerButton({ onPress, accessibilityLabel }: {
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={(minTouch - 36) / 2}
      onPress={onPress}
      style={({ pressed }) => [styles.revealButton, pressed && styles.pressed]}
    >
      <Text style={styles.revealButtonText}>{accessibilityLabel ? "고친 표현 보기" : "고친 문장 전체 보기"}</Text>
    </Pressable>
  );
}

function CorrectionItem({
  item,
  isFocus,
  showLabel,
  divided,
  answerReveal
}: {
  item: IndexedLanguageCorrection;
  isFocus: boolean;
  /** 같은 이름의 교정이 이어질 때 묶음 머리에서 한 번만 이름을 보인다 */
  showLabel: boolean;
  /** 앞에 다른 교정이 있으면 가는 가름줄로 나눈다 */
  divided: boolean;
  answerReveal?: LanguageFixAnswerReveal;
}) {
  const { correction } = item;
  const before = trimText(correction.before);
  const after = trimText(correction.after);
  return (
    <View style={[styles.correction, divided ? styles.correctionDivided : null]}>
      {showLabel ? (
        <Text style={[styles.correctionBadge, isFocus ? styles.correctionBadgeFocus : null]}>{correction.label}</Text>
      ) : null}
      {before || after ? (
        <View style={styles.correctionSwap}>
          {before ? <Text style={styles.correctionBefore}>{correction.before}</Text> : null}
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <SymbolView
              name={{ ios: "arrow.right", android: "arrow_forward", web: "arrow_forward" }}
              size={16}
              weight="semibold"
              tintColor={colors.inkMute}
            />
          </View>
          {after ? (
            answerReveal && !answerReveal.context?.revealedCorrectionIndexes.includes(item.index) ? (
              <RevealAnswerButton
                accessibilityLabel={`${item.index + 1}번째 교정${before ? ` ${before}` : ""}의 고친 표현 보기`}
                onPress={() => answerReveal.onReveal({ indexes: [item.index] })}
              />
            ) : <Text style={styles.correctionAfter}>{correction.after}</Text>
          ) : null}
        </View>
      ) : null}
      <Text style={styles.correctionReason}>{correction.reason}</Text>
    </View>
  );
}

/**
 * 이번 미션의 고칠 곳: 지금 문장과 고친 문장, 이번 미션에 걸린 교정, 이유. 나머지 교정은 접어 둔다.
 * 독립 교정 섹션에서는 가라앉은 면을 쓰고, 상세 화면 안에서는 가름줄로 구분한다.
 */
export function FixBlock({
  before,
  after,
  showComparison,
  isLanguageFix,
  answerReveal,
  focusCorrections,
  hiddenFocusCount,
  areAllFocusVisible,
  onToggleAllFocus,
  otherCorrections,
  isOtherOpen,
  onToggleOther,
  why = "",
  showWhyLabel = false,
  standalone = false,
  hideOriginal = false,
  labels = null
}: {
  before: string;
  after: string;
  showComparison: boolean;
  isLanguageFix: boolean;
  answerReveal?: LanguageFixAnswerReveal;
  focusCorrections: IndexedLanguageCorrection[];
  hiddenFocusCount: number;
  areAllFocusVisible: boolean;
  onToggleAllFocus: () => void;
  otherCorrections: IndexedLanguageCorrection[];
  isOtherOpen: boolean;
  onToggleOther: () => void;
  why?: string;
  showWhyLabel?: boolean;
  standalone?: boolean;
  /** 지금 답을 위 인용에 고칠 곳 표시와 함께 이미 보였으면 '지금' 줄을 빼고 고친 문장만 둔다 */
  hideOriginal?: boolean;
  /** 비교 줄 이름. 기본은 다시 쓰는 중의 '지금' / '이번에 고친 문장'(문장 교정)·'적용'. 지난 기록은 '지금'을 쓰지 않는다 */
  labels?: { original: string; revised: string } | null;
}) {
  const comparisonHere = showComparison && !(hideOriginal && isLanguageFix);
  const hasContent =
    comparisonHere || focusCorrections.length > 0 || otherCorrections.length > 0 || Boolean(why);
  if (!hasContent) {
    return null;
  }

  return (
    <View style={standalone ? [styles.lastAnswer, styles.standaloneFixBlock] : styles.fixBlock} testID="fix-block">
      {standalone ? (
        <Text style={styles.lastAnswerLabel} accessibilityRole="header">이번에 고칠 곳</Text>
      ) : null}
      {showComparison && hideOriginal ? (
        // 문장 교정 미션의 고친 문장은 위 인용 묶음에 보인다
        after && !isLanguageFix ? (
          <View style={styles.revisedFace}>
            <Text style={styles.swapLabel}>적용</Text>
            <DiffText before={before} after={after} mode="revised" />
          </View>
        ) : null
      ) : showComparison ? (
        <View style={styles.swap}>
          {before ? (
            <View style={styles.swapRow}>
              <Text style={styles.swapLabel}>{labels?.original ?? "지금"}</Text>
              <DiffText before={before} after={after} mode="original" showInsertMarks={!isLanguageFix} />
            </View>
          ) : null}
          {after && answerReveal && !answerReveal.context?.fullSentenceRevealed ? (
            <RevealAnswerButton onPress={() => answerReveal.onReveal({ fullSentence: true })} />
          ) : after ? (
            <View style={[styles.swapRow, styles.swapRowAfter]}>
              <Text style={styles.swapLabel}>{labels?.revised ?? (isLanguageFix ? "이번에 고친 문장" : "적용")}</Text>
              <DiffText before={before} after={after} mode="revised" />
            </View>
          ) : null}
        </View>
      ) : null}

      {focusCorrections.length > 0 ? (
        <View style={styles.correctionList}>
          {focusCorrections.map((item, position) => (
            <CorrectionItem
              key={`${item.correction.kind}-${item.correction.before ?? ""}-${item.index}`}
              item={item}
              isFocus
              answerReveal={answerReveal}
              showLabel={position === 0 || focusCorrections[position - 1].correction.label !== item.correction.label}
              divided={position > 0}
            />
          ))}
          {hiddenFocusCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: areAllFocusVisible }}
              onPress={onToggleAllFocus}
              style={styles.textToggle}
            >
              <Text style={styles.textToggleText}>
                {areAllFocusVisible ? "추가 교정 접기" : `교정 ${hiddenFocusCount}개 더 보기`}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {why ? (
        <View style={styles.whyBox}>
          {showWhyLabel ? <Text style={styles.whyLabel}>왜 고치나요</Text> : null}
          <Text style={styles.whyText}>{why}</Text>
        </View>
      ) : null}

      {otherCorrections.length > 0 ? (
        <View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: isOtherOpen }}
            onPress={onToggleOther}
            style={styles.foldHeader}
          >
            <Text style={styles.foldTitle}>{`알아 두면 좋은 것 ${otherCorrections.length}개`}</Text>
            <FoldIcon open={isOtherOpen} />
          </Pressable>
          {isOtherOpen ? (
            <View style={styles.correctionList}>
              {otherCorrections.map((item, position) => (
                <CorrectionItem
                  key={`${item.correction.kind}-${item.correction.before ?? ""}-${item.index}`}
                  item={item}
                  isFocus={false}
                  answerReveal={answerReveal}
                  showLabel={position === 0 || otherCorrections[position - 1].correction.label !== item.correction.label}
                  divided={position > 0}
                />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

// ---------- 완료 화면: 대표 업그레이드 표현 & 관용 통과 비차단 팁 ----------

export const MINOR_TIPS_TITLE = "다음엔 이 한 가지만 챙겨 봐요";

export function FeaturedRefinementCard({
  phrase,
  isSaved = false,
  isSaving = false,
  onToggleSave
}: {
  phrase: ChipPhrase;
  isSaved?: boolean;
  isSaving?: boolean;
  onToggleSave?: () => void;
}) {
  const [isExampleOpen, setIsExampleOpen] = useState(false);
  const meaningKo = trimText(phrase.meaningKo);
  const guidanceKo = trimText(phrase.guidanceKo);
  const exampleEn = trimText(phrase.exampleEn);
  const hasExample = Boolean(exampleEn);

  const bodyContent = (
    <>
      <Text style={styles.featuredRefinementLabel}>추천 표현</Text>
      <Text style={styles.featuredRefinementPhrase}>{phrase.phrase}</Text>
      {meaningKo ? <Text style={styles.featuredRefinementMeaning}>{meaningKo}</Text> : null}
      {guidanceKo ? (
        <Text
          style={styles.featuredRefinementGuidance}
          numberOfLines={hasExample && !isExampleOpen ? 1 : undefined}
        >
          {guidanceKo}
        </Text>
      ) : null}
      {hasExample ? (
        <View style={styles.featuredRefinementHintRow}>
          <Text style={styles.featuredRefinementHint}>{isExampleOpen ? "예문 접기" : "예문 보기"}</Text>
          <FoldIcon open={isExampleOpen} />
        </View>
      ) : null}
    </>
  );

  return (
    <Panel
      tone="flat"
      testID="featured-refinement"
      style={[styles.featuredRefinement, isSaved ? styles.featuredRefinementSaved : null]}
    >
      <View style={styles.featuredRefinementRow}>
        {hasExample ? (
          <Pressable
            testID="featured-refinement-toggle"
            accessibilityRole="button"
            accessibilityLabel={meaningKo ? `${phrase.phrase}, ${meaningKo}` : phrase.phrase}
            accessibilityHint={isExampleOpen ? "예문을 접어요" : "예문을 펼쳐 봐요"}
            accessibilityState={{ expanded: isExampleOpen }}
            onPress={() => {
              animateLayoutChange();
              setIsExampleOpen((current) => !current);
            }}
            style={({ pressed }) => [styles.featuredRefinementBody, pressed ? styles.pressed : null]}
          >
            {bodyContent}
          </Pressable>
        ) : (
          <View style={styles.featuredRefinementBody}>{bodyContent}</View>
        )}
        {onToggleSave ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isSaved ? `${phrase.phrase} 저장 취소` : `${phrase.phrase} 저장`}
            accessibilityState={{ disabled: isSaving, selected: isSaved }}
            disabled={isSaving}
            onPress={onToggleSave}
            style={({ pressed }) => [styles.featuredRefinementSave, pressed ? styles.pressed : null]}
          >
            <View
              testID="featured-refinement-save-face"
              style={[
                styles.featuredRefinementSaveFace,
                isSaved ? styles.featuredRefinementSaveFaceSaved : null
              ]}
            >
              {isSaving ? (
                <ActivityIndicator color={colors.inkSoft} size="small" />
              ) : (
                <SymbolView
                  name={{
                    ios: isSaved ? "bookmark.fill" : "bookmark",
                    android: isSaved ? "bookmark" : "bookmark_border",
                    web: isSaved ? "bookmark" : "bookmark_border"
                  }}
                  size={14}
                  weight="semibold"
                  tintColor={isSaved ? colors.added : colors.ink}
                />
              )}
            </View>
          </Pressable>
        ) : null}
      </View>
      {hasExample && isExampleOpen ? (
        <View style={styles.featuredRefinementExampleBox} testID="featured-refinement-example">
          <Text style={styles.featuredRefinementExampleLabel}>예문</Text>
          <Text style={styles.featuredRefinementExample}>{exampleEn}</Text>
        </View>
      ) : null}
    </Panel>
  );
}

export function MinorTipsBlock({
  tips,
  variant = "standalone"
}: {
  tips: FeedbackLanguageCorrection[];
  variant?: "standalone" | "inline";
}) {
  if (tips.length === 0) {
    return null;
  }

  return (
    <View
      testID="minor-tips"
      style={variant === "inline" ? styles.minorTipsInline : styles.minorTipsStandalone}
    >
      <Text style={styles.minorTipsTitle}>{MINOR_TIPS_TITLE}</Text>
      {tips.map((tip, index) => {
        const before = trimText(tip.before);
        const after = trimText(tip.after);
        const reason = trimText(tip.reason);
        return (
          <View
            key={`${tip.kind}-${before}-${after}-${index}`}
            style={[styles.minorTipItem, index > 0 ? styles.minorTipDivided : null]}
          >
            {before || after ? (
              <View style={styles.correctionSwap}>
                {before ? <Text style={styles.correctionBefore}>{before}</Text> : null}
                {before && after ? (
                  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <SymbolView
                      name={{ ios: "arrow.right", android: "arrow_forward", web: "arrow_forward" }}
                      size={16}
                      weight="semibold"
                      tintColor={colors.inkMute}
                    />
                  </View>
                ) : null}
                {after ? <Text style={styles.correctionAfter}>{after}</Text> : null}
              </View>
            ) : null}
            {reason ? <Text style={styles.correctionReason}>{reason}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

