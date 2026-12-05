import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import SheetModal from "@/components/sheet-modal";
import { LoopCoinFlight, useLoopRewardMotion } from "@/components/loop-card/loop-coin-flight";
import PillButton from "@/components/loop-card/pill-button";
import { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import { BalancePill } from "@/components/loop-card/top-pill-bar";
import { TranslationToggle } from "@/components/translation-toggle";
import VillageNotebookPanel from "@/components/village-notebook/village-notebook-panel";
import { PostcardExpression } from "./postcard-expression";
import { useNpcSavedExpressions } from "./use-npc-saved-expressions";
import { getLoopPoints, openTodayVillagePostcard } from "@/lib/api";
import { playSfx } from "@/lib/audio/sfx";
import type { VillagePostcard } from "@/lib/types";
import { postcardDateLabel, postcardReward, postcardSender, stampCollectionRewardOf } from "@/lib/village-postcard";
import { colors, lineWidth, radius, space, type } from "@/theme/loop-card";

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
  // 이웃 수첩은 같은 시트 창 안에서 엽서와 바꿔 보인다(창 위에 창을 겹쳐 열지 않는다)
  // 어느 계정이 연 수첩인지 기억해, 계정이 바뀌면 앞 계정의 수첩이 닫힌 채 새 엽서가 열린다
  const [notebookFor, setNotebookFor] = useState<number | null>(null);
  const notebookOpen = notebookFor !== null && notebookFor === userId;
  const setNotebookOpen = useCallback((open: boolean) => setNotebookFor(open ? userId : null), [userId]);
  useLayoutEffect(() => () => {
    account.current += 1;
    lostResponse.current = false;
  }, [userId]);
  useEffect(() => {
    if (!visible) setNotebookFor(null);
  }, [visible]);
  if (!visible || userId === null) return null;

  const balanceFromServer = (balance: number, generation: number) => {
    if (generation === account.current) onBalance(balance);
  };

  return (
    <SheetModal visible transparent animationType="slide" statusBarTranslucent navigationBarTranslucent
      onRequestClose={() => (notebookOpen ? setNotebookOpen(false) : onClose())}>
      <PostcardContent key={userId} userId={userId} account={account} lostResponse={lostResponse}
        notebookOpen={notebookOpen} onNotebook={setNotebookOpen}
        onClose={onClose} onBalance={balanceFromServer} onOpened={onOpened} />
    </SheetModal>
  );
}

type ContentProps = {
  userId: number;
  account: { current: number };
  lostResponse: { current: boolean };
  notebookOpen: boolean;
  onNotebook: (open: boolean) => void;
  onClose: () => void;
  onBalance: (balance: number, generation: number) => void;
  onOpened: (postcard: VillagePostcard) => void;
};

function PostcardContent({ userId, account, lostResponse, notebookOpen, onNotebook, onClose, onBalance, onOpened }: ContentProps) {
  const insets = useSafeAreaInsets();
  const request = useRef(0);
  const sheetRef = useRef<View>(null);
  const balanceRef = useRef<View>(null);
  const [postcard, setPostcard] = useState<VillagePostcard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // 이번 응답에서 쌓인 룹: 첫 개봉 +5와 우표 완성 단계 보너스(6종 +50, 9종 +80)는 따로 알리고, 잔액은 둘이 같은 최종 잔액이다(재개봉이면 null)
  const [reward, setReward] = useState<{ postcard: number; stamp: number; balance: number } | null>(null);
  const saves = useNpcSavedExpressions(userId, "VILLAGE_POSTCARD");
  const { shownBalance, flight, clearFlight, chipStyle } = useLoopRewardMotion({
    balance: reward?.balance ?? null, earned: reward ? reward.postcard + reward.stamp : 0, toRef: balanceRef, rootRef: sheetRef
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
      const postcardEarned = postcardReward(response.loopReward);
      const stampEarned = stampCollectionRewardOf(response.stampCollectionReward);
      // 지갑은 이번 응답의 최종 잔액으로 한 번만 바꾼다(보상액을 잔액에 다시 더하지 않는다)
      const balance = stampEarned?.balance ?? postcardEarned?.balance ?? null;
      const earned = balance === null ? null : { postcard: postcardEarned?.earned ?? 0, stamp: stampEarned?.earned ?? 0, balance };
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
      playSfx("postcardOpen");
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

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="엽서 닫기" onPress={onClose} style={styles.backdrop} />
      {notebookOpen ? (
        <VillageNotebookPanel userId={userId} onClose={() => onNotebook(false)}
          onBalance={(balance) => onBalance(balance, account.current)} />
      ) : null}
      {/* 수첩을 보는 동안에도 엽서 화면(보상 배너·연출 상태)은 지우지 않고 가려 둔다 */}
      <View ref={sheetRef} collapsable={false} accessibilityViewIsModal={!notebookOpen} testID="postcard-modal"
        style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, space.lg) }, notebookOpen && styles.hidden]}>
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
          {reward && reward.postcard > 0 ? (
            <View accessibilityLiveRegion="polite" testID="postcard-reward-banner" style={styles.reward}>
              <Text style={styles.rewardText}>+{reward.postcard}룹 쌓였어요!</Text>
              <Text style={styles.detail}>오늘의 엽서를 처음 열었어요.</Text>
            </View>
          ) : null}
          {reward && reward.stamp > 0 ? (
            <View accessibilityLiveRegion="polite" testID="postcard-stamp-banner" style={styles.reward}>
              <Text style={styles.rewardText}>우표 보너스! +{reward.stamp}룹 쌓였어요!</Text>
              <Text style={styles.detail}>서로 다른 이웃의 우표를 모은 단계 보너스예요. 다음 단계는 이웃 수첩 우표북에서 볼 수 있어요.</Text>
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
          {postcard && suggestion ? <PostcardExpression suggestion={suggestion} saves={saves} /> : null}
          {!postcard && error ? (
            <>
              <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
              <PillButton label="다시 열기" onPress={() => void load()} />
            </>
          ) : null}
        </ScrollView>
        {!loading ? <PillButton label="우표북 · 보관함 보기" onPress={() => onNotebook(true)} /> : null}
        {reward && flight ? <LoopCoinFlight {...flight} earned={reward.postcard + reward.stamp} onDone={clearFlight} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.scrim },
  sheet: { maxHeight: "80%", backgroundColor: colors.panel, borderColor: colors.line, borderWidth: lineWidth,
    borderTopLeftRadius: radius.panel, borderTopRightRadius: radius.panel, padding: space.lg, gap: space.md },
  hidden: { display: "none" },
  content: { gap: space.md, paddingBottom: space.sm },
  heading: { ...type.guide, color: colors.ink, flexShrink: 1 },
  card: { backgroundColor: colors.paper, borderColor: colors.line, borderWidth: lineWidth, borderRadius: radius.field,
    padding: space.md, gap: space.sm },
  cardHead: { gap: space.xs },
  sender: { ...type.title, color: colors.ink },
  english: { ...type.question, color: colors.ink },
  detail: { ...type.label, color: colors.inkSoft },
  reward: { backgroundColor: colors.highlight, borderRadius: radius.field, padding: space.md, gap: space.xs },
  rewardText: { ...type.guide, color: colors.accentInk },
  error: { ...type.label, color: colors.removed }
});
