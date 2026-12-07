import { StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { TranslationToggle } from "./translation-toggle";
import { npcNeighborGiftLine } from "@/lib/npc-friendship";
import type { NpcNeighborGift } from "@/lib/types";
import { colors, radius, space, type } from "@/theme/loop-card";

export function NpcGiftCard({ npcName, gift, history, onLayout }: {
  npcName: string;
  gift: NpcNeighborGift;
  history?: boolean;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  return (
    <View testID="npc-neighbor-gift-line" style={styles.card} onLayout={onLayout}>
      <View style={styles.package} accessible={false}>
        <View style={[styles.bow, styles.leftBow]} /><View style={[styles.bow, styles.rightBow]} />
        <View style={styles.box} /><View style={styles.lid} /><View style={styles.ribbon} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.receipt}>{npcNeighborGiftLine(npcName, gift)}</Text>
        {history && gift.messageEn ? <Text style={styles.message}>{gift.messageEn}</Text> : null}
        {history && gift.messageKo ? <TranslationToggle translation={gift.messageKo} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  package: { width: 32, height: 32 },
  box: { position: "absolute", left: 4, top: 12, width: 24, height: 17, borderRadius: 2, backgroundColor: "#FFE2A8" },
  lid: { position: "absolute", left: 2, top: 9, width: 28, height: 6, borderRadius: 2, backgroundColor: "#FFF0C8" },
  ribbon: { position: "absolute", left: 14, top: 9, width: 5, height: 20, backgroundColor: "#FF6F61" },
  bow: { position: "absolute", top: 3, width: 11, height: 7, borderWidth: 2, borderRadius: 5, borderColor: "#FF6F61" },
  leftBow: { left: 6, transform: [{ rotate: "30deg" }] },
  rightBow: { left: 15, transform: [{ rotate: "-30deg" }] },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.sm, gap: space.sm },
  copy: { flex: 1, gap: space.xs },
  receipt: { ...type.label, color: colors.inkSoft },
  message: { ...type.body, color: colors.ink }
});
