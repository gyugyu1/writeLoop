import { router, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AppearancePicker from "@/components/appearance/appearance-picker";
import { useReduceMotion } from "@/components/lobby-hud/use-hud-motion";
import PillButton from "@/components/loop-card/pill-button";
import { getAppearance, saveAppearanceLook } from "@/lib/api";
import { refreshItemCatalog } from "@/lib/item-catalog";
import { useItemCatalog } from "@/lib/item-catalog-store";
import { DEFAULT_APPEARANCE, fillAppearance, setPlayerAppearance, type Appearance, type AppearanceSlot } from "@/lib/lobby3d/appearance";
import { appearanceOptions, FIRST_PICK_SLOTS, type AppearanceOption } from "@/lib/lobby3d/appearance-options";
import { useSession } from "@/lib/session";
import { colors, space, type } from "@/theme/loop-card";

// 처음 고르기: 처음 접속한 계정(이미 있던 계정도 한 번)이 내 캐릭터의 머리 모양·머리색·눈·코·입·피부색을 기본 스타일에서 고른다.
// 홈이 외모를 불러와 처음 고르기가 필요하면 이 화면을 연다. 지금 모습(처음 값)이 골라진 채로 열려 '이대로 시작'만 눌러도 된다.
// 특별 모양은 보이지 않는다(마을 미용실·메이크업 숍에서 룹으로 산다).

type Status = "loading" | "ready" | "saving";

export default function AppearanceSetupScreen() {
  const { currentUser } = useSession();
  const reduceMotion = useReduceMotion();
  const catalog = useItemCatalog();
  const [status, setStatus] = useState<Status>("loading");
  const [draft, setDraft] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [error, setError] = useState<string | null>(null);

  // 로그인하지 않았으면 고를 것이 없다(외모는 계정에 저장한다)
  useEffect(() => {
    if (!currentUser) router.replace("/" as Href);
  }, [currentUser]);

  useEffect(() => {
    let alive = true;
    void refreshItemCatalog({ store: true }).catch(() => undefined);
    Promise.resolve()
      .then(() => getAppearance())
      .then((appearance) => {
        if (!alive) return;
        if (appearance) setDraft(fillAppearance(appearance.look));
        setStatus("ready");
      })
      .catch(() => {
        if (alive) setStatus("ready");
      });
    return () => {
      alive = false;
    };
  }, []);

  const options = useMemo(() => {
    const map: Partial<Record<AppearanceSlot, AppearanceOption[]>> = {};
    for (const slot of FIRST_PICK_SLOTS) map[slot] = appearanceOptions({ catalog, slot, includeSpecial: false });
    return map;
  }, [catalog]);

  const select = (slot: AppearanceSlot, id: string) => {
    setError(null);
    setDraft((current) => ({ ...current, [slot]: id }));
  };

  const start = () => {
    setStatus("saving");
    setError(null);
    Promise.resolve()
      .then(() => saveAppearanceLook(draft))
      .then((saved) => {
        setPlayerAppearance(saved.look);
        if (router.canGoBack()) router.back();
        else router.replace("/" as Href);
      })
      .catch(() => {
        setStatus("ready");
        setError("저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.");
      });
  };

  return (
    <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          내 모습 고르기
        </Text>
        <Text style={styles.caption}>나중에 마을 미용실과 메이크업 숍에서 바꿀 수 있어요.</Text>
      </View>
      {status === "loading" ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.line} />
        </View>
      ) : (
        <AppearancePicker value={draft} slots={FIRST_PICK_SLOTS} options={options} onSelect={select} reduceMotion={reduceMotion} />
      )}
      <View style={styles.footer}>
        {error ? (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        <PillButton
          label="이대로 시작"
          variant="primary"
          size="large"
          onPress={start}
          loading={status === "saving"}
          disabled={status === "loading"}
          testID="appearance-setup-start"
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ground },
  header: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, gap: space.xs },
  title: { ...type.mission, color: colors.ink },
  caption: { ...type.caption, color: colors.inkMute },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  footer: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.md, gap: space.sm },
  error: { ...type.caption, color: colors.removed, textAlign: "center" }
});
