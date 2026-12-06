import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import PillButton from "@/components/loop-card/pill-button";
import RoundIconButton, { CLOSE_ICON } from "@/components/loop-card/round-icon-button";
import { REPORT_DETAIL_MAX, SUGGESTION_REPORT_REASONS } from "@/lib/suggestion-board";
import type { SuggestionPost, SuggestionReportReason } from "@/lib/types";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, inputFrame, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

// 게시판 시트 안에 겹쳐 올리는 작은 판들(글 메뉴·확인·신고). 창(Modal)을 또 열지 않고 같은 창 안에서 바꿔 보인다.

/** 시트 안을 덮는 막 + 아래에서 올라오는 판 */
export function PanelFrame({ title, onClose, closeLabel, testID, children }: {
  title: string;
  onClose: () => void;
  closeLabel: string;
  testID: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.overlay}>
      {/* 바깥 막은 눌러서 닫는 보조 수단이다. × 버튼이 있어 화면 읽기에서는 숨긴다 */}
      <Pressable accessible={false} importantForAccessibility="no" onPress={onClose} style={styles.backdrop} />
      <View accessibilityViewIsModal testID={testID} style={styles.panel}>
        <View style={styles.header}>
          <RoundIconButton icon={CLOSE_ICON} accessibilityLabel={closeLabel} onPress={onClose} />
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        </View>
        {children}
      </View>
    </View>
  );
}

export type MenuAction = "delete" | "report" | "hide" | "block";

/** 글 오른쪽 위 '···'를 누르면 열리는 메뉴. 내 글은 삭제만, 남의 글은 신고·숨기기·차단 */
export function PostMenuPanel({ post, onSelect, onClose }: { post: SuggestionPost; onSelect: (action: MenuAction) => void; onClose: () => void }) {
  const rows: { action: MenuAction; label: string; danger?: boolean }[] = post.isMine
    ? [{ action: "delete", label: "삭제하기", danger: true }]
    : [
        { action: "report", label: "신고하기" },
        { action: "hide", label: "이 글 숨기기" },
        { action: "block", label: "이 작성자 차단하기", danger: true }
      ];
  return (
    <PanelFrame title="글 메뉴" closeLabel="메뉴 닫기" onClose={onClose} testID="suggestion-menu">
      <View style={styles.rows}>
        {rows.map((row) => (
          <Pressable
            key={row.action}
            accessibilityRole="button"
            accessibilityLabel={row.label}
            onPress={() => onSelect(row.action)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <Text style={[styles.rowText, row.danger && styles.rowDanger]}>{row.label}</Text>
          </Pressable>
        ))}
      </View>
    </PanelFrame>
  );
}

/** 지우기·차단처럼 되돌리기 어려운 일을 한 번 더 묻는다. 확인 버튼은 주황 대신 오류 색이다 */
export function ConfirmPanel({ title, message, confirmLabel, busy, onConfirm, onCancel }: {
  title: string;
  message: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <PanelFrame title={title} closeLabel="확인 닫기" onClose={onCancel} testID="suggestion-confirm">
      <Text style={styles.message}>{message}</Text>
      <View style={styles.actions}>
        <PillButton label="취소" onPress={onCancel} disabled={busy} style={styles.cancel} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={confirmLabel}
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={onConfirm}
          style={({ pressed }) => [styles.danger, busy && styles.dangerBusy, pressed && styles.pressed]}
        >
          {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.dangerText} numberOfLines={1}>{confirmLabel}</Text>}
        </Pressable>
      </View>
    </PanelFrame>
  );
}

/** 신고: 사유 하나를 고르고, 하고 싶은 말은 적어도 되고 안 적어도 된다 */
export function ReportPanel({ busy, onSubmit, onCancel }: {
  busy: boolean;
  onSubmit: (reason: SuggestionReportReason, detail: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState<SuggestionReportReason | null>(null);
  const [detail, setDetail] = useState("");
  return (
    <PanelFrame title="이 글을 신고할까요?" closeLabel="신고 닫기" onClose={onCancel} testID="suggestion-report">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.reportBody}>
        <Text style={styles.message}>이유를 골라 주세요. 신고는 개발자가 확인해요.</Text>
        <View accessibilityRole="radiogroup" style={styles.reasons}>
          {SUGGESTION_REPORT_REASONS.map((option) => {
            const selected = reason === option.id;
            return (
              <Pressable
                key={option.id}
                accessibilityRole="radio"
                accessibilityLabel={option.label}
                accessibilityState={{ selected, checked: selected }}
                onPress={() => setReason(option.id)}
                style={({ pressed }) => [styles.reason, selected && styles.reasonOn, pressed && styles.pressed]}
              >
                <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
                <Text style={styles.rowText}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <AppTextInput
          accessibilityLabel="신고 메모"
          placeholder="하고 싶은 말이 있으면 적어 주세요 (선택)"
          placeholderTextColor={colors.inkMute}
          value={detail}
          onChangeText={setDetail}
          maxLength={REPORT_DETAIL_MAX}
          multiline
          textAlignVertical="top"
          style={styles.input}
        />
      </ScrollView>
      <PillButton label="신고하기" variant="primary" size="large" disabled={reason === null} loading={busy}
        onPress={() => reason && onSubmit(reason, detail)} />
    </PanelFrame>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: "flex-end", zIndex: 10 },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.scrim },
  panel: {
    maxHeight: "85%",
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: lineWidth,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    padding: space.lg,
    gap: space.md
  },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "flex-start", gap: space.md },
  title: { ...type.guide, color: colors.ink, flexShrink: 1 },
  rows: { gap: space.xs },
  row: { minHeight: minTouch, justifyContent: "center", paddingHorizontal: space.md, borderRadius: radius.field },
  rowText: { ...type.button, color: colors.ink },
  rowDanger: { color: colors.removed },
  message: { ...type.body, color: colors.inkSoft },
  actions: { flexDirection: "row", alignItems: "center", gap: space.md },
  cancel: { flex: 1 },
  danger: {
    flex: 1.4,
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
  reportBody: { gap: space.md },
  reasons: { gap: space.xs },
  reason: { minHeight: minTouch, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.md, borderRadius: radius.field },
  reasonOn: { backgroundColor: colors.sunken },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: lineWidth, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  radioOn: { borderColor: colors.line },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.ink },
  input: { ...inputFrame, ...type.body, fontFamily: fontFamilyFor("500"), color: colors.ink, minHeight: 96, paddingHorizontal: space.md, paddingVertical: space.md },
  pressed: { transform: [{ scale: 0.98 }] }
});
