import type { ReactNode } from "react";
import { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import { Pressable, ScrollView, StyleSheet, Text, View, type GestureResponderHandlers } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import SheetModal from "@/components/sheet-modal";
import { space } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

// 홈(로비) 위로 아래에서 올라오는 판. 닫기 버튼, 뒤로가기, 판 바깥 누르기로 닫힌다.
// 판이 열린 동안 로비는 뒤에서 계속 그려지고, 바깥 판이 로비 누르기를 막는다.

interface LobbySheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** 판의 최대 높이(기본 화면의 88%). 옷집 피팅 창처럼 위쪽 로비를 보여야 하면 줄인다. */
  maxHeight?: `${number}%` | number;
  /** 바깥 판을 어둡게 할지(기본 어둡게). 로비를 그대로 보여야 하면 false. */
  dimBackdrop?: boolean;
  /** 바깥 판의 터치 응답(주면 바깥 판을 눌러도 닫히지 않고 이 응답이 끌기를 받는다. 옷집 피팅 회전판). */
  backdropHandlers?: GestureResponderHandlers;
  /** 로비 HUD 모양(크림 판, 위·옆 2.5px 진갈색 선). 가게 3D 위에 뜨는 창(장바구니, 피팅룸)이 쓴다. 기본은 지금 모양. */
  hud?: boolean;
  /**
   * 고정 배치(머리 줄·아래 버튼 줄은 늘 보이고, 가운데만 안에서 스크롤). 주면 판 높이를 maxHeight로 고정하고
   * children을 스크롤 없는 가운데 칸(flex 1)에 둔다. 스크롤은 children 안에서 처리한다. 피팅룸이 쓴다.
   */
  footer?: ReactNode;
}

export default function LobbySheet({ visible, ...props }: LobbySheetProps) {
  return (
    <SheetModal animationType="slide" transparent visible={visible} onRequestClose={props.onClose} statusBarTranslucent navigationBarTranslucent>
      <LobbySheetContent {...props} />
    </SheetModal>
  );
}

function LobbySheetContent({ title, onClose, children, maxHeight, dimBackdrop = true, backdropHandlers, hud = false, footer }: Omit<LobbySheetProps, "visible">) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
      {backdropHandlers ? (
        <View testID="lobby-sheet-backdrop" style={[styles.backdrop, !dimBackdrop && styles.backdropClear]} {...backdropHandlers} />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title} 닫기`}
          style={[styles.backdrop, !dimBackdrop && styles.backdropClear]}
          onPress={onClose}
        />
      )}
      <View
        accessibilityViewIsModal
        style={[
          styles.panel,
          hud && styles.panelHud,
          { paddingBottom: insets.bottom + space.md },
          maxHeight !== undefined && (footer ? { height: maxHeight } : { maxHeight })
        ]}
      >
        <View style={[styles.header, sheetHeaderRow]}>
          {/* 닫기는 다른 화면의 위 알약 줄과 같은 왼쪽 위 둥근 × 버튼이다 */}
          <SheetCloseButton onPress={onClose} />
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
        </View>
        {footer ? (
          <>
            <View testID="lobby-sheet-body" style={styles.body}>
              {children}
            </View>
            <View testID="lobby-sheet-footer" style={styles.footer}>
              {footer}
            </View>
          </>
        ) : (
          <ScrollView contentContainerStyle={styles.content}>{children}</ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(43, 24, 16, 0.35)" },
  backdropClear: { backgroundColor: "transparent" },
  panel: {
    maxHeight: "88%",
    backgroundColor: "#FFFDF8",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 10
  },
  panelHud: {
    backgroundColor: "#FFF6E6",
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderRightWidth: 2.5,
    borderColor: "#3D1B0F"
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 6,
    flexShrink: 0
  },
  body: { flex: 1, minHeight: 0 },
  footer: { flexShrink: 0 },
  title: { fontSize: 17, fontFamily: fontFamilyFor("800"), color: "#2B1810" },
  content: { paddingHorizontal: 16, paddingBottom: 12, gap: 12 }
});
