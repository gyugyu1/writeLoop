import { useFocusEffect } from "@react-navigation/native";
import { router, type Href } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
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

type Status = "loading" | "ready" | "error" | "saving";

/** 처음 고르기를 할 일이 없으면(이미 골랐음, 로그인하지 않음) 앞 화면(없으면 홈)으로 돌아간다. */
function leave() {
  if (router.canGoBack()) router.back();
  else router.replace("/" as Href);
}

export default function AppearanceSetupScreen() {
  const { currentUser, isHydrating } = useSession();
  const reduceMotion = useReduceMotion();
  const catalog = useItemCatalog();
  const [status, setStatus] = useState<Status>("loading");
  const [draft, setDraft] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [error, setError] = useState<string | null>(null);
  const userId = currentUser?.id ?? null;

  // 서버 외모를 읽어, 처음 고르기가 필요할 때만 고르게 한다. 이미 골랐으면(다른 기기에서 먼저 골랐거나 링크로 다시 열었음) 저장하지 않고 돌아간다.
  // 읽지 못하면 처음 값으로 저장하지 않는다(지금 외모를 덮어쓸 수 있어서). 다시 시도하게 한다
  // 조회 요청 번호: 다시 시도·화면을 떠남·세션 바뀜에 늘려, 늦게 온 응답(특히 '이미 골랐음'의 돌아가기)이 다른 화면을 닫지 않게 한다
  const request = useRef(0);
  const load = useCallback(() => {
    request.current += 1;
    const mine = request.current;
    setStatus("loading");
    setError(null);
    Promise.resolve()
      .then(() => getAppearance())
      .then((appearance) => {
        if (mine !== request.current) return;
        if (!appearance || !appearance.needsFirstPick) {
          leave();
          return;
        }
        setDraft(fillAppearance(appearance.look));
        setStatus("ready");
      })
      .catch(() => {
        if (mine === request.current) setStatus("error");
      });
  }, []);

  // 화면이 보일 때(세션을 확인한 뒤) 아직 읽지 못했으면 읽는다. 로그인하지 않았으면 고를 것이 없다(외모는 계정에 저장한다).
  // 포커스를 잃으면(다른 화면을 위에 열었거나 화면을 떠남) 읽던 요청을 버린다. 늦은 '이미 골랐음'이 그 화면을 닫지 않게
  const statusRef = useRef(status);
  statusRef.current = status;
  useFocusEffect(
    useCallback(() => {
      if (isHydrating) return;
      if (userId === null) {
        router.replace("/" as Href);
        return;
      }
      if (statusRef.current === "loading" || statusRef.current === "error") {
        void refreshItemCatalog({ store: true }).catch(() => undefined);
        load();
      }
      return () => {
        request.current += 1;
      };
    }, [isHydrating, userId, load])
  );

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
    const mine = request.current;
    setStatus("saving");
    setError(null);
    Promise.resolve()
      // 처음 고르기 저장: 그사이 다른 기기가 먼저 마쳤으면 서버가 그 외모를 그대로 두고 돌려준다
      .then(() => saveAppearanceLook(draft, { firstPick: true }))
      .then((saved) => {
        setPlayerAppearance(saved.look);
        // 저장하는 사이 포커스를 잃었으면 지금 화면을 닫지 않는다. 다시 보이면 다시 읽어(이미 골랐음) 돌아간다
        if (mine === request.current) leave();
        else setStatus("loading");
      })
      .catch(() => {
        if (mine !== request.current) {
          setStatus("loading");
          return;
        }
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
      ) : status === "error" ? (
        <View style={styles.center}>
          <Text style={styles.caption}>내 모습을 불러오지 못했어요.</Text>
          <PillButton label="다시 시도" onPress={load} />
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
          disabled={status === "loading" || status === "error"}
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
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.md },
  footer: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.md, gap: space.sm },
  error: { ...type.caption, color: colors.removed, textAlign: "center" }
});
