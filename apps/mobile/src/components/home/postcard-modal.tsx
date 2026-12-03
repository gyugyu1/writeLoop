import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import SheetModal from "@/components/sheet-modal";
import { LoopCoinFlight, useLoopRewardMotion } from "@/components/loop-card/loop-coin-flight";
import PillButton from "@/components/loop-card/pill-button";
import { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import { BalancePill } from "@/components/loop-card/top-pill-bar";
import { TranslationToggle } from "@/components/translation-toggle";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import { useNpcSavedExpressions } from "./use-npc-saved-expressions";
import { getLoopPoints, openTodayVillagePostcard } from "@/lib/api";
import type { VillagePostcard } from "@/lib/types";
import { postcardDateLabel, postcardReward, postcardSender } from "@/lib/village-postcard";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

type Props = {
  visible: boolean;
  userId: number | null;
  onClose: () => void;
  /** 첫 개봉(또는 응답을 잃은 뒤 재조회)으로 알게 된 룹 잔액. 홈의 잔액을 이 값으로 바꾼다 */
  onBalance: (balance: number) => void;
  /** 엽서를 열었다(자정을 넘겨 새 엽서가 왔어도 그 엽서). 홈의 미개봉 배지를 끄는 데 쓴다 */
  onOpened: (postcard: VillagePostcard) => void;
};

/** 올리버의 아침 우체통 엽서 창. 로비 우체통 버튼과 마을 올리버 집 앞 우체통이 같은 창을 연다. */
export default function PostcardModal({ visible, userId, onClose, onBalance, onOpened }: Props) {
  // 창을 닫은 뒤 늦게 온 응답·계정이 바뀐 뒤의 응답은 버린다
  const account = useRef(0);
  // 열기 요청이 응답 없이 실패했으면, 서버에는 적립됐을 수 있다. 다음에 성공하면 잔액을 다시 읽는다
  const lostResponse = useRef(false);
  useLayoutEffect(() => () => {
    account.current += 1;
    lostResponse.current = false;
  }, [userId]);
  if (!visible || userId === null) return null;

  const balanceFromServer = (balance: number, generation: number) => {
    if (generation === account.current) onBalance(balance);
  };

  return (
    <SheetModal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <PostcardContent key={userId} userId={userId} account={account} lostResponse={lostResponse}
        onClose={onClose} onBalance={balanceFromServer} onOpened={onOpened} />
    </SheetModal>
  );
}

type ContentProps = {
  userId: number;
  account: { current: number };
  lostResponse: { current: boolean };
  onClose: () => void;
  onBalance: (balance: number, generation: number) => void;
  onOpened: (postcard: VillagePostcard) => void;
};

function PostcardContent({ userId, account, lostResponse, onClose, onBalance, onOpened }: ContentProps) {
  const insets = useSafeAreaInsets();
  const request = useRef(0);
  const sheetRef = useRef<View>(null);
  const balanceRef = useRef<View>(null);
  const [postcard, setPostcard] = useState<VillagePostcard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // 첫 개봉에서 쌓인 룹(재개봉이면 null이라 배너·연출·덧셈이 없다)
  const [reward, setReward] = useState<{ earned: number; balance: number } | null>(null);
  const saves = useNpcSavedExpressions(userId, "VILLAGE_POSTCARD");
  const { shownBalance, flight, clearFlight, chipStyle } = useLoopRewardMotion({
    balance: reward?.balance ?? null, earned: reward?.earned ?? 0, toRef: balanceRef, rootRef: sheetRef
  });

  const load = useCallback(async () => {
    const id = ++request.current;
    const generation = account.current;
    setLoading(true);
    setError("");
    try {
      const response = await openTodayVillagePostcard();
      // 창을 닫은 뒤에 온 응답이어도 룹은 이미 쌓였으니 홈의 잔액·배지는 맞춘다(계정이 바뀌었으면 버린다)
      if (generation !== account.current) return;
      const earned = postcardReward(response.loopReward);
      onOpened(response.postcard);
      if (earned) {
        lostResponse.current = false;
        onBalance(earned.balance, generation);
      } else if (lostResponse.current) {
        // 앞선 열기 응답을 잃었다면 이미 적립됐을 수 있어 잔액을 서버에서 다시 읽는다
        lostResponse.current = false;
        void Promise.resolve().then(() => getLoopPoints()).then((summary) => {
          if (summary) onBalance(summary.balance, generation);
        }).catch(() => undefined);
      }
      if (id !== request.current) return;
      setPostcard(response.postcard);
      setReward(earned);
    } catch {
      if (generation === account.current) lostResponse.current = true;
      if (id !== request.current) return;
      setError("엽서를 열지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [account, lostResponse, onBalance, onOpened]);

  useLayoutEffect(() => {
    void load();
    return () => { request.current += 1; };
  // 창이 열릴 때 한 번만 연다(onOpened·onBalance는 홈이 바뀌어도 같은 동작이다)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sender = postcard ? postcardSender(postcard.senderId) : null;
  const suggestion = postcard?.suggestedExpression ?? null;
  const key = suggestion ? normalizeExpressionKey(suggestion.expression) : "";
  const saved = saves.savedKeys.has(key);
  const saving = saves.savingKeys.has(key);
  const saveError = saves.errors[key];

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="엽서 닫기" onPress={onClose} style={styles.backdrop} />
      <View ref={sheetRef} collapsable={false} accessibilityViewIsModal testID="postcard-modal"
        style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
        <View style={sheetHeaderRow}>
          <SheetCloseButton onPress={onClose} />
          <Text style={styles.heading} accessibilityRole="header">오늘의 엽서</Text>
          {reward && shownBalance !== null ? (
            <Animated.View style={chipStyle}>
              <BalancePill balance={shownBalance} title="오늘의 엽서" pillRef={balanceRef} />
            </Animated.View>
          ) : null}
        </View>
        <ScrollView testID="postcard-scroll" contentContainerStyle={styles.content}>
          {loading ? <ActivityIndicator accessibilityLabel="엽서 여는 중" color={colors.ink} /> : null}
          {reward ? (
            <View accessibilityLiveRegion="polite" testID="postcard-reward-banner" style={styles.reward}>
              <Text style={styles.rewardText}>+{reward.earned}룹 쌓였어요!</Text>
              <Text style={styles.detail}>오늘의 엽서를 처음 열었어요.</Text>
            </View>
          ) : null}
          {postcard && sender ? (
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.sender}>{sender.name} · {sender.role}</Text>
                <Text style={styles.detail}>{postcardDateLabel(postcard.postcardDate)}</Text>
              </View>
              <Text style={styles.english}>{postcard.messageEn}</Text>
              <TranslationToggle translation={postcard.messageKo} />
            </View>
          ) : null}
          {postcard && suggestion ? (
            <View style={styles.suggestion}>
              <Text style={styles.caption}>오늘의 표현</Text>
              <Text style={styles.expression}>{suggestion.expression}</Text>
              {suggestion.meaningKo ? <Text style={styles.detail}>{suggestion.meaningKo}</Text> : null}
              {suggestion.exampleEn ? <Text style={styles.example}>{suggestion.exampleEn}</Text> : null}
              {saved ? (
                <Text accessibilityRole="text" style={styles.savedLabel}>✓ 저장됨</Text>
              ) : (
                <Pressable accessibilityRole="button" accessibilityLabel={`${suggestion.expression} 표현 저장`}
                  accessibilityState={{ disabled: saving, busy: saving }} disabled={saving}
                  style={[styles.saveButton, saving && styles.saveButtonBusy]} onPress={() => saves.onSave(suggestion)}>
                  <Text style={styles.saveButtonText}>{saving ? "저장 중…" : "표현 저장"}</Text>
                </Pressable>
              )}
              {saveError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{saveError}</Text> : null}
            </View>
          ) : null}
          {!postcard && error ? (
            <>
              <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
              <PillButton label="다시 열기" onPress={() => void load()} />
            </>
          ) : null}
        </ScrollView>
        {reward && flight ? <LoopCoinFlight {...flight} earned={reward.earned} onDone={clearFlight} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.scrim },
  sheet: { maxHeight: "80%", backgroundColor: colors.panel, borderColor: colors.line, borderWidth: lineWidth,
    borderTopLeftRadius: radius.panel, borderTopRightRadius: radius.panel, padding: space.lg, gap: space.md },
  content: { gap: space.md, paddingBottom: space.sm },
  heading: { ...type.guide, color: colors.ink, flexShrink: 1 },
  card: { backgroundColor: colors.paper, borderColor: colors.line, borderWidth: lineWidth, borderRadius: radius.field,
    padding: space.md, gap: space.sm },
  cardHead: { gap: space.xs },
  sender: { ...type.title, color: colors.ink },
  english: { ...type.question, color: colors.ink },
  detail: { ...type.label, color: colors.inkSoft },
  caption: { ...type.caption, color: colors.inkSoft },
  reward: { backgroundColor: colors.highlight, borderRadius: radius.field, padding: space.md, gap: space.xs },
  rewardText: { ...type.guide, color: colors.accentInk },
  suggestion: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.md, gap: space.xs },
  expression: { ...type.title, color: colors.ink },
  example: { ...type.body, color: colors.ink },
  saveButton: { alignSelf: "flex-start", minHeight: minTouch, justifyContent: "center", borderColor: colors.ink,
    borderWidth: lineWidth, borderRadius: radius.chip, paddingHorizontal: space.md },
  saveButtonBusy: { opacity: 0.5 },
  saveButtonText: { ...type.label, color: colors.ink },
  savedLabel: { ...type.label, color: colors.ink, alignSelf: "flex-start", minHeight: minTouch, textAlignVertical: "center" },
  error: { ...type.label, color: colors.removed }
});
