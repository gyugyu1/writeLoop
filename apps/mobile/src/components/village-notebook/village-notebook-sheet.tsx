import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import SheetModal from "@/components/sheet-modal";
import { useReduceMotion } from "@/components/loop-card/card-motion";
import { colors } from "@/theme/loop-card";
import VillageNotebookPanel from "./village-notebook-panel";

type Props = {
  visible: boolean;
  userId: number | null;
  onClose: () => void;
  onBalance?: (balance: number) => void;
};

/** 기록 화면에서 이웃 수첩을 여는 시트 창. 손님이거나 계정이 바뀌면 수첩을 지우고(key) 닫힌 것처럼 그리지 않는다. */
export default function VillageNotebookSheet({ visible, userId, onClose, onBalance }: Props) {
  const reduceMotion = useReduceMotion(visible);
  if (!visible || userId === null) return null;
  return (
    <SheetModal visible transparent animationType={reduceMotion === false ? "slide" : "none"} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <SheetBody key={userId} userId={userId} onClose={onClose} onBalance={onBalance} />
    </SheetModal>
  );
}

function SheetBody({ userId, onClose, onBalance }: { userId: number; onClose: () => void; onBalance?: (balance: number) => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="이웃 수첩 닫기" onPress={onClose} style={styles.backdrop} />
      <VillageNotebookPanel userId={userId} onClose={onClose} onBalance={onBalance} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.scrim }
});
