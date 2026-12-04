import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Modal, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppearancePicker from "@/components/appearance/appearance-picker";
import { useReduceMotion } from "@/components/lobby-hud/use-hud-motion";
import PillButton from "@/components/loop-card/pill-button";
import { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import { ApiError, getAppearance, getLoopPoints, purchaseAppearance, saveAppearanceLook } from "@/lib/api";
import { playSfx } from "@/lib/audio/sfx";
import { currentAuthGeneration } from "@/lib/auth-expiry";
import { useItemCatalog } from "@/lib/item-catalog-store";
import { formatBalance, fullBalanceText } from "@/lib/lobby-top-row";
import { DEFAULT_APPEARANCE, fillAppearance, setPlayerAppearance, type Appearance, type AppearanceSlot } from "@/lib/lobby3d/appearance";
import { appearanceOptions, MAKEUP_SLOTS, SALON_SLOTS, unownedSpecials, type AppearanceOption } from "@/lib/lobby3d/appearance-options";
import type { AppearanceOwned } from "@/lib/types";
import { colors, CONTROL_MAX_FONT_SCALE, lineWidth, radius, space, type } from "@/theme/loop-card";

// 미용실·메이크업 숍 거울 창: 실내 점원 또는 거울에서 연다. 미용실은 머리 모양·머리색, 메이크업 숍은 눈·코·피부색.
// 기본 모양과 산 특별 모양은 무료로 바꾸고, 아직 사지 않은 특별 모양을 고르면 버튼이 'N룹에 사고 바꾸기'가 되어 사고 나서 바꾼다.
// 사기는 모양마다 서버가 룹 차감과 소유 지급을 한 번에 한다. 바꾸기(저장)가 실패해도 산 모양은 가진 채로 남는다.

export type MirrorShop = "salon" | "makeup";

export const MIRROR_SHOP_TITLES: Readonly<Record<MirrorShop, string>> = { salon: "미용실", makeup: "메이크업 숍" };

export interface MirrorSheetProps {
  visible: boolean;
  shop: MirrorShop;
  balance: number | null;
  onClose: () => void;
  onApplied?: () => void;
  /** 산 뒤의 룹 잔액(홈의 잔액 표시를 맞춘다). null이면 잔액을 모른다(홈이 다시 읽는다). */
  onBalance?: (balance: number | null) => void;
}

type Status = "loading" | "ready" | "error" | "signedOut" | "saving";

const LOAD_FAILED = "거울을 불러오지 못했어요.";
const SAVE_FAILED = "바꾸지 못했어요. 잠시 뒤 다시 눌러 주세요.";
const SIGNED_OUT = "로그인하면 내 모습을 바꿀 수 있어요.";

export default function MirrorSheet({ visible, shop, balance, onClose, onApplied, onBalance }: MirrorSheetProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const catalog = useItemCatalog();
  const slots: readonly AppearanceSlot[] = shop === "salon" ? SALON_SLOTS : MAKEUP_SLOTS;
  const [status, setStatus] = useState<Status>("loading");
  const [original, setOriginal] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [draft, setDraft] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [owned, setOwned] = useState<readonly AppearanceOwned[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [appliedLook, setAppliedLook] = useState<Appearance | null>(null);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(() => {
    setAppliedLook(null);
    setConfirming(false);
    setStatus("loading");
    setMessage(null);
    Promise.resolve()
      .then(() => getAppearance())
      .then((appearance) => {
        // 로그인하지 않았다(외모는 계정에 저장한다)
        if (!appearance) {
          setStatus("signedOut");
          return;
        }
        const look = fillAppearance(appearance.look);
        setOriginal(look);
        setDraft(look);
        setOwned(appearance.owned);
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
  }, []);

  useEffect(() => {
    if (visible) load();
  }, [visible, load]);

  const options = useMemo(() => {
    const map: Partial<Record<AppearanceSlot, AppearanceOption[]>> = {};
    for (const slot of slots) map[slot] = appearanceOptions({ catalog, slot, includeSpecial: true, owned });
    return map;
  }, [catalog, slots, owned]);

  const toBuy = useMemo(() => unownedSpecials(draft, options), [draft, options]);
  const cost = toBuy.reduce((sum, option) => sum + (option.price ?? 0), 0);
  const dirty = slots.some((slot) => draft[slot] !== original[slot]);
  const busy = status === "saving";
  const shortage = balance === null ? 0 : Math.max(0, cost - balance);

  const select = (slot: AppearanceSlot, id: string) => {
    setMessage(null);
    if (status !== "ready") return;
    setDraft((current) => ({ ...current, [slot]: id }));
  };

  const apply = async () => {
    if (status !== "ready" || !dirty || shortage > 0) return;
    setStatus("saving");
    setMessage(null);
    // 시작한 로그인 세대. 중간에 계정이 바뀌면 남은 구매·저장을 하지 않는다(새 계정으로 이어지지 않게)
    const generation = currentAuthGeneration();
    const sameAccount = () => {
      if (currentAuthGeneration() !== generation) throw new ApiError("로그인한 계정이 바뀌어 이 요청을 마치지 않았어요.", 409, "ACCOUNT_CHANGED");
    };
    // 계정이 바뀌었다는 실패는 삼키지 않는다
    const unlessAccountChanged = (error: unknown) => {
      if (error instanceof ApiError && error.code === "ACCOUNT_CHANGED") throw error;
      return null;
    };
    try {
      for (const option of toBuy) {
        sameAccount();
        try {
          const result = await purchaseAppearance({ slot: option.slot, id: option.id, price: option.price ?? 0 });
          // 응답을 받는 사이 계정이 바뀌었으면 이전 계정의 잔액·소유를 반영하지 않는다
          sameAccount();
          setOwned(result.appearance.owned);
          onBalance?.(result.balance);
        } catch (error) {
          // 산 결과를 모르거나(응답을 받지 못함, 서버·게이트웨이 오류 5xx) 이미 가졌다고 하면, 서버 외모를 다시 읽어 이 모양을 가졌으면 이어서 무료로 바꾼다.
          // (구매는 됐는데 응답만 잃으면 룹은 빠졌는데 다시 사려다 '이미 가진 모양'에 막혀 바꾸지 못하던 것을 막는다)
          const unclear = !(error instanceof ApiError) || error.code === "ALREADY_OWNED" || error.status >= 500;
          if (!unclear) throw error;
          const fresh = await getAppearance().catch(unlessAccountChanged);
          sameAccount();
          if (!fresh) throw error;
          setOwned(fresh.owned);
          if (!fresh.owned.some((o) => o.slot === option.slot && o.id === option.id)) throw error;
          // 산 것이 확인되면 서버 잔액으로 홈 표시를 맞춘다(응답을 잃어 차감 뒤 잔액을 받지 못했다)
          // 잔액을 읽지 못하면 모른다고 알려 홈이 다시 읽게 한다
          const points = await getLoopPoints().catch(unlessAccountChanged);
          sameAccount();
          onBalance?.(points ? points.balance : null);
        }
      }
      // 바꾼 부위만 보낸다(그사이 다른 기기가 바꾼 다른 부위를 덮지 않게. 서버는 빠진 부위를 지금 값으로 둔다)
      const change: Partial<Record<AppearanceSlot, string>> = {};
      for (const slot of slots) if (draft[slot] !== original[slot]) change[slot] = draft[slot];
      sameAccount();
      const saved = await saveAppearanceLook(change);
      sameAccount();
      setPlayerAppearance(saved.look);
      const look = fillAppearance(saved.look);
      setOriginal(look);
      setDraft(look);
      setOwned(saved.owned);
      setAppliedLook(look);
      playSfx(shop === "salon" ? "makeoverHair" : "makeoverMakeup");
      onApplied?.();
    } catch (error) {
      setStatus("ready");
      setMessage(error instanceof ApiError && error.message ? error.message : SAVE_FAILED);
    }
  };

  const close = () => {
    if (busy) return;
    if (confirming) setConfirming(false);
    else if (status === "ready" && dirty) setConfirming(true);
    else onClose();
  };

  const balanceSummary = (amount: number, field: "text" | "full") => {
    const funds = formatBalance(amount, width)[field];
    return shortage > 0
      ? `잔액 ${funds} · 구매 금액 ${fullBalanceText(cost)}`
      : `잔액 ${funds} → 구매 후 ${formatBalance(amount - cost, width)[field]}`;
  };

  const title = MIRROR_SHOP_TITLES[shop];
  const buttonLabel = shortage > 0 ? `${fullBalanceText(shortage)} 더 필요해요` : toBuy.length > 0 ? `${fullBalanceText(cost)}에 사고 바꾸기` : "이대로 바꾸기";

  return (
    <Modal animationType={reduceMotion ? "none" : "slide"} visible={visible} onRequestClose={close} statusBarTranslucent>
      <View style={[styles.root, { paddingTop: insets.top + 8 }]} importantForAccessibility={confirming ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={confirming}>
        <View style={styles.header}>
          <SheetCloseButton onPress={close} />
          <Text accessibilityRole="header" maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.title}>
            {title}
          </Text>
        </View>
        {status === "loading" ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.line} />
          </View>
        ) : status === "signedOut" ? (
          <View style={styles.center}>
            <Text style={styles.centerText}>{SIGNED_OUT}</Text>
          </View>
        ) : status === "error" ? (
          <View style={styles.center}>
            <Text style={styles.centerText}>{LOAD_FAILED}</Text>
            <PillButton label="다시 시도" onPress={load} />
          </View>
        ) : (
          <AppearancePicker value={draft} slots={slots} options={options} onSelect={select} reduceMotion={reduceMotion} appliedLook={appliedLook} onBounceComplete={onClose} />
        )}
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
          {message ? (
            <Text style={styles.message} accessibilityLiveRegion="polite">
              {message}
            </Text>
          ) : null}
          {status === "ready" && toBuy.length > 0 && balance !== null ? (
            <Text style={styles.balance} accessibilityLabel={balanceSummary(balance, "full")} accessibilityLiveRegion="polite">
              {balanceSummary(balance, "text")}
            </Text>
          ) : null}
          <PillButton
            label={buttonLabel}
            variant="primary"
            size="large"
            onPress={() => void apply()}
            loading={busy}
            disabled={status !== "ready" || !dirty || shortage > 0}
            testID="mirror-apply"
          />
        </View>
      </View>
      {confirming ? (
        <View style={styles.scrim} accessibilityViewIsModal>
          <View style={styles.dialog}>
            <Text accessibilityRole="header" style={styles.title}>저장하지 않고 나갈까요?</Text>
            <PillButton label="계속 꾸미기" variant="primary" onPress={() => setConfirming(false)} />
            <PillButton label="나가기" onPress={() => { setConfirming(false); onClose(); }} />
          </View>
        </View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ground },
  header: { ...sheetHeaderRow, paddingHorizontal: space.lg, paddingBottom: space.md },
  title: { ...type.guide, color: colors.ink },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.md, paddingHorizontal: space.xl },
  centerText: { ...type.body, color: colors.inkSoft, textAlign: "center" },
  // 하단 고정 줄: 바탕은 화면과 같고 위에 가는 가름줄(BottomBar와 같은 규칙)
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    gap: space.sm,
    backgroundColor: colors.ground,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.sunken
  },
  balance: { ...type.label, color: colors.ink, textAlign: "center" },
  message: { ...type.caption, color: colors.removed, textAlign: "center" },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.scrim, alignItems: "center", justifyContent: "center", padding: space.xl },
  dialog: { width: "100%", maxWidth: 340, backgroundColor: colors.panel, borderWidth: lineWidth, borderColor: colors.line, borderRadius: radius.panel, padding: space.lg, gap: space.md }
});
