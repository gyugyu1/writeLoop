import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReduceMotion } from "@/components/lobby-hud/use-hud-motion";
import { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import SheetModal from "@/components/sheet-modal";
import { buffFurnitureName, buffLabelOf, buffStatusText, buffTargetOf } from "@/lib/furniture-buffs";
import type { FurnitureBuff } from "@/lib/types/furniture-interactions";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, lineWidth, radius, space, type } from "@/theme/loop-card";

// '오늘의 가구 버프' 시트: 방 가구 네 가지(침대·책상·조명·화분)가 오늘 켜졌는지 보인다. 로비 위로 올라오는 크림 판이고,
// 열려 있는 동안 홈이 마을·방 입력을 막는다(index의 inputBlocked). 닫기는 왼쪽 위 둥근 ×, Android 뒤로 가기, 판 바깥 어두운 막 누르기다.
// 줄마다 가라앉은 면(테두리 없음)이라 판 안에 판을 넣지 않는다. 상태는 글(미발동·켜짐 +N룹·오늘 사용 완료)로 말한다.

export const FURNITURE_BUFF_SHEET_TITLE = "오늘의 가구 버프";
export const FURNITURE_BUFF_SHEET_HINT = "더 좋은 가구를 놓으면 미사용 버프가 업그레이드돼요";

interface FurnitureBuffSheetProps {
  visible: boolean;
  buffs: readonly FurnitureBuff[];
  onClose: () => void;
}

export default function FurnitureBuffSheet({ visible, buffs, onClose }: FurnitureBuffSheetProps) {
  const reduceMotion = useReduceMotion();
  return (
    <SheetModal
      transparent
      animationType={reduceMotion ? "none" : "slide"}
      visible={visible}
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Content buffs={buffs} onClose={onClose} />
    </SheetModal>
  );
}

function Content({ buffs, onClose }: Omit<FurnitureBuffSheetProps, "visible">) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root} testID="furniture-buff-sheet">
      <Pressable accessibilityRole="button" accessibilityLabel={`${FURNITURE_BUFF_SHEET_TITLE} 닫기`} style={styles.backdrop} onPress={onClose} />
      <View accessibilityViewIsModal style={[styles.panel, { paddingBottom: insets.bottom + space.md }]}>
        <View style={[styles.header, sheetHeaderRow]}>
          <SheetCloseButton onPress={onClose} />
          <Text accessibilityRole="header" style={styles.title}>
            {FURNITURE_BUFF_SHEET_TITLE}
          </Text>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          {buffs.map((buff) => (
            <BuffRow key={buff.category} buff={buff} />
          ))}
          <Text style={styles.hint}>{FURNITURE_BUFF_SHEET_HINT}</Text>
        </ScrollView>
      </View>
    </View>
  );
}

function BuffRow({ buff }: { buff: FurnitureBuff }) {
  const status = buffStatusText(buff);
  const furniture = buffFurnitureName(buff);
  const name = `${buffLabelOf(buff)} · ${buffTargetOf(buff)}`;
  return (
    <View accessible accessibilityLabel={`${name}, ${status}${furniture ? `, ${furniture}` : ""}`} style={styles.row} testID={`furniture-buff-${buff.category}`}>
      <Text style={styles.rowName}>{name}</Text>
      <Text style={[styles.rowStatus, buff.status === "NONE" && styles.rowStatusNone, buff.status === "CONSUMED" && styles.rowStatusConsumed]}>
        {status}
      </Text>
      {furniture ? <Text style={styles.rowFurniture}>{furniture}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.scrim },
  panel: {
    maxHeight: "88%",
    backgroundColor: colors.panel,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    borderTopWidth: lineWidth,
    borderLeftWidth: lineWidth,
    borderRightWidth: lineWidth,
    borderColor: colors.line,
    paddingTop: space.md
  },
  header: { paddingHorizontal: space.lg, paddingBottom: space.sm, flexShrink: 0 },
  title: { ...type.guide, color: colors.ink, flexShrink: 1 },
  content: { paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.sm },
  row: { backgroundColor: colors.sunken, borderRadius: radius.field, paddingVertical: space.md, paddingHorizontal: space.lg, gap: 2 },
  rowName: { ...type.title, color: colors.ink },
  rowStatus: { ...type.label, fontFamily: fontFamilyFor("700"), color: colors.ink },
  rowStatusNone: { fontFamily: fontFamilyFor("500"), color: colors.inkMute },
  rowStatusConsumed: { color: colors.inkSoft },
  rowFurniture: { ...type.caption, color: colors.inkSoft },
  hint: { ...type.caption, color: colors.inkMute, paddingTop: space.xs, textAlign: "center" }
});
