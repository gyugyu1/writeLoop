import { Fragment, useState, type ReactNode } from "react";
import { SymbolView } from "expo-symbols";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import {
  useHighlighterSweep,
  type ArrivalMotion
} from "@/components/loop-card/card-motion";
import { canBuildCoachMoveDiff, trimText } from "@/components/practice-feedback/feedback-helpers";
import type { IndexedLanguageCorrection } from "@/components/practice-feedback/feedback-view";
import { buildInlineFeedbackSegments } from "@/lib/inline-feedback";
import type { AnswerAttemptView } from "./use-answer-attempt-views";
import { colors, minTouch } from "@/theme/loop-card";
import { AttemptArrow, PreviousMissionResultRow, StrengthLine } from "./stamp-card-mission";
import { FoldIcon } from "./stamp-card-panels";
import { styles } from "./stamp-card-styles";

// 이 파일은 하위 파일로 나눈 구성 요소를 다시 내보내, 가져오는 쪽 경로(`./stamp-card-parts`)를 그대로 둔다.
// 고칠 곳 표시 글자(DiffText·markedPieces)는 글꼴 검사(tests/text-font.test.ts)가 이 파일 이름으로 예외를 두므로 여기에 둔다.
export { EmptyStatePanel, Fold } from "./stamp-card-panels";
export { PinnedQuestionBar, QuestionStampCard, StampProgressCard } from "./stamp-card-header";
export { LONG_WAIT_STAGES, LoadingBubble, PROGRESS_STEPS, progressStepFor } from "./stamp-card-loading";
export { AttemptArrow, MissionBubble, PreviousMissionResultRow, StrengthLine } from "./stamp-card-mission";
export { AnswerField, KeyboardPhraseStrip, PhraseChips, type ChipPhrase } from "./stamp-card-inputs";

/**
 * 쓰기 칸 아래의 '작문 취소': 하단 주 버튼과 시선이 겨루지 않게 배경·테두리 없는 글자 링크로 둔다.
 * 누르는 영역은 48dp를 지킨다(DESIGN.md The 48 Rule)
 */
export function TextLinkButton({
  label,
  onPress,
  loading = false,
  disabled = false
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}) {
  const blocked = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: blocked, busy: loading }}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => [styles.textLink, blocked ? styles.textLinkBlocked : null, pressed ? styles.pressed : null]}
      testID="cancel-writing-link"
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
  sentenceReveal = null,
  strengthElsewhere = false,
  fixDetail = null,
  fixDetailCollapsible = false,
  arrival = null
}: {
  /** 넘겨 볼 수 있는 차수. 차수 순이고 마지막이 지금 차수다 */
  attempts: AnswerAttemptView[];
  /** 지금까지 제출한 차수 수. 둘 이상일 때만 화살표를 둔다 */
  submittedCount: number;
  /** 지금 차수 답에 고칠 곳을 표시할 때: 지금 답(before)과 고친 답(after). 지금 차수를 볼 때만 쓴다 */
  markedLatest?: { before: string; after: string } | null;
  /**
   * 문장 교정 미션에서 고친 문장 전체를 가려 둘 때: 표시한 문장 바로 아래(인용 묶음 오른쪽 아래)에 '고친 문장 전체 보기'를 두고,
   * 누르면 고친 문장을 그 아래에 보인다. markedLatest가 있고 지금 차수를 볼 때만 쓴다
   */
  sentenceReveal?: { isRevealed: boolean; onReveal: () => void } | null;
  /**
   * 지금 차수의 잘한 점을 이 묶음 밖(다시 쓰기에서는 말풍선과 이 묶음 사이)에 따로 둘 때 참.
   * 다른 차수로 넘기면 그 차수의 잘한 점은 여기 보인다
   */
  strengthElsewhere?: boolean;
  /** 지금 차수의 세부 교정과 이유. 지금 차수를 볼 때만 보인다(교정은 지금 답에 대한 것이다) */
  fixDetail?: ReactNode;
  /**
   * 세부 교정과 이유(fixDetail)를 처음엔 접어 두고, 고칠 곳 표시 인용(빈칸)이나 '고칠 이유 보기'를 누르면 연다.
   * 다시 쓰기 첫 화면에 고칠 곳과 쓰기 칸이 함께 들어오게 한다
   */
  fixDetailCollapsible?: boolean;
  /** 피드백이 그 자리에 도착했을 때: 고칠 곳 표시를 형광펜처럼 긋고, 지난 미션 해결 체크를 그린다(지금 차수만) */
  arrival?: { motion: ArrivalMotion | null; delay: number } | null;
}) {
  const latest = attempts[attempts.length - 1] ?? null;
  const [selectedAttemptNo, setSelectedAttemptNo] = useState<number | null>(null);
  const [isFixDetailOpen, setIsFixDetailOpen] = useState(false);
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
  const isMarked = Boolean(markedLatest) && current.attemptNo === latest.attemptNo;
  const reveal = isMarked && markedLatest ? sentenceReveal : null;
  const isLatestShown = current.attemptNo === latest.attemptNo;
  const toggleFixDetail = () => setIsFixDetailOpen((open) => !open);
  // 다시 쓰기 첫 화면에서는 지난 답의 한국어 해석(2줄)을 접어 두고 '고칠 이유 보기'를 펼칠 때 함께 보인다(쓰기 칸이 먼저 들어오게)
  const foldsAnswerKo = Boolean(fixDetail && fixDetailCollapsible && isLatestShown);
  const answerKoText = current.answerKo ? (
    <Text style={styles.lastAnswerKo} testID="last-answer-ko">
      {current.answerKo}
    </Text>
  ) : null;
  return (
    <View style={styles.lastAnswer} testID="last-answer">
      {submittedCount > 1 ? (
        <View style={styles.lastAnswerHeader}>
          <Text style={[styles.lastAnswerLabel, styles.lastAnswerHeaderLabel]} accessibilityLiveRegion="polite">
            {label}
          </Text>
          <AttemptArrow direction="previous" targetAttemptNo={previousAttemptNo} onPress={setSelectedAttemptNo} />
          <AttemptArrow direction="next" targetAttemptNo={nextAttemptNo} onPress={setSelectedAttemptNo} />
        </View>
      ) : (
        <Text style={styles.lastAnswerLabel}>{label}</Text>
      )}
      {markedLatest && isMarked ? (
        <View testID="last-answer-marked">
          {/* 고칠 곳 표시(빈칸)를 누르면 그 이유가 열린다. 화면 읽기에는 아래 '고칠 이유 보기' 단추가 같은 일을 한다 */}
          <Pressable
            accessible={false}
            disabled={!fixDetailCollapsible || !fixDetail}
            onPress={toggleFixDetail}
            testID="last-answer-marked-text"
          >
            <DiffText before={markedLatest.before} after={markedLatest.after} mode="original" arrival={arrival} />
          </Pressable>
          {/* 보기 단추는 표시한 문장 바로 아래 자기 줄에 둔다 */}
          {reveal && !reveal.isRevealed ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={(minTouch - 36) / 2}
              onPress={reveal.onReveal}
              style={({ pressed }) => [styles.revealButton, styles.quoteRevealButton, pressed ? styles.pressed : null]}
            >
              <Text style={styles.revealButtonText}>고친 문장 전체 보기</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <Text style={styles.lastAnswerText}>{current.answer}</Text>
      )}
      {foldsAnswerKo ? null : answerKoText}
      {reveal?.isRevealed && markedLatest ? (
        <View style={styles.quoteRevised} testID="last-answer-revised">
          <Text style={styles.swapLabel}>이번에 고친 문장</Text>
          <DiffText before={markedLatest.before} after={markedLatest.after} mode="revised" />
        </View>
      ) : null}
      {fixDetail && isLatestShown ? (
        fixDetailCollapsible ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: isFixDetailOpen }}
              onPress={toggleFixDetail}
              style={({ pressed }) => [styles.foldHeader, styles.foldHeaderTight, pressed ? styles.pressed : null]}
              testID="fix-detail-toggle"
            >
              <Text style={styles.foldTitle}>{isFixDetailOpen ? "고칠 이유 접기" : "고칠 이유 보기"}</Text>
              <FoldIcon open={isFixDetailOpen} />
            </Pressable>
            {isFixDetailOpen ? (
              <>
                {answerKoText}
                {fixDetail}
              </>
            ) : null}
          </>
        ) : (
          fixDetail
        )
      ) : null}
      <PreviousMissionResultRow
        result={current.previousMissionResult}
        arrival={current.attemptNo === latest.attemptNo ? arrival : null}
      />
      {current.strength && !(strengthElsewhere && current.attemptNo === latest.attemptNo) ? (
        <StrengthLine key={current.attemptNo} strength={current.strength} />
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
  arrival = null
}: {
  before: string;
  after: string;
  mode: "original" | "revised";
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
                : segment.kind === "add"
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

function CorrectionItem({
  item,
  isFocus,
  hideAnswer,
  onReveal,
  showLabel,
  divided
}: {
  item: IndexedLanguageCorrection;
  isFocus: boolean;
  hideAnswer: boolean;
  onReveal: (index: number) => void;
  /** 같은 이름의 교정이 이어질 때 묶음 머리에서 한 번만 이름을 보인다 */
  showLabel: boolean;
  /** 앞에 다른 교정이 있으면 가는 가름줄로 나눈다 */
  divided: boolean;
}) {
  const { correction, index } = item;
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
          {!after ? null : !hideAnswer ? (
            <Text style={styles.correctionAfter}>{correction.after}</Text>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${index + 1}번째 교정${before ? ` ${before}` : ""}의 고친 표현 보기`}
              onPress={() => onReveal(index)}
              style={({ pressed }) => [styles.revealButton, pressed ? styles.pressed : null]}
            >
              <Text style={styles.revealButtonText}>고친 표현 보기</Text>
            </Pressable>
          )}
        </View>
      ) : null}
      <Text style={styles.correctionReason}>{correction.reason}</Text>
    </View>
  );
}

/**
 * 이번 미션의 고칠 곳: 지금 문장과 고친 문장, 이번 미션에 걸린 교정, 이유. 나머지 교정은 접어 둔다.
 * 지난 답 묶음(LastAnswerBlock) 안, 고칠 곳 표시 바로 아래에 들어간다. 묶음의 가라앉은 면 위라 안쪽에 면을 겹치지 않고 가는 가름줄로만 나눈다
 */
export function FixBlock({
  before,
  after,
  showComparison,
  isLanguageFix,
  isRevisedSentenceRevealed,
  onRevealSentence,
  focusCorrections,
  hiddenFocusCount,
  areAllFocusVisible,
  onToggleAllFocus,
  otherCorrections,
  isOtherOpen,
  onToggleOther,
  revealedIndexes,
  onRevealCorrection,
  why,
  showWhyLabel,
  hideOriginal = false,
  labels = null
}: {
  before: string;
  after: string;
  showComparison: boolean;
  isLanguageFix: boolean;
  isRevisedSentenceRevealed: boolean;
  onRevealSentence: () => void;
  focusCorrections: IndexedLanguageCorrection[];
  hiddenFocusCount: number;
  areAllFocusVisible: boolean;
  onToggleAllFocus: () => void;
  otherCorrections: IndexedLanguageCorrection[];
  isOtherOpen: boolean;
  onToggleOther: () => void;
  revealedIndexes: number[];
  onRevealCorrection: (index: number) => void;
  why: string;
  showWhyLabel: boolean;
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
  const isHidden = (index: number) => isLanguageFix && !revealedIndexes.includes(index);

  return (
    <View style={styles.fixBlock} testID="fix-block">
      {showComparison && hideOriginal ? (
        // 문장 교정 미션의 고친 문장 보기·고친 문장은 위 인용 묶음 안(표시한 문장 바로 아래)에 둔다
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
              <DiffText before={before} after={after} mode="original" />
            </View>
          ) : null}
          {after && isLanguageFix && !isRevisedSentenceRevealed ? (
            <View style={[styles.swapRow, styles.swapRowAfter]}>
              <Pressable
                accessibilityRole="button"
                onPress={onRevealSentence}
                style={({ pressed }) => [styles.revealButton, { alignSelf: "flex-start" }, pressed ? styles.pressed : null]}
              >
                <Text style={styles.revealButtonText}>고친 문장 전체 보기</Text>
              </Pressable>
            </View>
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
              hideAnswer={isHidden(item.index)}
              onReveal={onRevealCorrection}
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
                  hideAnswer={isHidden(item.index)}
                  onReveal={onRevealCorrection}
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

