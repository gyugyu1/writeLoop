import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { HouseUpgradeController } from "@/components/home/use-house-upgrade";
import { useReduceMotion } from "@/components/lobby-hud/use-hud-motion";
import { useOutdoorShop } from "@/components/village-outdoor/use-outdoor-shop";
import LoopCoin from "@/components/loop-card/loop-coin";
import PillButton from "@/components/loop-card/pill-button";
import { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import SheetModal from "@/components/sheet-modal";
import {
  brunoGreeting,
  failureMessage,
  houseLevelLabel,
  houseLevelSpec,
  houseRoomText,
  INTERIOR_SHOP_TABS,
  repaidBrunoLine,
  upgradedBrunoLine,
  type InteriorShopTab
} from "@/lib/interior-shop";
import { formatBalance } from "@/lib/lobby-top-row";
import type { HouseRepayment, HouseUpgradeOrder, HouseUpgradeState } from "@/lib/types/house-upgrade";
import type { VillageOutdoorProduct } from "@/lib/types/village-outdoor";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, CONTROL_MAX_FONT_SCALE, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import OutdoorTab from "./outdoor-tab";
import { Badge, shopText } from "./shop-parts";
import StyleTab from "./style-tab";
import UpgradeTab from "./upgrade-tab";

// 인테리어 공방 창(브루노 상담): 집 증축·잔금 갚기(무이자)·외관 리모델링·벽지·바닥재·마을 야외 소품.
// 3D 로비에서 브루노나 상담대의 '집 꾸미기'를 누르면 홈이 연다(useInteriorShop). 상태·요청은 홈의 useHouseUpgrade가 들고, 이 창은 그리기만 한다.
// - 요청은 한 번에 하나(busy). 도는 동안 모든 버튼이 막혀 같은 요청을 두 번 보내지 않는다.
// - 무언가 바꿨으면 닫을 때 onClose(true)로 알린다(브루노가 놀라며 반긴다).
// - 서버 안내(룹 부족 등)는 그대로 보이고, 요청이 실패해도 창은 그대로 둔다.

export interface InteriorShopSheetProps {
  visible: boolean;
  /** 로그인했는지(집 상태는 계정에 저장한다). */
  signedIn: boolean;
  house: Pick<HouseUpgradeController, "state" | "refresh" | "upgrade" | "repay" | "buyStyle" | "equipStyle">;
  onClose: (changed: boolean) => void;
  /** 야외 소품을 읽거나 샀을 때의 룹 잔액(홈 상단 잔액). */
  onBalance?: (balance: number) => void;
}

type Status = "loading" | "ready" | "error";
type Notice = { tone: "ok" | "error"; text: string };

const LOAD_FAILED = "집 정보를 불러오지 못했어요.";
const SIGNED_OUT = "로그인이 필요해요.";

export default function InteriorShopSheet({ visible, signedIn, house, onClose, onBalance }: InteriorShopSheetProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const state = house.state;
  const [tab, setTab] = useState<InteriorShopTab>("upgrade");
  const [status, setStatus] = useState<Status>("loading");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [brunoLine, setBrunoLine] = useState<string | null>(null);
  const busyRef = useRef<string | null>(null);
  const changedRef = useRef(false);
  const houseRef = useRef(house);
  houseRef.current = house;
  const loadRequest = useRef(0);
  const outdoor = useOutdoorShop({ active: visible && signedIn && status === "ready" && tab === "outdoor", onBalance });
  const outdoorBuyingRef = useRef(false);

  const load = useCallback(() => {
    const request = (loadRequest.current += 1);
    setStatus("loading");
    Promise.resolve()
      .then(() => houseRef.current.refresh())
      .then((fresh) => {
        if (request === loadRequest.current) setStatus(fresh ? "ready" : "error");
      })
      .catch(() => {
        if (request === loadRequest.current) setStatus("error");
      });
  }, []);

  useEffect(() => {
    if (!visible) {
      loadRequest.current += 1;
      return;
    }
    changedRef.current = false;
    setTab("upgrade");
    setNotice(null);
    setBrunoLine(null);
    if (signedIn) load();
  }, [visible, signedIn, load]);

  /** 요청 하나를 보낸다. 다른 요청이 도는 동안은 보내지 않는다. 성공하면 true. */
  const run = useCallback(async (key: string, send: () => Promise<HouseUpgradeState>, onDone: (next: HouseUpgradeState) => string, fallback: string) => {
    if (busyRef.current) return false;
    busyRef.current = key;
    setBusy(key);
    setNotice(null);
    try {
      const next = await send();
      changedRef.current = true;
      setBrunoLine(onDone(next));
      return true;
    } catch (error) {
      setNotice({ tone: "error", text: failureMessage(error, fallback) });
      return false;
    } finally {
      busyRef.current = null;
      setBusy(null);
    }
  }, []);

  const upgrade = useCallback(
    (order: HouseUpgradeOrder, key: string) => run(key, () => houseRef.current.upgrade(order), () => upgradedBrunoLine(houseLevelSpec(order.targetLevel)), "집을 넓히지 못했어요."),
    [run]
  );
  const repay = useCallback(
    (payment: HouseRepayment, key: string) => run(key, () => houseRef.current.repay(payment), (next) => repaidBrunoLine(next.debtRemaining), "잔금을 내지 못했어요."),
    [run]
  );
  const buy = useCallback(
    (styleId: string, key: string) => run(key, () => houseRef.current.buyStyle(styleId), () => "좋은 선택이에요!", "스타일을 사지 못했어요."),
    [run]
  );
  const equip = useCallback(
    (styleId: string, key: string) => run(key, () => houseRef.current.equipStyle(styleId), () => "깔끔하게 바뀌었어요!", "스타일을 바꾸지 못했어요."),
    [run]
  );

  const buyOutdoor = async (product: VillageOutdoorProduct, quantity: number) => {
    if (busyRef.current || outdoorBuyingRef.current) return;
    outdoorBuyingRef.current = true;
    setNotice(null);
    const result = await outdoor.buy(product, quantity);
    outdoorBuyingRef.current = false;
    if (!result) return;
    if (!result.ok) {
      setNotice({ tone: "error", text: result.message });
      return;
    }
    changedRef.current = true;
    setBrunoLine(`좋은 선택이에요! ${product.labelKo} ${quantity}개는 마을 소지품에 넣어 뒀어요.`);
    // 다른 탭이 보는 집 상태의 잔액도 맞춘다
    void Promise.resolve()
      .then(() => houseRef.current.refresh())
      .catch(() => {});
  };

  const close = () => {
    if (busyRef.current || outdoorBuyingRef.current) return;
    onClose(changedRef.current);
  };

  const balance = formatBalance(tab === "outdoor" && outdoor.state ? outdoor.state.balance : state.balance, width);
  const spec = state.house;
  const pendingSpec = state.pendingLevel !== null ? houseLevelSpec(state.pendingLevel) : null;

  return (
    <SheetModal animationType={reduceMotion ? "none" : "slide"} visible={visible} onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[styles.root, { paddingTop: insets.top + 8 }]}>
        <View style={styles.header}>
          <SheetCloseButton onPress={close} />
          <Text accessibilityRole="header" maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.title}>
            인테리어 공방
          </Text>
          {signedIn && status === "ready" ? (
            <View accessible accessibilityLabel={balance.accessibilityLabel} style={styles.balance} testID="shop-balance">
              <LoopCoin />
              <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.balanceText}>
                {balance.text}
              </Text>
            </View>
          ) : null}
        </View>
        {!signedIn ? (
          <View style={styles.center}>
            <Text style={styles.centerText}>{SIGNED_OUT}</Text>
          </View>
        ) : status === "loading" ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.line} />
          </View>
        ) : status === "error" ? (
          <View style={styles.center}>
            <Text style={styles.centerText}>{LOAD_FAILED}</Text>
            <PillButton label="다시 시도" onPress={load} testID="shop-retry" />
          </View>
        ) : (
          <>
            <View style={styles.top}>
              <View style={styles.bubble} testID="bruno-bubble">
                <Text style={shopText.body}>
                  <Text style={styles.speaker}>브루노 </Text>
                  {brunoLine ?? brunoGreeting(state)}
                </Text>
              </View>
              <View style={styles.summary} testID="house-summary">
                <Text style={shopText.title}>{houseLevelLabel(spec)}</Text>
                <Text style={shopText.soft}>{houseRoomText(spec)}</Text>
                {state.debtRemaining > 0 || pendingSpec ? (
                  <View style={styles.badges}>
                    {state.debtRemaining > 0 ? <Badge testID="debt-badge" label={`남은 잔금 ${state.debtRemaining.toLocaleString("ko-KR")}룹`} /> : null}
                    {pendingSpec ? <Badge testID="pending-badge" label={`Lv.${pendingSpec.level} 공사 중`} /> : null}
                  </View>
                ) : null}
              </View>
              <View accessibilityRole="tablist" style={styles.tabs}>
                {INTERIOR_SHOP_TABS.map((entry) => {
                  const selected = entry.id === tab;
                  return (
                    <Pressable
                      key={entry.id}
                      testID={`tab-${entry.id}`}
                      accessibilityRole="tab"
                      accessibilityLabel={entry.label}
                      accessibilityState={{ selected }}
                      onPress={() => setTab(entry.id)}
                      style={[styles.tab, selected && styles.tabSelected]}
                    >
                      <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} numberOfLines={1} style={[styles.tabText, selected && styles.tabTextSelected]}>
                        {entry.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {notice ? (
                <Text accessibilityLiveRegion="polite" testID="shop-notice" style={notice.tone === "error" ? shopText.error : shopText.soft}>
                  {notice.text}
                </Text>
              ) : null}
            </View>
            <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, space.lg) + space.lg }]} keyboardShouldPersistTaps="handled">
              {tab === "upgrade" ? (
                <UpgradeTab state={state} busy={busy} onUpgrade={upgrade} onRepay={repay} />
              ) : tab === "outdoor" ? (
                <OutdoorTab shop={outdoor} onBuy={(product, quantity) => void buyOutdoor(product, quantity)} />
              ) : (
                <StyleTab tab={tab} state={state} busy={busy} onBuy={buy} onEquip={equip} />
              )}
            </ScrollView>
          </>
        )}
      </KeyboardAvoidingView>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ground },
  header: { ...sheetHeaderRow, paddingHorizontal: space.lg, paddingBottom: space.md },
  title: { ...type.guide, color: colors.ink, flexShrink: 1 },
  balance: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 34,
    paddingHorizontal: space.sm + 2,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  balanceText: { ...type.title, color: colors.ink },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.md, paddingHorizontal: space.xl },
  centerText: { ...type.body, color: colors.inkSoft, textAlign: "center" },
  top: { paddingHorizontal: space.lg, gap: space.md },
  bubble: { backgroundColor: colors.paper, borderWidth: lineWidth, borderColor: colors.line, borderRadius: radius.field, paddingVertical: space.md + 2, paddingHorizontal: space.lg },
  speaker: { ...type.body, fontFamily: fontFamilyFor("800"), color: colors.ink },
  summary: { backgroundColor: colors.sunken, borderRadius: radius.field, paddingVertical: space.md, paddingHorizontal: space.lg, gap: 2 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.xs },
  tabs: { flexDirection: "row", borderRadius: radius.pill, borderWidth: lineWidth, borderColor: colors.line, backgroundColor: colors.panel, padding: 3 },
  tab: { flex: 1, minHeight: minTouch, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, paddingHorizontal: space.xs },
  tabSelected: { backgroundColor: colors.ink },
  tabText: { ...type.label, fontFamily: fontFamilyFor("500"), color: colors.inkSoft },
  tabTextSelected: { fontFamily: fontFamilyFor("700"), color: colors.panel },
  scroll: { flex: 1, marginTop: space.md },
  content: { paddingHorizontal: space.lg }
});
