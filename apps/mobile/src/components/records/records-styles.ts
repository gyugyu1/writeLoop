import { fontFamilyFor } from "@/theme/fonts";
import { colors, inputFrame, lineWidth } from "@/theme/loop-card";
import { StyleSheet } from "react-native";
import { MOBILE_NAV_BOTTOM_SPACING } from "@/components/mobile-nav-bar";

// 기록 화면(src/app/records.tsx)과 그 조각·상세 모달이 함께 쓰는 스타일.
const baseStyles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.ground },
  screen: { flex: 1 },
  loadingState: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: MOBILE_NAV_BOTTOM_SPACING + 28,
    gap: 20
  },
  heroSection: { gap: 10 },
  heroTitle: {
    fontSize: 42,
    lineHeight: 48,
    fontFamily: fontFamilyFor("800"),
    letterSpacing: -1.8,
    color: colors.ink
  },
  heroUnderline: {
    width: 160,
    height: 10,
    borderRadius: 999,
    backgroundColor: colors.sunken
  },
  profileCard: {
    backgroundColor: colors.panel,
    borderRadius: 20,
    padding: 24,
    borderWidth: lineWidth,
    borderColor: colors.line,
    gap: 12
  },
  name: { fontSize: 28, fontFamily: fontFamilyFor("800"), letterSpacing: -1, color: colors.ink },
  email: { fontFamily: fontFamilyFor("500"), fontSize: 15, color: colors.inkSoft },
  metricRow: { flexDirection: "row", gap: 10 },
  metricCard: {
    flex: 1,
    borderRadius: 20,
    backgroundColor: colors.panel,
    paddingVertical: 14,
    alignItems: "center",
    gap: 4,
    borderWidth: lineWidth,
    borderColor: colors.line
  },
  metricValue: { fontSize: 20, fontFamily: fontFamilyFor("800"), color: colors.ink },
  metricLabel: { fontSize: 12, fontFamily: fontFamilyFor("800"), color: colors.inkSoft },
  diaryShortcutButton: {
    marginTop: 2,
    borderRadius: 999,
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  diaryShortcutButtonText: {
    flex: 1,
    fontSize: 15,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  diaryShortcutButtonArrow: {
    fontSize: 18,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  emptyCard: {
    backgroundColor: colors.panel,
    borderRadius: 20,
    padding: 22,
    borderWidth: lineWidth,
    borderColor: colors.line,
    gap: 14
  },
  emptyTitle: {
    fontSize: 26,
    lineHeight: 32,
    fontFamily: fontFamilyFor("800"),
    letterSpacing: -1,
    color: colors.ink
  },
  emptyBody: { fontFamily: fontFamilyFor("500"), fontSize: 15, lineHeight: 23, color: colors.inkSoft },
  primaryButton: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    paddingVertical: 14,
    paddingHorizontal: 18,
    backgroundColor: colors.accent,
    alignSelf: "flex-start",
    borderWidth: lineWidth,
    borderColor: colors.line
  },
  primaryButtonText: { fontSize: 19, fontFamily: fontFamilyFor("800"), color: colors.onAccent },
  outlineButton: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignSelf: "flex-start"
  },
  outlineButtonText: { fontSize: 16, fontFamily: fontFamilyFor("800"), color: colors.ink },
  recordActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10
  },
  errorText: { fontFamily: fontFamilyFor("500"), fontSize: 14, lineHeight: 20, color: colors.removed }
});
const listStyles = StyleSheet.create({
  contentTabRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  contentTabButton: {
    flexGrow: 1,
    // 다섯 탭은 한 줄에 다 들어가지 않아 세 개·두 개 두 줄로 놓는다.
    flexBasis: "30%",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper,
    paddingVertical: 11,
    paddingHorizontal: 10
  },
  contentTabButtonActive: {
    backgroundColor: colors.accent,
    borderColor: colors.line
  },
  contentTabButtonText: {
    fontSize: 15,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  contentTabButtonTextActive: {
    color: colors.ink
  },
  contentTabDot: {
    position: "absolute",
    top: 6,
    right: 10,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.stamp,
    borderWidth: 1,
    borderColor: colors.paper
  },
  historyBoard: {
    backgroundColor: colors.panel,
    borderRadius: 20,
    padding: 22,
    borderWidth: lineWidth,
    borderColor: colors.line,
    gap: 16
  },
  sectionHeader: { gap: 6 },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12
  },
  sectionHeaderCopy: {
    flex: 1,
    gap: 6
  },
  sectionTitle: { fontSize: 24, fontFamily: fontFamilyFor("800"), letterSpacing: -1, color: colors.ink },
  sectionMeta: { fontSize: 14, fontFamily: fontFamilyFor("700"), color: colors.inkSoft },
  savedExpressionControls: {
    gap: 10
  },
  savedExpressionSearchInput: {
    ...inputFrame,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: fontFamilyFor("500"),
    fontSize: 15,
    lineHeight: 20,
    color: colors.ink
  },
  savedExpressionFilterRow: {
    gap: 8,
    paddingRight: 2
  },
  savedExpressionFilterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  savedExpressionFilterChipActive: {
    borderColor: colors.line,
    backgroundColor: colors.accent
  },
  savedExpressionFilterChipText: {
    fontSize: 13,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  savedExpressionFilterChipTextActive: {
    color: colors.ink
  },
  savedExpressionFilterChipCount: {
    fontSize: 12,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkMute
  },
  savedExpressionFilterChipCountActive: {
    color: colors.ink
  },
  savedExpressionFilterSummaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  savedExpressionFilterSummaryGroup: {
    gap: 6
  },
  savedExpressionFilterSummaryText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSoft,
    fontFamily: fontFamilyFor("700")
  },
  savedExpressionFilterClearText: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSoft,
    fontFamily: fontFamilyFor("800")
  },
  savedExpressionTagPracticeLink: {
    alignSelf: "flex-start",
    minHeight: 44,
    justifyContent: "center"
  },
  savedExpressionTagPracticeLinkText: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSoft,
    textDecorationLine: "underline",
    fontFamily: fontFamilyFor("800")
  },
  savedExpressionTagPracticeLinkTextDisabled: {
    color: colors.inkMute,
    textDecorationLine: "none"
  },
  savedExpressionList: {
    gap: 0
  },
  savedExpressionCard: {
    paddingHorizontal: 0,
    paddingVertical: 16,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.stampEmpty
  },
  savedExpressionHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12
  },
  savedExpressionHeaderAside: {
    alignItems: "flex-end",
    gap: 8
  },
  savedExpressionMetaWrap: {
    flex: 1,
    gap: 8
  },
  savedExpressionText: {
    fontSize: 18,
    lineHeight: 24,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  savedExpressionBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap"
  },
  savedExpressionSourceBadge: {
    borderRadius: 999,
    backgroundColor: colors.panel,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  savedExpressionSourceBadgeText: {
    fontSize: 12,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  savedExpressionSaveCount: {
    fontSize: 12,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  savedExpressionDeleteButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center"
  },
  savedExpressionMeaning: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.inkSoft,
    fontFamily: fontFamilyFor("700")
  },
  savedExpressionTagRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  savedExpressionTagChip: {
    borderRadius: 999,
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    paddingHorizontal: 10,
    paddingVertical: 5
  },
  savedExpressionTagChipActive: {
    backgroundColor: colors.highlight,
    borderColor: colors.stampEmpty
  },
  savedExpressionTagChipText: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.inkSoft,
    fontFamily: fontFamilyFor("800")
  },
  savedExpressionTagChipTextActive: {
    color: colors.ink
  },
  savedExpressionExample: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 13,
    lineHeight: 20,
    color: colors.inkSoft
  },
  savedExpressionExampleHighlight: {
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  savedExpressionActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap"
  },
  savedExpressionPromptLink: {
    minHeight: 44,
    justifyContent: "center"
  },
  savedExpressionPromptLinkText: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSoft,
    textDecorationLine: "underline",
    fontFamily: fontFamilyFor("700")
  },
  savedExpressionPracticeButton: {
    minHeight: 44,
    justifyContent: "center"
  },
  savedExpressionPracticeButtonInline: {
    minHeight: 44,
    justifyContent: "center"
  },
  savedExpressionPracticeButtonHidden: {
    display: "none"
  },
  savedExpressionPracticeButtonText: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSoft,
    textDecorationLine: "underline",
    fontFamily: fontFamilyFor("700")
  },
  savedExpressionHistoryButton: {
    alignSelf: "flex-start",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper,
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  savedExpressionHistoryButtonDisabled: {
    backgroundColor: colors.sunken,
    borderColor: colors.stampEmpty
  },
  savedExpressionHistoryButtonText: {
    fontSize: 12,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  savedExpressionHistoryButtonTextDisabled: {
    color: colors.inkMute
  },
  savedExpressionPrompt: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 13,
    lineHeight: 20,
    color: colors.inkSoft
  },
  savedExpressionDate: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 12,
    lineHeight: 18,
    color: colors.inkMute,
    textAlign: "right"
  },
  calendarOpenButton: {
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 14,
    paddingVertical: 9
  },
  calendarOpenButtonText: {
    fontSize: 13,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  dateFeed: { gap: 0 },
  showMoreButton: {
    alignSelf: "center",
    marginTop: 6,
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 16,
    paddingVertical: 10
  },
  showMoreButtonText: {
    fontSize: 14,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  dateGroup: {
    backgroundColor: "transparent"
  },
  dateGroupSeparated: {
    borderTopWidth: 1,
    borderTopColor: colors.stampEmpty,
    marginTop: 12,
    paddingTop: 12
  },
  dateHeading: {
    paddingHorizontal: 0,
    paddingTop: 6,
    paddingBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10
  },
  dateHeadingCopy: { flex: 1, gap: 4 },
  dateTitle: { fontSize: 18, fontFamily: fontFamilyFor("800"), color: colors.ink },
  dateMeta: { fontSize: 13, fontFamily: fontFamilyFor("700"), color: colors.inkSoft },
  dateToggle: { fontSize: 26, lineHeight: 28, fontFamily: fontFamilyFor("700"), color: colors.ink },
  questionStack: { paddingHorizontal: 0, paddingBottom: 0 },
  questionCard: {
    backgroundColor: "transparent",
    paddingHorizontal: 0,
    paddingVertical: 16,
    gap: 10
  },
  questionCardSeparated: {
    borderTopWidth: 1,
    borderTopColor: colors.stampEmpty
  },
  questionCardInteractive: {},
  questionCardPressed: { opacity: 0.72 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  topicChip: {
    borderRadius: 999,
    backgroundColor: colors.panel,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  topicChipText: { fontSize: 12, fontFamily: fontFamilyFor("800"), color: colors.ink },
  neutralChip: {
    borderRadius: 999,
    backgroundColor: colors.panel,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  neutralChipText: { fontSize: 12, fontFamily: fontFamilyFor("800"), color: colors.inkSoft },
  questionEn: { fontSize: 21, lineHeight: 29, fontFamily: fontFamilyFor("800"), color: colors.ink },
  diaryRecordTitle: { fontSize: 19, lineHeight: 27, fontFamily: fontFamilyFor("800"), color: colors.ink },
  questionKo: { fontFamily: fontFamilyFor("500"), fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  nowRecordCard: {
    backgroundColor: "transparent",
    paddingHorizontal: 0,
    paddingVertical: 16,
    gap: 8
  },
  nowRecordTime: {
    fontSize: 22,
    lineHeight: 27,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  nowRecordText: {
    fontSize: 19,
    lineHeight: 28,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  calendarModalOverlay: {
    flex: 1,
    backgroundColor: colors.scrim
  },
  calendarModalBackdrop: {
    ...StyleSheet.absoluteFillObject
  },
  calendarModalFrame: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 20
  },
  calendarModalCard: {
    borderRadius: 20,
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    paddingHorizontal: 18,
    paddingVertical: 20,
    gap: 14
  },
  calendarModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  calendarMonthNavRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  calendarMonthNavButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper
  },
  calendarMonthNavButtonDisabled: {
    opacity: 0.35
  },
  calendarMonthNavButtonText: {
    fontSize: 18,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  calendarMonthNavButtonTextDisabled: {
    color: colors.inkMute
  },
  calendarModalTitle: {
    minWidth: 120,
    fontSize: 22,
    fontFamily: fontFamilyFor("800"),
    letterSpacing: -0.8,
    color: colors.ink,
    textAlign: "center"
  },
  calendarModalCloseButton: {
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 14,
    paddingVertical: 9
  },
  calendarModalCloseText: {
    fontSize: 13,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  calendarWeekHeader: {
    flexDirection: "row"
  },
  calendarWeekLabel: {
    width: "14.2857%",
    textAlign: "center",
    fontSize: 12,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkMute
  },
  calendarGrid: {
    flexDirection: "row",
    flexWrap: "wrap"
  },
  calendarCellWrap: {
    width: "14.2857%",
    padding: 4
  },
  calendarCell: {
    aspectRatio: 1,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    // 기록이 없는 날은 눌리는 칸처럼 보이지 않게 테두리·바탕 없이 흐리게만 둔다(지금 영어로 달력과 같은 모양)
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "transparent"
  },
  calendarCellEmpty: {
    opacity: 0.4
  },
  calendarCellHasRecords: {
    backgroundColor: colors.highlight,
    borderColor: colors.stampEmpty
  },
  calendarCellSelected: {
    backgroundColor: colors.sunken,
    borderColor: colors.stampEmpty
  },
  calendarCellOutside: {
    opacity: 0.42
  },
  calendarCellText: {
    fontSize: 14,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  calendarCellTextHasRecords: {
    color: colors.ink
  },
  calendarCellTextSelected: {
    color: colors.ink
  },
  calendarCellTextEmpty: {
    color: colors.inkMute
  },
  calendarCellTextOutside: {
    color: colors.inkMute
  }
});
const detailStyles = StyleSheet.create({
  modalSafeArea: { flex: 1, backgroundColor: colors.ground },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.stampEmpty
  },
  modalHeaderCopy: { flex: 1, gap: 4 },
  modalTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontFamily: fontFamilyFor("800"),
    letterSpacing: -1,
    color: colors.ink
  },
  // 홈 가이드 창·달력 창의 닫기와 같은 알약(터치 44)
  modalCloseButton: {
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 14,
    paddingVertical: 9
  },
  modalCloseText: { fontSize: 14, fontFamily: fontFamilyFor("800"), color: colors.ink },
  modalContent: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 48 },
  sessionDetailStack: { gap: 16 },
  promptCard: {
    backgroundColor: colors.panel,
    borderRadius: 20,
    padding: 20,
    borderWidth: lineWidth,
    borderColor: colors.line,
    gap: 12
  },
  promptQuestionEn: {
    fontSize: 28,
    lineHeight: 38,
    fontFamily: fontFamilyFor("800"),
    letterSpacing: -1.2,
    color: colors.ink
  },
  promptQuestionKo: { fontFamily: fontFamilyFor("500"), fontSize: 15, lineHeight: 23, color: colors.inkSoft },
  detailCard: {
    backgroundColor: colors.panel,
    borderRadius: 20,
    padding: 20,
    borderWidth: lineWidth,
    borderColor: colors.line,
    gap: 14
  },
  detailHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12
  },
  detailTitle: { flex: 1, fontSize: 20, fontFamily: fontFamilyFor("800"), letterSpacing: -0.6, color: colors.ink },
  detailMeta: { fontSize: 13, fontFamily: fontFamilyFor("700"), color: colors.inkSoft },
  detailNoticeCard: {
    backgroundColor: colors.panel,
    borderRadius: 20,
    padding: 20,
    borderWidth: lineWidth,
    borderColor: colors.line,
    gap: 8
  },
  detailNoticeTitle: { fontSize: 18, fontFamily: fontFamilyFor("800"), color: colors.ink },
  detailNoticeBody: { fontFamily: fontFamilyFor("500"), fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  attemptStack: { gap: 0 },
  attemptCard: {
    paddingVertical: 16,
    gap: 14
  },
  attemptCardInitial: {
    backgroundColor: "transparent"
  },
  attemptCardRewrite: {
    backgroundColor: "transparent"
  },
  attemptCardSeparated: {
    borderTopWidth: 1,
    borderTopColor: colors.stampEmpty
  },
  attemptHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12
  },
  attemptHeaderCopy: { flex: 1, gap: 8 },
  attemptChipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  attemptTypeChip: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  attemptTypeChipInitial: { backgroundColor: colors.sunken },
  attemptTypeChipRewrite: { backgroundColor: colors.highlight },
  attemptTypeChipText: { fontSize: 12, fontFamily: fontFamilyFor("800") },
  attemptTypeChipTextInitial: { color: colors.inkSoft },
  attemptTypeChipTextRewrite: { color: colors.ink },
  latestChip: {
    borderRadius: 999,
    backgroundColor: colors.accent,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  latestChipText: { fontSize: 12, fontFamily: fontFamilyFor("800"), color: colors.ink },
  attemptMeta: { fontSize: 13, fontFamily: fontFamilyFor("700"), color: colors.inkSoft },
  inlineButton: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper
  },
  inlineButtonPressed: { opacity: 0.86 },
  inlineButtonText: { fontSize: 13, fontFamily: fontFamilyFor("800"), color: colors.inkSoft },
  attemptAnswer: { fontFamily: fontFamilyFor("500"), fontSize: 16, lineHeight: 24, color: colors.ink },
  resumeSessionButton: {
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    backgroundColor: colors.accent,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderWidth: lineWidth,
    borderColor: colors.line
  },
  resumeSessionButtonText: { fontSize: 19, fontFamily: fontFamilyFor("800"), color: colors.onAccent }
});

export const styles = {
  ...baseStyles,
  ...listStyles,
  ...detailStyles
};
