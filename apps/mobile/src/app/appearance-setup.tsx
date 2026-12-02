import { useFocusEffect } from "@react-navigation/native";
import { router, type Href } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AppearancePicker from "@/components/appearance/appearance-picker";
import { useReduceMotion } from "@/components/lobby-hud/use-hud-motion";
import PillButton from "@/components/loop-card/pill-button";
import { getAppearance, saveAppearanceLook } from "@/lib/api";
import { currentAuthGeneration } from "@/lib/auth-expiry";
import { refreshItemCatalog } from "@/lib/item-catalog";
import { useItemCatalog } from "@/lib/item-catalog-store";
import { DEFAULT_APPEARANCE, fillAppearance, setPlayerAppearance, type Appearance, type AppearanceSlot } from "@/lib/lobby3d/appearance";
import { appearanceOptions, FIRST_PICK_SLOTS, type AppearanceOption } from "@/lib/lobby3d/appearance-options";
import { useSession } from "@/lib/session";
import { colors, space, type } from "@/theme/loop-card";

// 처음 고르기: 처음 접속한 계정(이미 있던 계정도 한 번)이 내 캐릭터의 머리 모양·머리색·눈·코·피부색을 기본 스타일에서 고른다.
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
  // 고르는 중인 외모를 읽어 온 계정. 그 계정의 선택안만 저장한다(고르는 사이 계정이 바뀌면 다시 읽는다)
  const [owner, setOwner] = useState<string | number | null>(null);

  // 조회 요청 번호: 다시 읽음·포커스를 잃음·계정 바뀜에 늘려, 늦게 온 응답(특히 '이미 골랐음'의 돌아가기)이 다른 화면을 닫지 않게 한다
  const request = useRef(0);
  // 지금 이 화면이 보이는지(저장 응답이 왔을 때 바로 다시 읽을지 정한다)
  const focused = useRef(false);
  const userRef = useRef(userId);
  userRef.current = userId;

  // 서버 외모를 읽어, 처음 고르기가 필요할 때만 고르게 한다. 이미 골랐으면(다른 기기에서 먼저 골랐거나 링크로 다시 열었음) 저장하지 않고 돌아간다.
  // 읽지 못하면 처음 값으로 저장하지 않는다(지금 외모를 덮어쓸 수 있어서). 다시 시도하게 한다
  const load = useCallback(() => {
    request.current += 1;
    const mine = request.current;
    const forUser = userRef.current;
    setStatus("loading");
    setError(null);
    setOwner(null);
    Promise.resolve()
      .then(() => getAppearance())
      .then((appearance) => {
        if (mine !== request.current) return;
        if (!appearance || !appearance.needsFirstPick) {
          leave();
          return;
        }
        setDraft(fillAppearance(appearance.look));
        setOwner(forUser);
        setStatus("ready");
      })
      .catch(() => {
        if (mine === request.current) setStatus("error");
      });
  }, []);

  // 화면이 보일 때(세션을 확인한 뒤): 아직 읽지 못했거나 읽은 선택안이 다른 계정 것이면 다시 읽는다(저장 중이면 저장 응답이 맡는다).
  // 로그인하지 않았으면 고를 것이 없다(외모는 계정에 저장한다). 포커스를 잃으면 읽던 요청을 버린다
  const stateRef = useRef({ status, owner });
  stateRef.current = { status, owner };
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      if (!isHydrating) {
        if (userId === null) {
          router.replace("/" as Href);
        } else {
          const now = stateRef.current;
          if (now.status !== "saving" && (now.status !== "ready" || now.owner !== userId)) {
            void refreshItemCatalog({ store: true }).catch(() => undefined);
            load();
          }
        }
      }
      return () => {
        focused.current = false;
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

  /** 저장하는 사이 포커스를 잃었다: 지금 보이면 바로, 가려져 있으면 다음에 보일 때 다시 읽어(이미 골랐음이면) 돌아간다. */
  const reloadAfterSave = () => {
    setStatus("loading");
    if (focused.current) load();
  };

  const start = () => {
    // 선택안이 지금 계정 것이 아니면(고르는 사이 계정이 바뀜) 저장하지 않고 지금 계정의 외모를 다시 읽는다
    if (owner === null || owner !== userId) {
      load();
      return;
    }
    const mine = request.current;
    // 저장을 시작한 로그인 세대. 응답을 반영하기 직전에 다시 확인한다(응답 본문을 읽는 사이 계정이 바뀌면 이전 계정의 외모를 넣지 않게)
    const generation = currentAuthGeneration();
    setStatus("saving");
    setError(null);
    Promise.resolve()
      // 처음 고르기 저장: 그사이 다른 기기가 먼저 마쳤으면 서버가 그 외모를 그대로 두고 돌려준다.
      // 그사이 계정이 바뀌면 요청이 ACCOUNT_CHANGED로 끝나 아래 외모 반영을 하지 않는다
      .then(() => saveAppearanceLook(draft, { firstPick: true }))
      .then((saved) => {
        if (currentAuthGeneration() !== generation) {
          // 계정이 바뀌었다: 이전 계정의 외모를 반영하지 않고 지금 계정의 외모를 다시 읽는다
          reloadAfterSave();
          return;
        }
        setPlayerAppearance(saved.look);
        if (mine === request.current) leave();
        else reloadAfterSave();
      })
      .catch(() => {
        if (mine !== request.current) {
          reloadAfterSave();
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
          <Text style={styles.centerText}>내 모습을 불러오지 못했어요.</Text>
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
  caption: { ...type.body, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.md, paddingHorizontal: space.xl },
  centerText: { ...type.body, color: colors.inkSoft, textAlign: "center" },
  // 하단 고정 줄: 바탕은 화면과 같고 위에 가는 가름줄(BottomBar와 같은 규칙). 아래 안전 영역은 SafeAreaView가 맡는다
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.md,
    gap: space.sm,
    backgroundColor: colors.ground,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.sunken
  },
  error: { ...type.caption, color: colors.removed, textAlign: "center" }
});
