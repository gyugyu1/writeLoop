import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import SheetModal from "@/components/sheet-modal";
import PillButton from "@/components/loop-card/pill-button";
import { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

export type ConfirmSheetProps = {
  visible: boolean;
  /** 시트 제목(질문 한 줄). 예: '로그아웃할까요?' */
  title: string;
  /** 제목 아래 설명(선택) */
  message?: string;
  /** 확인 버튼 글. 예: '로그아웃' */
  confirmLabel: string;
  /** 취소 버튼 글. 기본 '취소' */
  cancelLabel?: string;
  /** 삭제·되돌릴 수 없는 동작이면 켠다. 확인 버튼이 주황 대신 `removed`(빨강) 바탕이 된다 */
  destructive?: boolean;
  /** 확인 동작이 도는 동안 확인 버튼에 도는 표시를 보이고 막는다 */
  loading?: boolean;
  /** 확인 버튼을 눌렀다. 시트를 닫는 일은 부른 쪽이 `visible`을 꺼서 한다 */
  onConfirm: () => void;
  /** 취소 버튼 */
  onCancel: () => void;
  /** × 버튼·바깥·시스템 뒤로 가기. 없으면 onCancel과 같다. 취소가 되돌릴 수 없는 동작(임시본 버리기 등)일 때 안전한 쪽으로 따로 정한다 */
  onDismiss?: () => void;
  testID?: string;
};

/**
 * 네이티브 `Alert.alert` 대신 쓰는 아래에서 올라오는 확인 시트. 크림 판에 2px 진갈색 선, 왼쪽 위 48 둥근 × 버튼과 제목,
 * 아래에 보조(취소)·주(확인) 알약을 둔다. 연습·일기·내 정보·로비가 같은 모양으로 확인을 받게 하는 공용 부품이다
 */
export default function ConfirmSheet({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = "취소",
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
  onDismiss,
  testID
}: ConfirmSheetProps) {
  const dismiss = onDismiss ?? onCancel;
  return (
    <SheetModal visible={visible} transparent animationType="slide" onRequestClose={dismiss} statusBarTranslucent navigationBarTranslucent>
      <ConfirmSheetBody
        title={title}
        message={message}
        confirmLabel={confirmLabel}
        cancelLabel={cancelLabel}
        destructive={destructive}
        loading={loading}
        onConfirm={onConfirm}
        onCancel={onCancel}
        onDismiss={dismiss}
        testID={testID}
      />
    </SheetModal>
  );
}

function ConfirmSheetBody({ title, message, confirmLabel, cancelLabel, destructive, loading, onConfirm, onCancel, onDismiss, testID }: Omit<ConfirmSheetProps, "visible">) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
      {/* 바깥 막은 눌러서 닫는 보조 수단이다. 화면 읽기에는 × 버튼과 취소 버튼이 있어 중복으로 읽히지 않게 숨긴다 */}
      <Pressable accessible={false} importantForAccessibility="no" onPress={onDismiss ?? onCancel} style={styles.backdrop} />
      <View
        testID={testID}
        accessibilityViewIsModal
        style={[styles.sheet, { paddingBottom: insets.bottom + space.md }]}
      >
        <View style={sheetHeaderRow}>
          <SheetCloseButton onPress={onDismiss ?? onCancel} />
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
        </View>
        {message ? <Text style={styles.message}>{message}</Text> : null}
        <View style={styles.actions}>
          <PillButton label={cancelLabel ?? "취소"} onPress={onCancel} disabled={loading} style={styles.cancel} />
          {destructive ? (
            <DangerButton label={confirmLabel} loading={loading ?? false} onPress={onConfirm} />
          ) : (
            <PillButton label={confirmLabel} variant="primary" loading={loading} onPress={onConfirm} style={styles.confirm} />
          )}
        </View>
      </View>
    </View>
  );
}

// 지우기·되돌릴 수 없는 동작의 확인 버튼. 주황은 지금 할 미션 자리 몫이라 오류 색(removed)으로 칠한다
function DangerButton({ label, loading, onPress }: { label: string; loading: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: loading, busy: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [styles.danger, styles.confirm, loading && styles.dangerBusy, pressed && styles.pressed]}
    >
      <Text numberOfLines={1} style={styles.dangerText}>
        {loading ? "…" : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.scrim },
  sheet: {
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: lineWidth,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    gap: space.md
  },
  title: { ...type.guide, color: colors.ink, flexShrink: 1 },
  message: { ...type.body, color: colors.inkSoft },
  actions: { flexDirection: "row", alignItems: "center", gap: space.md, paddingTop: space.xs },
  cancel: { flex: 1 },
  confirm: { flex: 1.4 },
  danger: {
    minHeight: minTouch,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.removed,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.xl
  },
  dangerBusy: { opacity: 0.6 },
  dangerText: { ...type.button, color: colors.onAccent },
  pressed: { transform: [{ scale: 0.97 }] }
});
