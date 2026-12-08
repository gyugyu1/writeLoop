import { memo } from "react";
import { Animated, View } from "react-native";
import HangingSignRow, { type HangingSignItem } from "@/components/lobby-hud/hanging-sign-row";
import { MENU_FOR_MARK } from "@/lib/lobby3d/engine";
import { type Store, type ViewState, type SignMenuId } from "./types";
import { useStore } from "./store";
import { styles } from "./styles";
import { useReflectionArrival } from "@/lib/now-in-english/arrival-context";
import { MENU } from "./constants";

/** 아래 할 일 팻말 줄. 지금 장소에 맞는 팻말을 강조한다(강조 테두리는 로비 화면이 네이티브 쪽 투명도로 바로 바꾸고, 화면 읽기의 선택 상태는 여기서 그린다). */
export const LobbySigns = memo(function LobbySigns({
  viewStore,
  menuLitOpacity,
  width,
  swaying,
  onPress
}: {
  viewStore: Store<ViewState>;
  menuLitOpacity: Record<SignMenuId, Animated.Value>;
  width: number;
  swaying: boolean;
  onPress: (item: HangingSignItem<SignMenuId>) => void;
}) {
  const { unread } = useReflectionArrival();
  const place = useStore(viewStore).place;
  const litMenu = place ? MENU_FOR_MARK[place] ?? null : null;
  return (
    <View style={styles.signs}>
      <HangingSignRow
        items={unread ? MENU.map(item => item.id === "thought" ? { ...item, badge: "새 회고" } : item) : MENU}
        width={width}
        swaying={swaying}
        onPress={onPress}
        litOpacity={menuLitOpacity}
        litId={litMenu === "records" ? null : litMenu}
      />
    </View>
  );
});
