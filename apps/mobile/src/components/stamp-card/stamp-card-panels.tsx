import { useEffect, type ComponentProps, type ReactNode } from "react";
import { SymbolView } from "expo-symbols";
import { Pressable, Text, View } from "react-native";
import { animateLayoutChange, watchReduceMotion } from "@/components/loop-card/card-motion";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import { colors } from "@/theme/loop-card";
import { styles } from "./stamp-card-styles";

type SymbolName = ComponentProps<typeof SymbolView>["name"];

const CHEVRON_DOWN: SymbolName = { ios: "chevron.down", android: "expand_more", web: "expand_more" };
const CHEVRON_UP: SymbolName = { ios: "chevron.up", android: "expand_less", web: "expand_less" };

export function FoldIcon({ open }: { open: boolean }) {
  return <SymbolView name={open ? CHEVRON_UP : CHEVRON_DOWN} size={20} weight="semibold" tintColor={colors.inkSoft} />;
}

// ---------- 접는 칸 ----------

export function Fold({
  title,
  open,
  onToggle,
  openLabel,
  closedLabel,
  children,
  testID,
  onLayoutY
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  openLabel?: string;
  closedLabel?: string;
  children: ReactNode;
  testID?: string;
  /** 스크롤 내용 안에서 이 칸의 위치(y). 펼친 뒤 이 칸으로 스크롤할 때 쓴다 */
  onLayoutY?: (y: number) => void;
}) {
  useEffect(() => {
    watchReduceMotion();
  }, []);
  return (
    <Panel
      tone="flat"
      testID={testID}
      onLayout={onLayoutY ? (event) => onLayoutY(event.nativeEvent.layout.y) : undefined}
      style={[styles.refinePanel, styles.fold, open ? styles.foldOpen : null]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? openLabel ?? title : closedLabel ?? title}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          // 펼침·접힘을 네이티브로 부드럽게(동작 줄이기면 바로)
          animateLayoutChange();
          onToggle();
        }}
        style={styles.foldHeader}
      >
        <Text style={styles.foldTitle}>{title}</Text>
        <FoldIcon open={open} />
      </Pressable>
      {open ? <View style={styles.foldBody}>{children}</View> : null}
    </Panel>
  );
}

// ---------- 빈 화면 ----------

export function EmptyStatePanel({
  title,
  body,
  actionLabel,
  onAction
}: {
  title: string;
  body: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <Panel>
      <Text style={styles.emptyTitle} accessibilityRole="header">
        {title}
      </Text>
      <Text style={styles.emptyBody}>{body}</Text>
      <PillButton label={actionLabel} variant="primary" size="large" onPress={onAction} />
    </Panel>
  );
}
